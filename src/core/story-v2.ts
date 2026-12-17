/**
 * Portable Interactive Axral Story v2 codec, AST schema, and explicit v1 -> v2 migration.
 * Preserves Axral Story v1 compatibility and existing .axral.json world projects.
 */
import {
  STORY_FORMAT,
  STORY_BLOCK_TYPES,
  WORK_KINDS,
  parseStory,
  type AxralStoryV1,
  type StoryBlock,
  type StoryBlockType,
  type StoryChapter,
  type StoryReferenceFinding,
  type StoryScene,
  type WorkKind,
} from './story';

export const STORY_V2_SCHEMA_VERSION = 2 as const;

export const STORY_V2_BLOCK_TYPES = [
  ...STORY_BLOCK_TYPES,
  'visual_cue',
  'audio_cue',
  'transition',
  'wait',
] as const;

export type StoryBlockTypeV2 = (typeof STORY_V2_BLOCK_TYPES)[number];

export const FLAG_TYPES = ['boolean', 'number', 'string', 'string_list'] as const;
export type StoryFlagType = (typeof FLAG_TYPES)[number];
export type FlagValue = boolean | number | string | string[];
export type FlagPrimitive = boolean | number | string;

export interface StoryFlag {
  id: string;
  name: string;
  type: StoryFlagType;
  initial_value: FlagValue;
  scope: 'work' | 'session';
  description?: string;
  [key: string]: unknown;
}

export const CONDITION_COMPARISON_OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains'] as const;
export const CONDITION_LOGICAL_OPS = ['all', 'any'] as const;
export type ConditionComparisonOp = (typeof CONDITION_COMPARISON_OPS)[number];

export type ConditionAst =
  | {
      op: ConditionComparisonOp;
      flag_id: string;
      value: FlagPrimitive;
    }
  | {
      op: 'all' | 'any';
      conditions: ConditionAst[];
    }
  | {
      op: 'not';
      condition: ConditionAst;
    };

export const EFFECT_OPS = ['set', 'increment', 'append', 'clear'] as const;
export type EffectOp =
  | { op: 'set'; flag_id: string; value: FlagValue }
  | { op: 'increment'; flag_id: string; amount: number }
  | { op: 'append'; flag_id: string; value: string }
  | { op: 'clear'; flag_id: string };

export const TARGET_TYPES = ['scene', 'ending'] as const;
export type ChoiceTargetType = (typeof TARGET_TYPES)[number];

export interface StoryChoice {
  id: string;
  scene_id: string;
  label: string;
  order: number;
  target_type: ChoiceTargetType;
  target_id: string;
  condition?: ConditionAst;
  effects?: EffectOp[];
  disabled_behavior?: 'hide' | 'disable';
  disabled_reason?: string;
  [key: string]: unknown;
}

export const ASSET_KINDS = [
  'background',
  'portrait',
  'audio_bgm',
  'audio_se',
  'audio_voice',
  'other',
] as const;
export type StoryAssetKind = (typeof ASSET_KINDS)[number];

export interface StoryAsset {
  id: string;
  name: string;
  kind: StoryAssetKind;
  relative_path: string;
  mime_type: string;
  size_bytes?: number;
  character_id?: string;
  expression?: string;
  [key: string]: unknown;
}

export type PortraitPosition = 'left' | 'center' | 'right';

export interface VisualCuePayload {
  action: 'show_bg' | 'clear_bg' | 'show_portrait' | 'hide_portrait';
  asset_id?: string;
  position?: PortraitPosition;
  character_id?: string;
  expression?: string;
  layer?: number;
}

export interface AudioCuePayload {
  action: 'play_bgm' | 'stop_bgm' | 'play_se' | 'play_voice';
  asset_id?: string;
  volume?: number;
  loop?: boolean;
}

export interface TransitionCuePayload {
  style: 'fade' | 'cut' | 'flash';
  duration_ms?: number;
}

export interface WaitCuePayload {
  duration_ms: number;
}

