/**
 * Portable Editable Project Package (.axral-story.zip) codec and pure TypeScript ZIP parser.
 * Bundles Story JSON (v1 or v2), IndexedDB binary media assets, manifest, and linked WorldCode
 * project/foreshadowing state into a single cross-PC / Web<->Desktop editable archive.
 */
import type { ForeshadowingItem } from './foreshadowing';
import { parseProject, type AxralProjectV1 } from './project';
import { STORY_FORMAT } from './story';
import { buildAssetRelativePath } from './story-assets';
import { buildZipArchive, crc32, type ZipEntryInput } from './story-bundle-export';
import {
  STORY_FILE_SUFFIX,
  STORY_V2_FILE_SUFFIX,
  parseAnyStoryFileText,
  serializeAnyStoryFile,
  storyPackageFilename,
} from './story-file';
import {
  STORY_V2_SCHEMA_VERSION,
  isStoryV2,
  parseAnyStory,
  type AnyAxralStory,
  type StoryAsset,
} from './story-v2';

export const PROJECT_PACKAGE_FORMAT = 'axral-project-package' as const;
export const PROJECT_PACKAGE_VERSION = 1 as const;

const MAX_ZIP_ENTRIES = 4096;
const MAX_ENTRY_BYTES = 128 * 1024 * 1024; // 128 MiB per entry safety cap

export interface ProjectPackageAssetEntry {
  id: string;
  name: string;
  kind: string;
  relative_path: string;
  mime_type: string;
  size_bytes?: number;
  included: boolean;
}

export interface ProjectPackageManifest {
  format: typeof PROJECT_PACKAGE_FORMAT;
  package_version: typeof PROJECT_PACKAGE_VERSION;
  story_format: typeof STORY_FORMAT;
  story_schema_version: 1 | 2;
  work_id: string;
  title: string;
  exported_at: string;
  entry_files: {
    story: string;
    world_project?: string;
    foreshadowing?: string;
  };
  assets: ProjectPackageAssetEntry[];
}

export interface BuildProjectPackageOptions {
  worldProject?: AxralProjectV1 | null;
  foreshadowingItems?: ForeshadowingItem[] | null;
  exportedAt?: string;
}

export interface BuildProjectPackageResult {
  zipBytes: Uint8Array;
  filename: string;
  manifest: ProjectPackageManifest;
  includedAssetCount: number;
  missingAssetIds: string[];
}

export interface ParsedPackageAssetBlob {
  asset: StoryAsset;
  bytes: Uint8Array;
}

export interface ParsedProjectPackage {
  sourceFormat: 'axral-project-package' | 'axral-offline-bundle' | 'raw-story-zip';
  manifest: ProjectPackageManifest | null;
  story: AnyAxralStory;
  assetBlobs: ParsedPackageAssetBlob[];
  missingAssetIds: string[];
  worldProject: AxralProjectV1 | null;
  foreshadowingItems: ForeshadowingItem[] | null;
  warnings: string[];
}

/**
 * Normalize and validate an archive entry path against Zip Slip / traversal attacks.
 */
export function sanitizeArchivePath(rawPath: string): string {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new Error('ZIPエントリのパスが空です。');
  }
  if (rawPath.includes('\0')) {
    throw new Error('ZIPエントリのパスに不正なNULL文字が含まれています。');
  }
  if (rawPath.includes('\\') || /^[a-zA-Z]:/.test(rawPath) || rawPath.startsWith('/')) {
    throw new Error(`ZIP内に不正な絶対パスまたは区切り文字が含まれています: ${rawPath}`);
  }
  const segments = rawPath.split('/').filter((s) => s.length > 0);
  if (segments.length === 0) {
    throw new Error(`ZIPエントリのパスが不正です: ${rawPath}`);
  }
  for (const seg of segments) {
    if (seg === '.' || seg === '..') {
      throw new Error(`ZIP内に危険な相対パス(..)が含まれています: ${rawPath}`);
    }
  }
  return segments.join('/');
}

async function inflateRawBytes(compressed: Uint8Array, expectedSize: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('この実行環境は Deflate 圧縮ZIPの展開に対応していません。');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const writeBuffer = new Uint8Array(compressed.byteLength);
  writeBuffer.set(compressed);
  void writer.write(writeBuffer).then(() => writer.close());

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_ENTRY_BYTES) {
        throw new Error('ZIPエントリの展開後サイズが上限を超えています。');
      }
      chunks.push(value);
    }
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (expectedSize >= 0 && out.byteLength !== expectedSize) {
    throw new Error('ZIPエントリの展開後サイズがヘッダと一致しません。');
  }
  return out;
}

