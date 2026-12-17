/**
 * Immutable editing helpers for Interactive Axral Story v2 (and unified v1/v2 story mutations).
 */
import type { AxralStoryV1 } from './story';
import {
  addChapter as addChapterV1,
  renameChapter as renameChapterV1,
  reorderChapter as reorderChapterV1,
  deleteChapter as deleteChapterV1,
  addScene as addSceneV1,
  renameScene as renameSceneV1,
  reorderScene as reorderSceneV1,
  deleteScene as deleteSceneV1,
  addBlock as addBlockV1,
  updateBlock as updateBlockV1,
  reorderBlock as reorderBlockV1,
  deleteBlock as deleteBlockV1,
} from './story-editing';
import {
  isStoryV2,
  parseStoryV2,
  type AnyAxralStory,
  type AxralStoryV2,
  type ScenarioNodePosition,
  type StoryAsset,
  type StoryBlockV2,
  type StoryChoice,
  type StoryEnding,
  type StoryFlag,
} from './story-v2';

function copyV2(story: AxralStoryV2): AxralStoryV2 {
  return JSON.parse(JSON.stringify(parseStoryV2(story))) as AxralStoryV2;
}

function reorderArray<T>(items: T[], from: number, to: number): void {
  if (!Number.isInteger(to) || to < 0 || to >= items.length) {
    throw new Error('移動先の順序が範囲外です。');
  }
  const [item] = items.splice(from, 1);
  items.splice(to, 0, item);
}

function normalizeSceneChoicesOrder(story: AxralStoryV2, sceneId: string): void {
  let idx = 0;
  story.choices.forEach((c) => {
    if (c.scene_id === sceneId) {
      c.order = idx++;
    }
  });
}

// Unified v1/v2 outline + block operations
export function addAnyChapter(v: AnyAxralStory, id: string, title: string): AnyAxralStory {
  if (!isStoryV2(v)) return addChapterV1(v as AxralStoryV1, id, title);
  const s = copyV2(v);
  s.chapters.push({ id, title, order: s.chapters.length, scenes: [] });
  return parseStoryV2(s);
}

export function renameAnyChapter(v: AnyAxralStory, id: string, title: string): AnyAxralStory {
  if (!isStoryV2(v)) return renameChapterV1(v as AxralStoryV1, id, title);
  const s = copyV2(v);
  const ch = s.chapters.find((c) => c.id === id);
  if (!ch) throw new Error('章が見つかりません: ' + id);
  ch.title = title;
  return parseStoryV2(s);
}

export function reorderAnyChapter(v: AnyAxralStory, id: string, to: number): AnyAxralStory {
  if (!isStoryV2(v)) return reorderChapterV1(v as AxralStoryV1, id, to);
  const s = copyV2(v);
  const from = s.chapters.findIndex((c) => c.id === id);
  if (from < 0) throw new Error('章が見つかりません: ' + id);
  reorderArray(s.chapters, from, to);
  s.chapters.forEach((c, idx) => (c.order = idx));
  return parseStoryV2(s);
}

export function deleteAnyChapter(v: AnyAxralStory, id: string): AnyAxralStory {
  if (!isStoryV2(v)) return deleteChapterV1(v as AxralStoryV1, id);
  const s = copyV2(v);
  const idx = s.chapters.findIndex((c) => c.id === id);
  if (idx < 0) throw new Error('章が見つかりません: ' + id);
  const removedSceneIds = new Set(s.chapters[idx].scenes.map((sc) => sc.id));
  s.chapters.splice(idx, 1);
  s.chapters.forEach((c, n) => (c.order = n));
  if (s.entry_scene_id && removedSceneIds.has(s.entry_scene_id)) {
    s.entry_scene_id = s.chapters[0]?.scenes[0]?.id ?? null;
  }
  return parseStoryV2(s);
}

export function addAnyScene(v: AnyAxralStory, chapterId: string, id: string, title: string): AnyAxralStory {
  if (!isStoryV2(v)) return addSceneV1(v as AxralStoryV1, chapterId, id, title);
  const s = copyV2(v);
  const ch = s.chapters.find((c) => c.id === chapterId);
  if (!ch) throw new Error('章が見つかりません: ' + chapterId);
  ch.scenes.push({ id, title, order: ch.scenes.length, blocks: [] });
  if (!s.entry_scene_id) s.entry_scene_id = id;
  if (!s.scenario_layout.node_positions[id]) {
    const count = Object.keys(s.scenario_layout.node_positions).length;
    s.scenario_layout.node_positions[id] = {
      x: 120 + (count % 4) * 280,
      y: 120 + Math.floor(count / 4) * 180,
    };
  }
  return parseStoryV2(s);
}