export interface PresentationCue {
  visual?: VisualCuePayload;
  audio?: AudioCuePayload;
  transition?: TransitionCuePayload;
  wait?: WaitCuePayload;
  [key: string]: unknown;
}

export interface StoryBlockV2 {
  id: string;
  type: StoryBlockTypeV2;
  order: number;
  text: string;
  character_id?: string | null;
  entity_refs?: string[];
  speaker_name?: string;
  portrait_asset_id?: string;
  expression?: string;
  voice_asset_id?: string;
  cue?: PresentationCue;
  player_visible?: boolean;
  [key: string]: unknown;
}

export interface StorySceneV2 {
  id: string;
  title: string;
  order: number;
  blocks: StoryBlockV2[];
  [key: string]: unknown;
}

export interface StoryChapterV2 {
  id: string;
  title: string;
  order: number;
  scenes: StorySceneV2[];
  [key: string]: unknown;
}

export interface StoryEnding {
  id: string;
  title: string;
  summary?: string;
  route_id?: string;
  blocks: StoryBlockV2[];
  [key: string]: unknown;
}

export interface ScenarioNodePosition {
  x: number;
  y: number;
}

export interface ScenarioLayout {
  node_positions: Record<string, ScenarioNodePosition>;
  collapsed_chapters?: string[];
  viewport?: { x: number; y: number; scale: number };
  [key: string]: unknown;
}

export interface AxralStoryV2 {
  format: typeof STORY_FORMAT;
  schema_version: typeof STORY_V2_SCHEMA_VERSION;
  work_id: string;
  title: string;
  kind: WorkKind;
  chapters: StoryChapterV2[];
  entry_scene_id: string | null;
  flags: StoryFlag[];
  choices: StoryChoice[];
  endings: StoryEnding[];
  assets: StoryAsset[];
  scenario_layout: ScenarioLayout;
  [key: string]: unknown;
}

export type AnyAxralStory = AxralStoryV1 | AxralStoryV2;

export type StoryMigrationResult =
  | {
      ok: true;
      storyV2: AxralStoryV2;
      backupV1Json: string;
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
    };

export function isStoryV2(story: unknown): story is AxralStoryV2 {
  return (
    typeof story === 'object' &&
    story !== null &&
    !Array.isArray(story) &&
    (story as Record<string, unknown>).format === STORY_FORMAT &&
    (story as Record<string, unknown>).schema_version === STORY_V2_SCHEMA_VERSION
  );
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function assertStr(v: unknown, p: string): asserts v is string {
  if (typeof v !== 'string') throw new Error(`${p}は文字列である必要があります。`);
}

function assertNonEmptyStr(v: unknown, p: string): asserts v is string {
  assertStr(v, p);
  if (!v) throw new Error(`${p}は空にできません。`);
}

function assertOrder(v: unknown, p: string, expected: number): asserts v is number {
  if (!Number.isSafeInteger(v) || v !== expected) {
    throw new Error(`${p}は配列位置と一致する整数(${expected})である必要があります。`);
  }
}

function assertFiniteNum(v: unknown, p: string): asserts v is number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`${p}は有限の数値である必要があります。`);
  }
}

function isPrimitive(v: unknown): v is FlagPrimitive {
  return (
    typeof v === 'boolean' ||
    typeof v === 'string' ||
    (typeof v === 'number' && Number.isFinite(v))
  );
}

function validateFlagValue(value: unknown, type: StoryFlagType, path: string): void {
  if (type === 'boolean' && typeof value !== 'boolean') {
    throw new Error(`${path}は真偽値(boolean)である必要があります。`);
  }
  if (type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error(`${path}は数値(number)である必要があります。`);
  }
  if (type === 'string' && typeof value !== 'string') {
    throw new Error(`${path}は文字列(string)である必要があります。`);
  }
  if (
    type === 'string_list' &&
    (!Array.isArray(value) || !value.every((item) => typeof item === 'string'))
  ) {
    throw new Error(`${path}は文字列配列(string[])である必要があります。`);
  }
}