/**
 * Pure TypeScript ZIP reader supporting Stored (0) and Deflate (8) entries with CRC32 & path verification.
 */
export async function parseZipArchive(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 22) {
    throw new Error('有効なZIPアーカイブではありません。');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End of Central Directory (0x06054b50), scanning backward up to 64KB comment window
  const minOffset = Math.max(0, bytes.byteLength - 22 - 65535);
  let eocdOffset = -1;
  for (let pos = bytes.byteLength - 22; pos >= minOffset; pos--) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen === bytes.byteLength) {
        eocdOffset = pos;
        break;
      }
    }
  }
  if (eocdOffset < 0) {
    throw new Error('ZIPの終端レコード (EOCD) が見つかりません。ファイルが破損している可能性があります。');
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const centralSize = view.getUint32(eocdOffset + 12, true);
  const centralOffset = view.getUint32(eocdOffset + 16, true);

  if (entryCount > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP内のファイル数が上限 (${MAX_ZIP_ENTRIES}) を超えています。`);
  }
  if (centralOffset + centralSize > eocdOffset) {
    throw new Error('ZIPのディレクトリ領域が破損しています。');
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const files = new Map<string, Uint8Array>();
  let cursor = centralOffset;

  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > centralOffset + centralSize) {
      throw new Error('ZIPの中央ディレクトリが途中で切れています。');
    }
    if (view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('ZIPの中央ディレクトリヘッダが不正です。');
    }

    const compressionMethod = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const rawName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    // Skip explicit directory entries after checking path safety
    if (rawName.endsWith('/')) {
      const trimmedDir = rawName.slice(0, -1);
      if (trimmedDir.length > 0) sanitizeArchivePath(trimmedDir);
      continue;
    }

    const safePath = sanitizeArchivePath(rawName);
    if (uncompressedSize > MAX_ENTRY_BYTES || compressedSize > MAX_ENTRY_BYTES) {
      throw new Error(`ZIPエントリ「${safePath}」のサイズが上限を超えています。`);
    }

    if (localHeaderOffset + 30 > bytes.byteLength) {
      throw new Error(`ZIPローカルヘッダの位置が不正です: ${safePath}`);
    }
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`ZIPローカルヘッダ署名が不正です: ${safePath}`);
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.byteLength) {
      throw new Error(`ZIPエントリのデータ範囲が不正です: ${safePath}`);
    }

    const payload = bytes.subarray(dataStart, dataEnd);
    let unpacked: Uint8Array;
    if (compressionMethod === 0) {
      if (compressedSize !== uncompressedSize) {
        throw new Error(`無圧縮ZIPエントリのサイズが一致しません: ${safePath}`);
      }
      unpacked = bytes.slice(dataStart, dataEnd);
    } else if (compressionMethod === 8) {
      unpacked = await inflateRawBytes(payload, uncompressedSize);
    } else {
      throw new Error(`未対応のZIP圧縮方式 (method=${compressionMethod}) です: ${safePath}`);
    }

    if (crc32(unpacked) !== expectedCrc) {
      throw new Error(`ZIPエントリの整合性チェック (CRC32) に失敗しました: ${safePath}`);
    }

    files.set(safePath, unpacked);
  }

  return files;
}

async function toUint8Array(data: Uint8Array | Blob): Promise<Uint8Array> {
  if (data instanceof Uint8Array) return data;
  return new Uint8Array(await data.arrayBuffer());
}

function normalizeAssetPathForPackage(asset: StoryAsset, usedPaths: Set<string>): string {
  let candidate = asset.relative_path || buildAssetRelativePath(asset.kind, `${asset.name}.bin`);
  try {
    candidate = sanitizeArchivePath(candidate);
  } catch {
    candidate = buildAssetRelativePath(asset.kind, `${asset.id}.bin`);
  }
  if (!usedPaths.has(candidate)) {
    usedPaths.add(candidate);
    return candidate;
  }
  const slash = candidate.lastIndexOf('/');
  const dir = slash >= 0 ? candidate.slice(0, slash + 1) : '';
  const base = slash >= 0 ? candidate.slice(slash + 1) : candidate;
  const deduped = `${dir}${asset.id}_${base}`;
  usedPaths.add(deduped);
  return deduped;
}

/**
 * Builds a portable, editable Project Package (.axral-story.zip) containing Story data,
 * IndexedDB media binaries, manifest, and optional WorldCode project/foreshadowing state.
 */
export async function buildProjectPackageZip(
  rawStory: AnyAxralStory,
  assetPayloads: Record<string, Uint8Array | Blob>,
  options: BuildProjectPackageOptions = {}
): Promise<BuildProjectPackageResult> {
  const story = parseAnyStory(rawStory);
  const encoder = new TextEncoder();
  const entries: ZipEntryInput[] = [];
  const usedPaths = new Set<string>([
    'manifest.json',
    'story.v2.axral-story.json',
    'story.axral-story.json',
    'world.axral.json',
    'foreshadowing.json',
  ]);

  const storyPath = isStoryV2(story) ? `story${STORY_V2_FILE_SUFFIX}` : `story${STORY_FILE_SUFFIX}`;
  const storyJson = serializeAnyStoryFile(story);
  entries.push({ path: storyPath, data: encoder.encode(storyJson) });

  const entryFiles: ProjectPackageManifest['entry_files'] = {
    story: storyPath,
  };

  if (options.worldProject) {
    const validatedWorld = parseProject(options.worldProject);
    entries.push({
      path: 'world.axral.json',
      data: encoder.encode(JSON.stringify(validatedWorld, null, 2) + '\n'),
    });
    entryFiles.world_project = 'world.axral.json';
  }

  if (options.foreshadowingItems && options.foreshadowingItems.length > 0) {
    entries.push({
      path: 'foreshadowing.json',
      data: encoder.encode(JSON.stringify(options.foreshadowingItems, null, 2) + '\n'),
    });
    entryFiles.foreshadowing = 'foreshadowing.json';
  }

  const manifestAssets: ProjectPackageAssetEntry[] = [];
  const missingAssetIds: string[] = [];
  let includedAssetCount = 0;

  if (isStoryV2(story)) {
    for (const asset of story.assets) {
      const payload = assetPayloads[asset.id];
      const pkgPath = normalizeAssetPathForPackage(asset, usedPaths);
      if (payload) {
        const bytes = await toUint8Array(payload);
        entries.push({ path: pkgPath, data: bytes });
        includedAssetCount++;
        manifestAssets.push({
          id: asset.id,
          name: asset.name,
          kind: asset.kind,
          relative_path: pkgPath,
          mime_type: asset.mime_type,
          size_bytes: bytes.byteLength,
          included: true,
        });
      } else {
        missingAssetIds.push(asset.id);
        manifestAssets.push({
          id: asset.id,
          name: asset.name,
          kind: asset.kind,
          relative_path: pkgPath,
          mime_type: asset.mime_type,
          size_bytes: asset.size_bytes,
          included: false,
        });
      }
    }
  }

  const manifest: ProjectPackageManifest = {
    format: PROJECT_PACKAGE_FORMAT,
    package_version: PROJECT_PACKAGE_VERSION,
    story_format: STORY_FORMAT,
    story_schema_version: isStoryV2(story) ? STORY_V2_SCHEMA_VERSION : 1,
    work_id: story.work_id,
    title: story.title,
    exported_at: options.exportedAt || new Date().toISOString(),
    entry_files: entryFiles,
    assets: manifestAssets,
  };

  entries.unshift({
    path: 'manifest.json',
    data: encoder.encode(JSON.stringify(manifest, null, 2) + '\n'),
  });

  return {
    zipBytes: buildZipArchive(entries),
    filename: storyPackageFilename(story.title),
    manifest,
    includedAssetCount,
    missingAssetIds,
  };
}

function isValidForeshadowingArray(value: unknown): value is ForeshadowingItem[] {
  if (!Array.isArray(value)) return false;
  return value.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Record<string, unknown>).id === 'string' &&
      typeof (item as Record<string, unknown>).title === 'string' &&
      typeof (item as Record<string, unknown>).setupSceneId === 'string'
  );
}

/**
 * Parses and validates an editable Project Package (.axral-story.zip) or compatible offline bundle ZIP.
 */
export async function parseProjectPackageZip(bytes: Uint8Array): Promise<ParsedProjectPackage> {
  const files = await parseZipArchive(bytes);
  const decoder = new TextDecoder('utf-8');
  const warnings: string[] = [];

  let sourceFormat: ParsedProjectPackage['sourceFormat'] = 'raw-story-zip';
  let manifest: ProjectPackageManifest | null = null;
  let manifestAssetPathMap = new Map<string, string>();
  let storyPath: string | null = null;
  let worldPath: string | null = null;
  let foreshadowingPath: string | null = null;

  const manifestBytes = files.get('manifest.json');
  if (manifestBytes) {
    let rawManifest: unknown;
    try {
      rawManifest = JSON.parse(decoder.decode(manifestBytes));
    } catch (e) {
      throw new Error(`manifest.json のJSON解析に失敗しました: ${e instanceof Error ? e.message : String(e)}`);
    }

    if (rawManifest && typeof rawManifest === 'object' && !Array.isArray(rawManifest)) {
      const m = rawManifest as Record<string, unknown>;
      if (m.format === PROJECT_PACKAGE_FORMAT) {
        if (m.package_version !== PROJECT_PACKAGE_VERSION) {
          throw new Error(`未対応の Project Package バージョンです: ${String(m.package_version)}`);
        }
        sourceFormat = 'axral-project-package';
        manifest = rawManifest as ProjectPackageManifest;
        const entryFiles = m.entry_files as Record<string, unknown> | undefined;
        if (entryFiles && typeof entryFiles.story === 'string') {
          storyPath = sanitizeArchivePath(entryFiles.story);
        }
        if (entryFiles && typeof entryFiles.world_project === 'string') {
          worldPath = sanitizeArchivePath(entryFiles.world_project);
        }
        if (entryFiles && typeof entryFiles.foreshadowing === 'string') {
          foreshadowingPath = sanitizeArchivePath(entryFiles.foreshadowing);
        }
        if (Array.isArray(m.assets)) {
          for (const a of m.assets) {
            if (a && typeof a === 'object' && typeof (a as Record<string, unknown>).id === 'string' && typeof (a as Record<string, unknown>).relative_path === 'string') {
              try {
                manifestAssetPathMap.set(
                  (a as Record<string, unknown>).id as string,
                  sanitizeArchivePath((a as Record<string, unknown>).relative_path as string)
                );
              } catch {
                // Skip invalid entry
              }
            }
          }
        }
      } else if (m.format === 'axral-offline-bundle') {
        sourceFormat = 'axral-offline-bundle';
        storyPath = files.has('story.v2.json') ? 'story.v2.json' : null;
      }
    }
  }

  if (!storyPath) {
    for (const candidate of files.keys()) {
      const lower = candidate.toLowerCase();
      if (
        lower.endsWith(STORY_V2_FILE_SUFFIX) ||
        lower.endsWith(STORY_FILE_SUFFIX) ||
        lower === 'story.v2.json' ||
        lower === 'story.json'
      ) {
        storyPath = candidate;
        break;
      }
    }
  }

  if (!storyPath || !files.has(storyPath)) {
    throw new Error('パッケージ内に有効なストーリーファイル (.axral-story.json / .v2.axral-story.json) が見つかりません。');
  }

  const storyText = decoder.decode(files.get(storyPath)!);
  const story = parseAnyStoryFileText(storyText);

  let worldProject: AxralProjectV1 | null = null;
  const resolvedWorldPath = worldPath || (files.has('world.axral.json') ? 'world.axral.json' : null);
  if (resolvedWorldPath && files.has(resolvedWorldPath)) {
    try {
      const parsedWorld = JSON.parse(decoder.decode(files.get(resolvedWorldPath)!));
      worldProject = parseProject(parsedWorld);
    } catch (e) {
      warnings.push(`同梱 WorldCode プロジェクトの検証をスキップしました: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  let foreshadowingItems: ForeshadowingItem[] | null = null;
  const resolvedForeshadowingPath =
    foreshadowingPath || (files.has('foreshadowing.json') ? 'foreshadowing.json' : null);
  if (resolvedForeshadowingPath && files.has(resolvedForeshadowingPath)) {
    try {
      const parsedFsh = JSON.parse(decoder.decode(files.get(resolvedForeshadowingPath)!));
      if (isValidForeshadowingArray(parsedFsh)) {
        foreshadowingItems = parsedFsh;
      }
    } catch {
      warnings.push('同梱伏線データの読み込みをスキップしました。');
    }
  }

  const assetBlobs: ParsedPackageAssetBlob[] = [];
  const missingAssetIds: string[] = [];

  if (isStoryV2(story)) {
    for (const asset of story.assets) {
      const mappedPath = manifestAssetPathMap.get(asset.id);
      const fallbackPath = (() => {
        try {
          return sanitizeArchivePath(asset.relative_path);
        } catch {
          return null;
        }
      })();
      const lookupPath =
        mappedPath && files.has(mappedPath)
          ? mappedPath
          : fallbackPath && files.has(fallbackPath)
          ? fallbackPath
          : null;

      if (lookupPath) {
        assetBlobs.push({
          asset,
          bytes: files.get(lookupPath)!,
        });
      } else {
        missingAssetIds.push(asset.id);
      }
    }
  }

  if (missingAssetIds.length > 0) {
    warnings.push(
      `パッケージ内に実体バイナリが同梱されていない素材が ${missingAssetIds.length} 件あります。`
    );
  }

  return {
    sourceFormat,
    manifest,
    story,
    assetBlobs,
    missingAssetIds,
    worldProject,
    foreshadowingItems,
    warnings,
  };
}
