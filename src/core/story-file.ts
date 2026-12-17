/** File-content helpers for the separate *.axral-story.json and *.v2.axral-story.json formats. */
import { parseStory, serializeStory, type AxralStoryV1 } from './story';
import {
  isStoryV2,
  parseAnyStory,
  serializeAnyStory,
  type AnyAxralStory,
} from './story-v2';

export const STORY_FILE_SUFFIX = '.axral-story.json';
export const STORY_V2_FILE_SUFFIX = '.v2.axral-story.json';
export const STORY_PACKAGE_SUFFIX = '.axral-story.zip';

/** Match the dedicated story extension case-insensitively, as Desktop does. */
export function isStoryFilename(filename: string): boolean {
  return filename.toLowerCase().endsWith(STORY_FILE_SUFFIX);
}

export function isStoryV2Filename(filename: string): boolean {
  return filename.toLowerCase().endsWith(STORY_V2_FILE_SUFFIX);
}

export function isAnyStoryFilename(filename: string): boolean {
  return isStoryV2Filename(filename) || isStoryFilename(filename);
}

export function isStoryPackageFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower.endsWith(STORY_PACKAGE_SUFFIX) || lower.endsWith('.zip');
}

/** Parse user-selected story-file text; malformed or unknown versions fail closed. */
export function parseStoryFileText(text: string): AxralStoryV1 {
  if (typeof text !== 'string') throw new Error('物語ファイルの内容は文字列である必要があります。');
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error('物語ファイルのJSONを読み込めませんでした: ' + detail);
  }
  return parseStory(payload);
}

/** Parse either v1 or v2 story file text; malformed or unknown versions fail closed. */
export function parseAnyStoryFileText(text: string): AnyAxralStory {
  if (typeof text !== 'string') throw new Error('物語ファイルの内容は文字列である必要があります。');
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error('物語ファイルのJSONを読み込めませんでした: ' + detail);
  }
  return parseAnyStory(payload);
}

/** Serialize a validated story for download, preserving Unicode and a final newline. */
export function serializeStoryFile(value: unknown): string {
  return serializeStory(value);
}

export function serializeAnyStoryFile(value: AnyAxralStory): string {
  return serializeAnyStory(value);
}

export function cleanBaseTitle(title: string): string {
  const cleaned = Array.from(
    title.trim()
      .replace(/[<>:"\/\\|?*\u0000-\u001f]/g, '_')
      .replace(/[. ]+$/g, ''),
  )
    .slice(0, 100)
    .join('')
    .replace(/[. ]+$/g, '');
  return cleaned || 'untitled';
}

/** Return a safe download name with the dedicated story extension. */
export function storyFilename(title: string): string {
  return cleanBaseTitle(title) + STORY_FILE_SUFFIX;
}

export function storyV2Filename(title: string): string {
  return cleanBaseTitle(title) + STORY_V2_FILE_SUFFIX;
}

export function storyV1BackupFilename(title: string): string {
  return `${cleanBaseTitle(title)}_v1_backup${STORY_FILE_SUFFIX}`;
}

export function storyPackageFilename(title: string): string {
  return cleanBaseTitle(title) + STORY_PACKAGE_SUFFIX;
}

export function storyFilenameForVersion(story: AnyAxralStory): string {
  return isStoryV2(story) ? storyV2Filename(story.title) : storyFilename(story.title);
}