export function validateConditionAst(cond: unknown, path: string): void {
  if (!isRecord(cond)) throw new Error(`${path}は条件オブジェクトである必要があります。`);
  const op = cond.op;
  if (typeof op !== 'string') throw new Error(`${path}.opは文字列である必要があります。`);

  if ((CONDITION_COMPARISON_OPS as readonly string[]).includes(op)) {
    assertNonEmptyStr(cond.flag_id, `${path}.flag_id`);
    if (!isPrimitive(cond.value)) {
      throw new Error(`${path}.valueは真偽値・数値・文字列のいずれかである必要があります。`);
    }
    return;
  }

  if (op === 'all' || op === 'any') {
    if (!Array.isArray(cond.conditions)) {
      throw new Error(`${path}.conditionsは配列である必要があります。`);
    }
    cond.conditions.forEach((child, idx) => validateConditionAst(child, `${path}.conditions[${idx}]`));
    return;
  }

  if (op === 'not') {
    validateConditionAst(cond.condition, `${path}.condition`);
    return;
  }

  throw new Error(`${path}.opに未対応の演算子が指定されています: ${op}`);
}

export function validateEffectOp(eff: unknown, path: string): void {
  if (!isRecord(eff)) throw new Error(`${path}はEffectオブジェクトである必要があります。`);
  const op = eff.op;
  if (typeof op !== 'string') throw new Error(`${path}.opは文字列である必要があります。`);

  if (op === 'set') {
    assertNonEmptyStr(eff.flag_id, `${path}.flag_id`);
    const v = eff.value;
    const valid =
      isPrimitive(v) || (Array.isArray(v) && v.every((item) => typeof item === 'string'));
    if (!valid) {
      throw new Error(`${path}.valueの型が不正です。`);
    }
    return;
  }

  if (op === 'increment') {
    assertNonEmptyStr(eff.flag_id, `${path}.flag_id`);
    assertFiniteNum(eff.amount, `${path}.amount`);
    return;
  }

  if (op === 'append') {
    assertNonEmptyStr(eff.flag_id, `${path}.flag_id`);
    assertStr(eff.value, `${path}.value`);
    return;
  }

  if (op === 'clear') {
    assertNonEmptyStr(eff.flag_id, `${path}.flag_id`);
    return;
  }

  throw new Error(`${path}.opに未対応の操作が指定されています: ${op}`);
}

function validateCue(cue: unknown, path: string): void {
  if (!isRecord(cue)) throw new Error(`${path}はオブジェクトである必要があります。`);
  if (cue.visual !== undefined) {
    if (!isRecord(cue.visual)) throw new Error(`${path}.visualはオブジェクトである必要があります。`);
    const action = cue.visual.action;
    if (
      action !== 'show_bg' &&
      action !== 'clear_bg' &&
      action !== 'show_portrait' &&
      action !== 'hide_portrait'
    ) {
      throw new Error(`${path}.visual.actionが不正です。`);
    }
    if (cue.visual.asset_id !== undefined) assertStr(cue.visual.asset_id, `${path}.visual.asset_id`);
    if (
      cue.visual.position !== undefined &&
      cue.visual.position !== 'left' &&
      cue.visual.position !== 'center' &&
      cue.visual.position !== 'right'
    ) {
      throw new Error(`${path}.visual.positionが不正です。`);
    }
  }
  if (cue.audio !== undefined) {
    if (!isRecord(cue.audio)) throw new Error(`${path}.audioはオブジェクトである必要があります。`);
    const action = cue.audio.action;
    if (
      action !== 'play_bgm' &&
      action !== 'stop_bgm' &&
      action !== 'play_se' &&
      action !== 'play_voice'
    ) {
      throw new Error(`${path}.audio.actionが不正です。`);
    }
    if (cue.audio.asset_id !== undefined) assertStr(cue.audio.asset_id, `${path}.audio.asset_id`);
    if (cue.audio.volume !== undefined) assertFiniteNum(cue.audio.volume, `${path}.audio.volume`);
    if (cue.audio.loop !== undefined && typeof cue.audio.loop !== 'boolean') {
      throw new Error(`${path}.audio.loopは真偽値である必要があります。`);
    }
  }
  if (cue.transition !== undefined) {
    if (!isRecord(cue.transition)) throw new Error(`${path}.transitionはオブジェクトである必要があります。`);
    if (
      cue.transition.style !== 'fade' &&
      cue.transition.style !== 'cut' &&
      cue.transition.style !== 'flash'
    ) {
      throw new Error(`${path}.transition.styleが不正です。`);
    }
    if (cue.transition.duration_ms !== undefined) {
      assertFiniteNum(cue.transition.duration_ms, `${path}.transition.duration_ms`);
    }
  }
  if (cue.wait !== undefined) {
    if (!isRecord(cue.wait)) throw new Error(`${path}.waitはオブジェクトである必要があります。`);
    assertFiniteNum(cue.wait.duration_ms, `${path}.wait.duration_ms`);
  }
}