export function renameAnyScene(v: AnyAxralStory, id: string, title: string): AnyAxralStory {
  if (!isStoryV2(v)) return renameSceneV1(v as AxralStoryV1, id, title);
  const s = copyV2(v);
  for (const ch of s.chapters) {
    const sc = ch.scenes.find((x) => x.id === id);
    if (sc) {
      sc.title = title;
      return parseStoryV2(s);
    }
  }
  throw new Error('シーンが見つかりません: ' + id);
}

export function reorderAnyScene(v: AnyAxralStory, id: string, to: number): AnyAxralStory {
  if (!isStoryV2(v)) return reorderSceneV1(v as AxralStoryV1, id, to);
  const s = copyV2(v);
  for (const ch of s.chapters) {
    const i = ch.scenes.findIndex((x) => x.id === id);
    if (i >= 0) {
      reorderArray(ch.scenes, i, to);
      ch.scenes.forEach((x, n) => (x.order = n));
      return parseStoryV2(s);
    }
  }
  throw new Error('シーンが見つかりません: ' + id);
}

export function deleteAnyScene(v: AnyAxralStory, id: string): AnyAxralStory {
  if (!isStoryV2(v)) return deleteSceneV1(v as AxralStoryV1, id);
  const s = copyV2(v);
  for (const ch of s.chapters) {
    const i = ch.scenes.findIndex((x) => x.id === id);
    if (i >= 0) {
      ch.scenes.splice(i, 1);
      ch.scenes.forEach((x, n) => (x.order = n));
      s.choices = s.choices.filter((c) => c.scene_id !== id);
      if (s.entry_scene_id === id) {
        s.entry_scene_id = s.chapters.flatMap((c) => c.scenes)[0]?.id ?? null;
      }
      delete s.scenario_layout.node_positions[id];
      return parseStoryV2(s);
    }
  }
  throw new Error('シーンが見つかりません: ' + id);
}

export type StoryBlockV2Input = Omit<Partial<StoryBlockV2>, 'id' | 'type' | 'text' | 'order'> & {
  id: string;
  type: StoryBlockV2['type'];
  text: string;
};

export function addAnyBlock(
  v: AnyAxralStory,
  sceneId: string,
  block: StoryBlockV2Input
): AnyAxralStory {
  if (!isStoryV2(v)) {
    return addBlockV1(v as AxralStoryV1, sceneId, block as any);
  }
  const s = copyV2(v);
  for (const ch of s.chapters) {
    const sc = ch.scenes.find((x) => x.id === sceneId);
    if (sc) {
      sc.blocks.push({ ...block, order: sc.blocks.length });
      return parseStoryV2(s);
    }
  }
  throw new Error('シーンが見つかりません: ' + sceneId);
}

export function updateAnyBlock(
  v: AnyAxralStory,
  id: string,
  changes: Partial<StoryBlockV2>
): AnyAxralStory {
  if (!isStoryV2(v)) {
    return updateBlockV1(v as AxralStoryV1, id, changes as any);
  }
  const s = copyV2(v);
  for (const ch of s.chapters) {
    for (const sc of ch.scenes) {
      const blk = sc.blocks.find((b) => b.id === id);
      if (blk) {
        Object.assign(blk, changes);
        return parseStoryV2(s);
      }
    }
  }
  for (const end of s.endings) {
    const blk = end.blocks.find((b) => b.id === id);
    if (blk) {
      Object.assign(blk, changes);
      return parseStoryV2(s);
    }
  }
  throw new Error('ブロックが見つかりません: ' + id);
}

export function reorderAnyBlock(v: AnyAxralStory, id: string, to: number): AnyAxralStory {
  if (!isStoryV2(v)) return reorderBlockV1(v as AxralStoryV1, id, to);
  const s = copyV2(v);
  for (const ch of s.chapters) {
    for (const sc of ch.scenes) {
      const i = sc.blocks.findIndex((b) => b.id === id);
      if (i >= 0) {
        reorderArray(sc.blocks, i, to);
        sc.blocks.forEach((b, n) => (b.order = n));
        return parseStoryV2(s);
      }
    }
  }
  throw new Error('ブロックが見つかりません: ' + id);
}

export function deleteAnyBlock(v: AnyAxralStory, id: string): AnyAxralStory {
  if (!isStoryV2(v)) return deleteBlockV1(v as AxralStoryV1, id);
  const s = copyV2(v);
  for (const ch of s.chapters) {
    for (const sc of ch.scenes) {
      const i = sc.blocks.findIndex((b) => b.id === id);
      if (i >= 0) {
        sc.blocks.splice(i, 1);
        sc.blocks.forEach((b, n) => (b.order = n));
        return parseStoryV2(s);
      }
    }
  }
  throw new Error('ブロックが見つかりません: ' + id);
}

