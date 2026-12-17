/**
 * Local v1 backup vault for safe v1 -> v2 migration.
 * Stores verified Story v1 JSON snapshots in localStorage (with quota rotation)
 * so creators can always re-download or restore their original v1 manuscript.
 */
import type { AxralStoryV1 } from './story';
import { parseStoryFileText, storyV1BackupFilename } from './story-file';

export const V1_BACKUP_STORAGE_KEY = 'axral_story_v1_backups_v1';
const MAX_STORED_BACKUPS = 12;

export interface StoryV1BackupRecord {
  id: string;
  work_id: string;
  title: string;
  filename: string;
  created_at: string;
  chapter_count: number;
  scene_count: number;
  block_count: number;
  downloaded: boolean;
  story_v1_json: string;
}

export interface BackupStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): BackupStorageAdapter | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Ignore restricted storage access
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createV1BackupRecord(
  backupV1Json: string,
  options: { downloaded?: boolean; createdAt?: string; id?: string } = {}
): StoryV1BackupRecord {
  const validV1 = parseStoryFileText(backupV1Json);
  let sceneCount = 0;
  let blockCount = 0;
  for (const ch of validV1.chapters) {
    sceneCount += ch.scenes.length;
    for (const sc of ch.scenes) {
      blockCount += sc.blocks.length;
    }
  }
  const id =
    options.id ||
    globalThis.crypto?.randomUUID?.() ||
    `v1bak-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    work_id: validV1.work_id,
    title: validV1.title,
    filename: storyV1BackupFilename(validV1.title),
    created_at: options.createdAt || new Date().toISOString(),
    chapter_count: validV1.chapters.length,
    scene_count: sceneCount,
    block_count: blockCount,
    downloaded: Boolean(options.downloaded),
    story_v1_json: backupV1Json,
  };
}

export function listV1Backups(storage: BackupStorageAdapter | null = getDefaultStorage()): StoryV1BackupRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(V1_BACKUP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is StoryV1BackupRecord => {
      return (
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.work_id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.filename === 'string' &&
        typeof item.created_at === 'string' &&
        typeof item.story_v1_json === 'string'
      );
    });
  } catch {
    return [];
  }
}

function writeBackupList(
  records: StoryV1BackupRecord[],
  storage: BackupStorageAdapter | null = getDefaultStorage()
): StoryV1BackupRecord[] {
  const trimmed = records.slice(0, MAX_STORED_BACKUPS);
  if (!storage) return trimmed;
  let candidate = trimmed;
  while (candidate.length > 0) {
    try {
      storage.setItem(V1_BACKUP_STORAGE_KEY, JSON.stringify(candidate));
      return candidate;
    } catch {
      candidate = candidate.slice(0, -1);
    }
  }
  try {
    storage.setItem(V1_BACKUP_STORAGE_KEY, '[]');
  } catch {
    // Ignore storage quota failure
  }
  return [];
}

export function saveV1BackupRecord(
  record: StoryV1BackupRecord,
  storage: BackupStorageAdapter | null = getDefaultStorage()
): StoryV1BackupRecord[] {
  const existing = listV1Backups(storage).filter((r) => r.id !== record.id);
  return writeBackupList([record, ...existing], storage);
}

export function markV1BackupDownloaded(
  backupId: string,
  storage: BackupStorageAdapter | null = getDefaultStorage()
): StoryV1BackupRecord[] {
  const updated = listV1Backups(storage).map((r) =>
    r.id === backupId ? { ...r, downloaded: true } : r
  );
  return writeBackupList(updated, storage);
}

export function deleteV1BackupRecord(
  backupId: string,
  storage: BackupStorageAdapter | null = getDefaultStorage()
): StoryV1BackupRecord[] {
  const next = listV1Backups(storage).filter((r) => r.id !== backupId);
  return writeBackupList(next, storage);
}

export function restoreStoryFromV1Backup(record: StoryV1BackupRecord): AxralStoryV1 {
  return parseStoryFileText(record.story_v1_json);
}