function validateBlockV2(
  b: unknown,
  bp: string,
  bi: number,
  registerId: (v: unknown, p: string) => void
): void {
  if (!isRecord(b)) throw new Error(`${bp}はオブジェクトである必要があります。`);
  registerId(b.id, `${bp}.id`);
  if (typeof b.type !== 'string' || !(STORY_V2_BLOCK_TYPES as readonly string[]).includes(b.type)) {
    throw new Error(`${bp}.typeは対応するv2ブロック種別である必要があります: ${String(b.type)}`);
  }
  assertOrder(b.order, `${bp}.order`, bi);
  assertStr(b.text, `${bp}.text`);
  if (b.character_id !== undefined && b.character_id !== null) {
    assertStr(b.character_id, `${bp}.character_id`);
  }
  if (
    b.entity_refs !== undefined &&
    (!Array.isArray(b.entity_refs) || !b.entity_refs.every((r) => typeof r === 'string'))
  ) {
    throw new Error(`${bp}.entity_refsは文字列配列である必要があります。`);
  }
  if (b.speaker_name !== undefined) assertStr(b.speaker_name, `${bp}.speaker_name`);
  if (b.portrait_asset_id !== undefined) assertStr(b.portrait_asset_id, `${bp}.portrait_asset_id`);
  if (b.expression !== undefined) assertStr(b.expression, `${bp}.expression`);
  if (b.voice_asset_id !== undefined) assertStr(b.voice_asset_id, `${bp}.voice_asset_id`);
  if (b.player_visible !== undefined && typeof b.player_visible !== 'boolean') {
    throw new Error(`${bp}.player_visibleは真偽値である必要があります。`);
  }
  if (b.cue !== undefined) validateCue(b.cue, `${bp}.cue`);
}

