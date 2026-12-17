/**
 * Browser-local media asset store (IndexedDB with in-memory fallback).
 * Keeps binary images/audio out of .v2.axral-story.json while supporting
 * live preview, replacement, missing-blob detection, and offline ZIP bundling.
 */
import type { StoryAsset, StoryAssetKind } from './story-v2';

const DB_NAME = 'axral_story_assets_v1';
const STORE_NAME = 'blobs';
const memoryFallback = new Map<string, Blob>();

function compositeKey(workId: string, assetId: string): string {
  return `${workId}::${assetId}`;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveAssetBlob(workId: string, assetId: string, blob: Blob): Promise<void> {
  const key = compositeKey(workId, assetId);
  memoryFallback.set(key, blob);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getAssetBlob(workId: string, assetId: string): Promise<Blob | null> {
  const key = compositeKey(workId, assetId);
  const mem = memoryFallback.get(key);
  if (mem) return mem;
  const db = await openDb();
  if (!db) return null;
  return new Promise<Blob | null>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => {
      const val = req.result;
      if (val instanceof Blob) {
        memoryFallback.set(key, val);
        resolve(val);
      } else {
        resolve(null);
      }
    };
    req.onerror = () => resolve(null);
  });
}

export async function deleteAssetBlob(workId: string, assetId: string): Promise<void> {
  const key = compositeKey(workId, assetId);
  memoryFallback.delete(key);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function listAssetBlobIds(workId: string): Promise<Set<string>> {
  const prefix = `${workId}::`;
  const result = new Set<string>();
  for (const k of memoryFallback.keys()) {
    if (k.startsWith(prefix)) result.add(k.slice(prefix.length));
  }
  const db = await openDb();
  if (!db) return result;
  return new Promise<Set<string>>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAllKeys();
    req.onsuccess = () => {
      const keys = req.result;
      if (Array.isArray(keys)) {
        for (const rawKey of keys) {
          if (typeof rawKey === 'string' && rawKey.startsWith(prefix)) {
            result.add(rawKey.slice(prefix.length));
          }
        }
      }
      resolve(result);
    };
    req.onerror = () => resolve(result);
  });
}

export async function loadAllAssetBlobs(
  workId: string,
  assets: StoryAsset[]
): Promise<Record<string, Blob>> {
  const out: Record<string, Blob> = {};
  await Promise.all(
    assets.map(async (asset) => {
      const blob = await getAssetBlob(workId, asset.id);
      if (blob) out[asset.id] = blob;
    })
  );
  return out;
}

export async function restoreAssetBlobs(
  workId: string,
  entries: Array<{ assetId: string; bytes: Uint8Array; mimeType: string }>
): Promise<number> {
  let restored = 0;
  for (const entry of entries) {
    const copy = new Uint8Array(entry.bytes.byteLength);
    copy.set(entry.bytes);
    const blob = new Blob([copy], {
      type: entry.mimeType || 'application/octet-stream',
    });
    await saveAssetBlob(workId, entry.assetId, blob);
    restored++;
  }
  return restored;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read blob as data URL'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

export function sanitizeAssetFilename(filename: string): string {
  const cleaned = filename
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, '_');
  return cleaned || 'asset.bin';
}

export function inferAssetKindFromMime(mimeType: string, filename: string): StoryAssetKind {
  const lower = (mimeType || '').toLowerCase();
  const ext = filename.toLowerCase();
  if (lower.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(ext)) {
    return 'background';
  }
  if (lower.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(ext)) {
    return 'audio_se';
  }
  return 'other';
}

export function buildAssetRelativePath(kind: StoryAssetKind, filename: string): string {
  const folder =
    kind === 'background'
      ? 'backgrounds'
      : kind === 'portrait'
      ? 'portraits'
      : kind === 'audio_bgm'
      ? 'audio/bgm'
      : kind === 'audio_se'
      ? 'audio/se'
      : kind === 'audio_voice'
      ? 'audio/voice'
      : 'misc';
  return `assets/${folder}/${sanitizeAssetFilename(filename)}`;
}

export function isSupportedMediaFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return (
    mime.startsWith('image/') ||
    mime.startsWith('audio/') ||
    /\.(png|jpe?g|webp|gif|svg|mp3|wav|ogg|m4a|aac)$/i.test(name)
  );
}