// Interactive v2-specific editing operations
export function setEntryScene(v: AxralStoryV2, sceneId: string | null): AxralStoryV2 {
  const s = copyV2(v);
  s.entry_scene_id = sceneId;
  return parseStoryV2(s);
}

export function upsertFlag(v: AxralStoryV2, flag: StoryFlag): AxralStoryV2 {
  const s = copyV2(v);
  const idx = s.flags.findIndex((f) => f.id === flag.id);
  if (idx >= 0) s.flags[idx] = flag;
  else s.flags.push(flag);
  return parseStoryV2(s);
}

export function deleteFlag(v: AxralStoryV2, flagId: string): AxralStoryV2 {
  const s = copyV2(v);
  s.flags = s.flags.filter((f) => f.id !== flagId);
  return parseStoryV2(s);
}

export type StoryChoiceInput = Omit<
  Partial<StoryChoice>,
  'id' | 'scene_id' | 'label' | 'target_type' | 'target_id' | 'order'
> & {
  id: string;
  scene_id: string;
  label: string;
  target_type: StoryChoice['target_type'];
  target_id: string;
};

export function addChoice(
  v: AxralStoryV2,
  choice: StoryChoiceInput
): AxralStoryV2 {
  const s = copyV2(v);
  const order = s.choices.filter((c) => c.scene_id === choice.scene_id).length;
  s.choices.push({ ...choice, order });
  return parseStoryV2(s);
}

export function updateChoice(
  v: AxralStoryV2,
  choiceId: string,
  changes: Partial<StoryChoice>
): AxralStoryV2 {
  const s = copyV2(v);
  const ch = s.choices.find((c) => c.id === choiceId);
  if (!ch) throw new Error('選択肢が見つかりません: ' + choiceId);
  const oldScene = ch.scene_id;
  const { id: _ignoredId, order: _ignoredOrder, ...safeChanges } = changes;
  Object.assign(ch, safeChanges);
  if (safeChanges.scene_id && safeChanges.scene_id !== oldScene) {
    normalizeSceneChoicesOrder(s, oldScene);
    normalizeSceneChoicesOrder(s, safeChanges.scene_id);
  }
  return parseStoryV2(s);
}

export function deleteChoice(v: AxralStoryV2, choiceId: string): AxralStoryV2 {
  const s = copyV2(v);
  const target = s.choices.find((c) => c.id === choiceId);
  if (!target) return s;
  s.choices = s.choices.filter((c) => c.id !== choiceId);
  normalizeSceneChoicesOrder(s, target.scene_id);
  return parseStoryV2(s);
}

export function upsertEnding(v: AxralStoryV2, ending: StoryEnding): AxralStoryV2 {
  const s = copyV2(v);
  const idx = s.endings.findIndex((e) => e.id === ending.id);
  if (idx >= 0) s.endings[idx] = ending;
  else s.endings.push(ending);
  if (!s.scenario_layout.node_positions[ending.id]) {
    const count = Object.keys(s.scenario_layout.node_positions).length;
    s.scenario_layout.node_positions[ending.id] = {
      x: 160 + (count % 4) * 280,
      y: 360 + Math.floor(count / 4) * 160,
    };
  }
  return parseStoryV2(s);
}

export function deleteEnding(v: AxralStoryV2, endingId: string): AxralStoryV2 {
  const s = copyV2(v);
  s.endings = s.endings.filter((e) => e.id !== endingId);
  delete s.scenario_layout.node_positions[endingId];
  return parseStoryV2(s);
}

export function upsertAsset(v: AxralStoryV2, asset: StoryAsset): AxralStoryV2 {
  const s = copyV2(v);
  const idx = s.assets.findIndex((a) => a.id === asset.id);
  if (idx >= 0) s.assets[idx] = asset;
  else s.assets.push(asset);
  return parseStoryV2(s);
}

export function deleteAsset(v: AxralStoryV2, assetId: string): AxralStoryV2 {
  const s = copyV2(v);
  s.assets = s.assets.filter((a) => a.id !== assetId);
  return parseStoryV2(s);
}

export function updateNodePositions(
  v: AxralStoryV2,
  positions: Record<string, ScenarioNodePosition>
): AxralStoryV2 {
  const s = copyV2(v);
  s.scenario_layout.node_positions = { ...s.scenario_layout.node_positions, ...positions };
  return parseStoryV2(s);
}