export function parseStoryV2(value: unknown): AxralStoryV2 {
  if (!isRecord(value) || value.format !== STORY_FORMAT) {
    throw new Error('Axral Story形式ではありません。');
  }
  if (value.schema_version !== STORY_V2_SCHEMA_VERSION) {
    throw new Error(`未対応のAxral Story v2 schema_versionです: ${String(value.schema_version)}`);
  }

  assertNonEmptyStr(value.work_id, 'work_id');
  assertStr(value.title, 'title');
  if (typeof value.kind !== 'string' || !(WORK_KINDS as readonly string[]).includes(value.kind)) {
    throw new Error('kindは対応する作品種別である必要があります。');
  }
  if (!Array.isArray(value.chapters)) {
    throw new Error('chaptersは配列である必要があります。');
  }

  if (value.entry_scene_id !== null && value.entry_scene_id !== undefined) {
    assertStr(value.entry_scene_id, 'entry_scene_id');
  }

  const ids = new Set<string>();
  const registerId = (v: unknown, p: string) => {
    assertNonEmptyStr(v, p);
    if (ids.has(v)) throw new Error(`IDが重複しています: ${v}`);
    ids.add(v);
  };

  value.chapters.forEach((c: unknown, ci: number) => {
    const cp = `chapters[${ci}]`;
    if (!isRecord(c)) throw new Error(`${cp}はオブジェクトである必要があります。`);
    registerId(c.id, `${cp}.id`);
    assertStr(c.title, `${cp}.title`);
    assertOrder(c.order, `${cp}.order`, ci);
    if (!Array.isArray(c.scenes)) throw new Error(`${cp}.scenesは配列である必要があります。`);

    c.scenes.forEach((s: unknown, si: number) => {
      const sp = `${cp}.scenes[${si}]`;
      if (!isRecord(s)) throw new Error(`${sp}はオブジェクトである必要があります。`);
      registerId(s.id, `${sp}.id`);
      assertStr(s.title, `${sp}.title`);
      assertOrder(s.order, `${sp}.order`, si);
      if (!Array.isArray(s.blocks)) throw new Error(`${sp}.blocksは配列である必要があります。`);
      s.blocks.forEach((b: unknown, bi: number) => validateBlockV2(b, `${sp}.blocks[${bi}]`, bi, registerId));
    });
  });

  if (!Array.isArray(value.flags)) throw new Error('flagsは配列である必要があります。');
  value.flags.forEach((f: unknown, fi: number) => {
    const fp = `flags[${fi}]`;
    if (!isRecord(f)) throw new Error(`${fp}はオブジェクトである必要があります。`);
    registerId(f.id, `${fp}.id`);
    assertStr(f.name, `${fp}.name`);
    if (typeof f.type !== 'string' || !(FLAG_TYPES as readonly string[]).includes(f.type)) {
      throw new Error(`${fp}.typeは対応するフラグ型である必要があります。`);
    }
    validateFlagValue(f.initial_value, f.type as StoryFlagType, `${fp}.initial_value`);
    if (f.scope !== 'work' && f.scope !== 'session') {
      throw new Error(`${fp}.scopeはworkまたはsessionである必要があります。`);
    }
    if (f.description !== undefined) assertStr(f.description, `${fp}.description`);
  });

  if (!Array.isArray(value.choices)) throw new Error('choicesは配列である必要があります。');
  const perSceneChoiceCounters = new Map<string, number>();
  value.choices.forEach((ch: unknown, chi: number) => {
    const chp = `choices[${chi}]`;
    if (!isRecord(ch)) throw new Error(`${chp}はオブジェクトである必要があります。`);
    registerId(ch.id, `${chp}.id`);
    assertNonEmptyStr(ch.scene_id, `${chp}.scene_id`);
    assertStr(ch.label, `${chp}.label`);
    const expectedOrder = perSceneChoiceCounters.get(ch.scene_id) ?? 0;
    assertOrder(ch.order, `${chp}.order`, expectedOrder);
    perSceneChoiceCounters.set(ch.scene_id, expectedOrder + 1);

    if (ch.target_type !== 'scene' && ch.target_type !== 'ending') {
      throw new Error(`${chp}.target_typeはsceneまたはendingである必要があります。`);
    }
    assertNonEmptyStr(ch.target_id, `${chp}.target_id`);
    if (ch.condition !== undefined) validateConditionAst(ch.condition, `${chp}.condition`);
    if (ch.effects !== undefined) {
      if (!Array.isArray(ch.effects)) throw new Error(`${chp}.effectsは配列である必要があります。`);
      ch.effects.forEach((ef, efi) => validateEffectOp(ef, `${chp}.effects[${efi}]`));
    }
    if (
      ch.disabled_behavior !== undefined &&
      ch.disabled_behavior !== 'hide' &&
      ch.disabled_behavior !== 'disable'
    ) {
      throw new Error(`${chp}.disabled_behaviorが不正です。`);
    }
    if (ch.disabled_reason !== undefined) assertStr(ch.disabled_reason, `${chp}.disabled_reason`);
  });

  if (!Array.isArray(value.endings)) throw new Error('endingsは配列である必要があります。');
  value.endings.forEach((e: unknown, ei: number) => {
    const ep = `endings[${ei}]`;
    if (!isRecord(e)) throw new Error(`${ep}はオブジェクトである必要があります。`);
    registerId(e.id, `${ep}.id`);
    assertStr(e.title, `${ep}.title`);
    if (e.summary !== undefined) assertStr(e.summary, `${ep}.summary`);
    if (e.route_id !== undefined) assertStr(e.route_id, `${ep}.route_id`);
    if (!Array.isArray(e.blocks)) throw new Error(`${ep}.blocksは配列である必要があります。`);
    e.blocks.forEach((b: unknown, bi: number) => validateBlockV2(b, `${ep}.blocks[${bi}]`, bi, registerId));
  });

  if (!Array.isArray(value.assets)) throw new Error('assetsは配列である必要があります。');
  value.assets.forEach((a: unknown, ai: number) => {
    const ap = `assets[${ai}]`;
    if (!isRecord(a)) throw new Error(`${ap}はオブジェクトである必要があります。`);
    registerId(a.id, `${ap}.id`);
    assertStr(a.name, `${ap}.name`);
    if (typeof a.kind !== 'string' || !(ASSET_KINDS as readonly string[]).includes(a.kind)) {
      throw new Error(`${ap}.kindが不正です。`);
    }
    assertNonEmptyStr(a.relative_path, `${ap}.relative_path`);
    assertStr(a.mime_type, `${ap}.mime_type`);
    if (a.size_bytes !== undefined) assertFiniteNum(a.size_bytes, `${ap}.size_bytes`);
    if (a.character_id !== undefined) assertStr(a.character_id, `${ap}.character_id`);
    if (a.expression !== undefined) assertStr(a.expression, `${ap}.expression`);
  });

  if (!isRecord(value.scenario_layout)) {
    throw new Error('scenario_layoutはオブジェクトである必要があります。');
  }
  if (!isRecord(value.scenario_layout.node_positions)) {
    throw new Error('scenario_layout.node_positionsはオブジェクトである必要があります。');
  }
  for (const [nodeId, pos] of Object.entries(value.scenario_layout.node_positions)) {
    if (!isRecord(pos)) {
      throw new Error(`scenario_layout.node_positions.${nodeId}はオブジェクトである必要があります。`);
    }
    assertFiniteNum(pos.x, `scenario_layout.node_positions.${nodeId}.x`);
    assertFiniteNum(pos.y, `scenario_layout.node_positions.${nodeId}.y`);
  }

  const clone = JSON.parse(JSON.stringify(value)) as AxralStoryV2;
  if (clone.entry_scene_id === undefined) clone.entry_scene_id = null;
  return clone;
}

export function serializeStoryV2(value: unknown): string {
  return JSON.stringify(parseStoryV2(value), null, 2) + '\n';
}

/**
 * Parses either Axral Story v1 or Axral Story v2 without implicit upgrading.
 */
export function parseAnyStory(value: unknown): AnyAxralStory {
  if (!isRecord(value) || value.format !== STORY_FORMAT) {
    throw new Error('Axral Story形式ではありません。');
  }
  if (value.schema_version === 1) {
    return parseStory(value);
  }
  if (value.schema_version === 2) {
    return parseStoryV2(value);
  }
  throw new Error(`未対応のAxral Story schema_versionです: ${String(value.schema_version)}`);
}

export function serializeAnyStory(value: AnyAxralStory): string {
  if (isStoryV2(value)) {
    return serializeStoryV2(value);
  }
  return JSON.stringify(parseStory(value), null, 2) + '\n';
}

export function validateStoryV2References(
  value: unknown,
  known: Set<string>
): StoryReferenceFinding[] {
  const story = parseStoryV2(value);
  const out: StoryReferenceFinding[] = [];
  story.chapters.forEach((c, ci) =>
    c.scenes.forEach((s, si) =>
      s.blocks.forEach((b, bi) => {
        const refs = [...(b.entity_refs ?? [])];
        if (b.character_id) refs.push(b.character_id);
        refs.forEach((ref) => {
          if (!known.has(ref)) {
            out.push({
              path: `chapters[${ci}].scenes[${si}].blocks[${bi}]`,
              entity_id: ref,
              message: `参照先の世界設定IDが見つかりません: ${ref}`,
            });
          }
        });
      })
    )
  );
  story.endings.forEach((e, ei) =>
    e.blocks.forEach((b, bi) => {
      const refs = [...(b.entity_refs ?? [])];
      if (b.character_id) refs.push(b.character_id);
      refs.forEach((ref) => {
        if (!known.has(ref)) {
          out.push({
            path: `endings[${ei}].blocks[${bi}]`,
            entity_id: ref,
            message: `参照先の世界設定IDが見つかりません: ${ref}`,
          });
        }
      });
    })
  );
  return out;
}

/**
 * Pure explicit migration from Story v1 to Interactive Story v2.
 * Never mutates the original v1 payload and produces a verified v1 JSON backup alongside v2.
 */
export function migrateStoryV1ToV2(v1Input: unknown): StoryMigrationResult {
  let validV1: AxralStoryV1;
  try {
    validV1 = parseStory(v1Input);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const backupV1Json = JSON.stringify(validV1, null, 2) + '\n';
  const warnings: string[] = [];

  const cloned = JSON.parse(JSON.stringify(validV1)) as Record<string, unknown>;
  const nodePositions: Record<string, ScenarioNodePosition> = {};
  let firstSceneId: string | null = null;
  let colIdx = 0;

  validV1.chapters.forEach((ch, ci) => {
    ch.scenes.forEach((sc, si) => {
      if (firstSceneId === null) firstSceneId = sc.id;
      nodePositions[sc.id] = {
        x: 120 + colIdx * 300,
        y: 120 + (ci % 2) * 180 + si * 20,
      };
      colIdx++;
    });
  });

  if (firstSceneId === null) {
    warnings.push('シーンが存在しないため、Entry Scene は未設定 (null) として移行しました。');
  }

  const candidateV2: AxralStoryV2 = {
    ...(cloned as Omit<
      AxralStoryV2,
      'schema_version' | 'entry_scene_id' | 'flags' | 'choices' | 'endings' | 'assets' | 'scenario_layout'
    >),
    format: STORY_FORMAT,
    schema_version: STORY_V2_SCHEMA_VERSION,
    work_id: validV1.work_id,
    title: validV1.title,
    kind: validV1.kind,
    chapters: (cloned.chapters as StoryChapterV2[]) ?? [],
    entry_scene_id: firstSceneId,
    flags: [],
    choices: [],
    endings: [],
    assets: [],
    scenario_layout: {
      node_positions: nodePositions,
    },
  };

  try {
    const validatedV2 = parseStoryV2(candidateV2);
    return {
      ok: true,
      storyV2: validatedV2,
      backupV1Json,
      warnings,
    };
  } catch (error) {
    return {
      ok: false,
      error: `v2 移行検証に失敗しました: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export function createEmptyStoryV2(
  workId: string,
  title: string,
  kind: WorkKind = 'game_scenario',
  firstChapterId = 'chap_001',
  firstSceneId = 'scene_001'
): AxralStoryV2 {
  return parseStoryV2({
    format: STORY_FORMAT,
    schema_version: STORY_V2_SCHEMA_VERSION,
    work_id: workId,
    title,
    kind,
    entry_scene_id: firstSceneId,
    chapters: [
      {
        id: firstChapterId,
        title: '第1章',
        order: 0,
        scenes: [
          {
            id: firstSceneId,
            title: 'オープニング',
            order: 0,
            blocks: [],
          },
        ],
      },
    ],
    flags: [],
    choices: [],
    endings: [],
    assets: [],
    scenario_layout: {
      node_positions: {
        [firstSceneId]: { x: 140, y: 160 },
      },
    },
  });
}
