/**
 * Pure deterministic runtime engine for Interactive Axral Story v2.
 * Shared across Preview Player and exported Web / Offline bundles.
 */
import type {
  AxralStoryV2,
  ConditionAst,
  EffectOp,
  FlagValue,
  PortraitPosition,
  StoryBlockV2,
  StoryChoice,
  StoryEnding,
  StoryFlag,
  StorySceneV2,
} from './story-v2';

export interface StagePortraitState {
  asset_id: string;
  character_id?: string;
  expression?: string;
}

export interface RuntimeStageState {
  background_asset_id: string | null;
  portraits: Record<PortraitPosition, StagePortraitState | null>;
  bgm_asset_id: string | null;
  bgm_loop: boolean;
  last_se_asset_id: string | null;
  last_voice_asset_id: string | null;
  transition: { style: 'fade' | 'cut' | 'flash'; duration_ms: number } | null;
  wait_ms: number | null;
}

export interface RuntimeHistoryEntry {
  step: number;
  kind: 'enter_scene' | 'enter_ending' | 'choice' | 'effect' | 'error';
  node_id: string;
  title: string;
  detail: string;
}

export interface RuntimeCheckpoint {
  scene_id: string;
  block_index: number;
  flag_values: Record<string, FlagValue>;
  stage: RuntimeStageState;
  history_length: number;
}

export interface RuntimeState {
  status: 'playing' | 'awaiting_choice' | 'ended' | 'blocked' | 'error';
  current_node_type: 'scene' | 'ending' | null;
  current_node_id: string | null;
  current_block_index: number;
  flag_values: Record<string, FlagValue>;
  stage: RuntimeStageState;
  history: RuntimeHistoryEntry[];
  checkpoints: RuntimeCheckpoint[];
  error_message?: string;
}

export interface EvaluatedChoice {
  choice: StoryChoice;
  visible: boolean;
  enabled: boolean;
  reason: string;
}

function cloneFlagValues(flags: Record<string, FlagValue>): Record<string, FlagValue> {
  return JSON.parse(JSON.stringify(flags)) as Record<string, FlagValue>;
}

function cloneStage(stage: RuntimeStageState): RuntimeStageState {
  return JSON.parse(JSON.stringify(stage)) as RuntimeStageState;
}

export function createEmptyStage(): RuntimeStageState {
  return {
    background_asset_id: null,
    portraits: { left: null, center: null, right: null },
    bgm_asset_id: null,
    bgm_loop: true,
    last_se_asset_id: null,
    last_voice_asset_id: null,
    transition: null,
    wait_ms: null,
  };
}

export function findSceneById(story: AxralStoryV2, sceneId: string | null): StorySceneV2 | null {
  if (!sceneId) return null;
  for (const ch of story.chapters) {
    const found = ch.scenes.find((s) => s.id === sceneId);
    if (found) return found;
  }
  return null;
}

export function findEndingById(story: AxralStoryV2, endingId: string | null): StoryEnding | null {
  if (!endingId) return null;
  return story.endings.find((e) => e.id === endingId) ?? null;
}

export function getPlayerBlocks(blocks: StoryBlockV2[]): StoryBlockV2[] {
  return blocks.filter((b) => !(b.type === 'note' && b.player_visible !== true));
}

export function evaluateCondition(
  condition: ConditionAst | undefined,
  flagValues: Record<string, FlagValue>,
  flagDefs: StoryFlag[]
): { result: boolean; reason: string; error?: string } {
  if (!condition) return { result: true, reason: '無条件' };

  if ('condition' in condition) {
    const inner = evaluateCondition(condition.condition, flagValues, flagDefs);
    if (inner.error) return { result: false, reason: inner.reason, error: inner.error };
    return {
      result: !inner.result,
      reason: `NOT (${inner.reason}) → ${!inner.result ? '成立' : '不成立'}`,
    };
  }

  if ('conditions' in condition) {
    if (condition.conditions.length === 0) {
      return {
        result: condition.op === 'all',
        reason: condition.op === 'all' ? '空のALL条件(成立)' : '空のANY条件(不成立)',
      };
    }
    const evaluated = condition.conditions.map((c) => evaluateCondition(c, flagValues, flagDefs));
    const firstError = evaluated.find((e) => e.error);
    if (firstError) return firstError;

    const result =
      condition.op === 'all'
        ? evaluated.every((e) => e.result)
        : evaluated.some((e) => e.result);
    const label = condition.op === 'all' ? 'AND' : 'OR';
    return {
      result,
      reason: `${label}(${evaluated.map((e) => e.reason).join(', ')})`,
    };
  }

  const def = flagDefs.find((f) => f.id === condition.flag_id);
  if (!def) {
    return {
      result: false,
      reason: `未定義フラグ: ${condition.flag_id}`,
      error: `未定義のフラグ "${condition.flag_id}" が条件で参照されています。`,
    };
  }

  const actual = flagValues[condition.flag_id];
  const expected = condition.value;

  switch (condition.op) {
    case 'eq': {
      const ok = actual === expected;
      return { result: ok, reason: `${def.name} (${String(actual)}) == ${String(expected)}` };
    }
    case 'neq': {
      const ok = actual !== expected;
      return { result: ok, reason: `${def.name} (${String(actual)}) != ${String(expected)}` };
    }
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      if (typeof actual !== 'number' || typeof expected !== 'number') {
        return {
          result: false,
          reason: `数値比較型の不一致 (${def.name})`,
          error: `フラグ "${def.id}" の数値比較に非数値が指定されました。`,
        };
      }
      const ok =
        condition.op === 'gt'
          ? actual > expected
          : condition.op === 'gte'
          ? actual >= expected
          : condition.op === 'lt'
          ? actual < expected
          : actual <= expected;
      return { result: ok, reason: `${def.name} (${actual}) ${condition.op} ${expected}` };
    }
    case 'contains': {
      if (Array.isArray(actual)) {
        const ok = actual.includes(String(expected));
        return { result: ok, reason: `${def.name} contains "${String(expected)}"` };
      }
      if (typeof actual === 'string') {
        const ok = actual.includes(String(expected));
        return { result: ok, reason: `${def.name} contains "${String(expected)}"` };
      }
      return {
        result: false,
        reason: `contains型の不一致 (${def.name})`,
        error: `フラグ "${def.id}" に対して contains は文字列または配列にのみ使用できます。`,
      };
    }
  }
}

export function applyEffects(
  effects: EffectOp[] | undefined,
  flagValues: Record<string, FlagValue>,
  flagDefs: StoryFlag[]
): { nextFlags: Record<string, FlagValue>; appliedLogs: string[]; errors: string[] } {
  const nextFlags = cloneFlagValues(flagValues);
  const appliedLogs: string[] = [];
  const errors: string[] = [];
  if (!effects || effects.length === 0) {
    return { nextFlags, appliedLogs, errors };
  }

  for (const eff of effects) {
    const def = flagDefs.find((f) => f.id === eff.flag_id);
    if (!def) {
      errors.push(`未定義のフラグ "${eff.flag_id}" への Effect が指定されています。`);
      continue;
    }

    if (eff.op === 'set') {
      if (
        (def.type === 'boolean' && typeof eff.value !== 'boolean') ||
        (def.type === 'number' && typeof eff.value !== 'number') ||
        (def.type === 'string' && typeof eff.value !== 'string') ||
        (def.type === 'string_list' && !Array.isArray(eff.value))
      ) {
        errors.push(`フラグ "${def.id}" (${def.type}) に型の異なる値が設定されました。`);
        continue;
      }
      nextFlags[def.id] = Array.isArray(eff.value) ? [...eff.value] : eff.value;
      appliedLogs.push(`${def.name} = ${JSON.stringify(nextFlags[def.id])}`);
    } else if (eff.op === 'increment') {
      if (def.type !== 'number' || typeof nextFlags[def.id] !== 'number') {
        errors.push(`数値以外のフラグ "${def.id}" に increment は適用できません。`);
        continue;
      }
      const nextVal = (nextFlags[def.id] as number) + eff.amount;
      nextFlags[def.id] = nextVal;
      appliedLogs.push(`${def.name} ${eff.amount >= 0 ? '+' : ''}${eff.amount} → ${nextVal}`);
    } else if (eff.op === 'append') {
      if (def.type !== 'string_list' || !Array.isArray(nextFlags[def.id])) {
        errors.push(`リスト以外のフラグ "${def.id}" に append は適用できません。`);
        continue;
      }
      const arr = [...(nextFlags[def.id] as string[])];
      if (!arr.includes(eff.value)) arr.push(eff.value);
      nextFlags[def.id] = arr;
      appliedLogs.push(`${def.name} += "${eff.value}"`);
    } else if (eff.op === 'clear') {
      nextFlags[def.id] = Array.isArray(def.initial_value)
        ? [...def.initial_value]
        : def.initial_value;
      appliedLogs.push(`${def.name} リセット`);
    }
  }

  return { nextFlags, appliedLogs, errors };
}

function applyBlockToStage(stage: RuntimeStageState, block: StoryBlockV2): RuntimeStageState {
  const next = cloneStage(stage);
  next.last_se_asset_id = null;
  next.last_voice_asset_id = null;
  next.transition = null;
  next.wait_ms = null;

  if (block.type === 'dialogue') {
    if (block.portrait_asset_id) {
      next.portraits.center = {
        asset_id: block.portrait_asset_id,
        character_id: block.character_id ?? undefined,
        expression: block.expression,
      };
    }
    if (block.voice_asset_id) {
      next.last_voice_asset_id = block.voice_asset_id;
    }
  }

  if (block.cue?.visual) {
    const v = block.cue.visual;
    if (v.action === 'show_bg' && v.asset_id) {
      next.background_asset_id = v.asset_id;
    } else if (v.action === 'clear_bg') {
      next.background_asset_id = null;
    } else if (v.action === 'show_portrait' && v.asset_id) {
      const pos: PortraitPosition = v.position ?? 'center';
      next.portraits[pos] = {
        asset_id: v.asset_id,
        character_id: v.character_id,
        expression: v.expression,
      };
    } else if (v.action === 'hide_portrait') {
      const pos: PortraitPosition = v.position ?? 'center';
      next.portraits[pos] = null;
    }
  }

  if (block.cue?.audio) {
    const a = block.cue.audio;
    if (a.action === 'play_bgm' && a.asset_id) {
      next.bgm_asset_id = a.asset_id;
      next.bgm_loop = a.loop ?? true;
    } else if (a.action === 'stop_bgm') {
      next.bgm_asset_id = null;
    } else if (a.action === 'play_se' && a.asset_id) {
      next.last_se_asset_id = a.asset_id;
    } else if (a.action === 'play_voice' && a.asset_id) {
      next.last_voice_asset_id = a.asset_id;
    }
  }

  if (block.cue?.transition) {
    next.transition = {
      style: block.cue.transition.style,
      duration_ms: block.cue.transition.duration_ms ?? 350,
    };
  }

  if (block.cue?.wait) {
    next.wait_ms = block.cue.wait.duration_ms;
  }

  return next;
}

function enterSceneState(
  story: AxralStoryV2,
  scene: StorySceneV2,
  flagValues: Record<string, FlagValue>,
  baseStage: RuntimeStageState,
  history: RuntimeHistoryEntry[],
  checkpoints: RuntimeCheckpoint[]
): RuntimeState {
  const playerBlocks = getPlayerBlocks(scene.blocks);
  const nextHistory: RuntimeHistoryEntry[] = [
    ...history,
    {
      step: history.length + 1,
      kind: 'enter_scene',
      node_id: scene.id,
      title: scene.title,
      detail: `シーン開始 (${playerBlocks.length} ブロック)`,
    },
  ];

  const firstBlock = playerBlocks[0];
  const stage = firstBlock ? applyBlockToStage(baseStage, firstBlock) : cloneStage(baseStage);

  const sceneChoices = story.choices.filter((c) => c.scene_id === scene.id);
  const hasBlocks = playerBlocks.length > 0;

  if (!hasBlocks && sceneChoices.length === 0) {
    return {
      status: 'blocked',
      current_node_type: 'scene',
      current_node_id: scene.id,
      current_block_index: 0,
      flag_values: flagValues,
      stage,
      history: nextHistory,
      checkpoints,
      error_message: `シーン「${scene.title}」に本文も遷移先選択肢もありません。`,
    };
  }

  if (!hasBlocks || playerBlocks.length === 1) {
    // If <=1 block, check if at end of blocks
    if (!hasBlocks) {
      return {
        status: 'awaiting_choice',
        current_node_type: 'scene',
        current_node_id: scene.id,
        current_block_index: 0,
        flag_values: flagValues,
        stage,
        history: nextHistory,
        checkpoints,
      };
    }
  }

  return {
    status: 'playing',
    current_node_type: 'scene',
    current_node_id: scene.id,
    current_block_index: 0,
    flag_values: flagValues,
    stage,
    history: nextHistory,
    checkpoints,
  };
}

export function createRuntimeState(
  story: AxralStoryV2,
  options?: {
    startSceneId?: string | null;
    initialFlagOverrides?: Record<string, FlagValue>;
  }
): RuntimeState {
  const flagValues: Record<string, FlagValue> = {};
  for (const f of story.flags) {
    flagValues[f.id] = Array.isArray(f.initial_value) ? [...f.initial_value] : f.initial_value;
  }
  if (options?.initialFlagOverrides) {
    for (const [k, v] of Object.entries(options.initialFlagOverrides)) {
      if (k in flagValues) {
        flagValues[k] = Array.isArray(v) ? [...v] : v;
      }
    }
  }

  const targetSceneId = options?.startSceneId ?? story.entry_scene_id;
  if (!targetSceneId) {
    return {
      status: 'error',
      current_node_type: null,
      current_node_id: null,
      current_block_index: 0,
      flag_values: flagValues,
      stage: createEmptyStage(),
      history: [
        {
          step: 1,
          kind: 'error',
          node_id: '',
          title: '開始シーン未設定',
          detail: 'Entry Scene が設定されていません。',
        },
      ],
      checkpoints: [],
      error_message: 'Entry Scene が設定されていないため再生を開始できません。',
    };
  }

  const scene = findSceneById(story, targetSceneId);
  if (!scene) {
    return {
      status: 'error',
      current_node_type: null,
      current_node_id: targetSceneId,
      current_block_index: 0,
      flag_values: flagValues,
      stage: createEmptyStage(),
      history: [
        {
          step: 1,
          kind: 'error',
          node_id: targetSceneId,
          title: '開始シーン不明',
          detail: `シーン ID "${targetSceneId}" が見つかりません。`,
        },
      ],
      checkpoints: [],
      error_message: `開始シーン "${targetSceneId}" が見つかりません。`,
    };
  }

  return enterSceneState(story, scene, flagValues, createEmptyStage(), [], []);
}

export function getAvailableChoices(story: AxralStoryV2, state: RuntimeState): EvaluatedChoice[] {
  if (state.current_node_type !== 'scene' || !state.current_node_id) return [];
  const sceneChoices = story.choices
    .filter((c) => c.scene_id === state.current_node_id)
    .sort((a, b) => a.order - b.order);

  return sceneChoices.map((choice) => {
    const evalRes = evaluateCondition(choice.condition, state.flag_values, story.flags);
    if (evalRes.error) {
      return {
        choice,
        visible: true,
        enabled: false,
        reason: evalRes.error,
      };
    }
    const behavior = choice.disabled_behavior ?? 'hide';
    return {
      choice,
      visible: evalRes.result || behavior === 'disable',
      enabled: evalRes.result,
      reason: evalRes.result
        ? evalRes.reason
        : choice.disabled_reason || `条件未達: ${evalRes.reason}`,
    };
  });
}

export function advanceStep(story: AxralStoryV2, state: RuntimeState): RuntimeState {
  if (state.status === 'ended' || state.status === 'error' || state.status === 'blocked') {
    return state;
  }

  if (state.current_node_type === 'ending') {
    const ending = findEndingById(story, state.current_node_id);
    if (!ending) {
      return { ...state, status: 'error', error_message: 'エンディングが見つかりません。' };
    }
    const blocks = getPlayerBlocks(ending.blocks);
    const nextIdx = state.current_block_index + 1;
    if (nextIdx < blocks.length) {
      const nextStage = applyBlockToStage(state.stage, blocks[nextIdx]);
      return {
        ...state,
        current_block_index: nextIdx,
        stage: nextStage,
      };
    }
    return {
      ...state,
      status: 'ended',
    };
  }

  const scene = findSceneById(story, state.current_node_id);
  if (!scene) {
    return { ...state, status: 'error', error_message: '現在のシーンが見つかりません。' };
  }

  const blocks = getPlayerBlocks(scene.blocks);
  const nextIdx = state.current_block_index + 1;
  if (nextIdx < blocks.length) {
    const nextStage = applyBlockToStage(state.stage, blocks[nextIdx]);
    return {
      ...state,
      status: 'playing',
      current_block_index: nextIdx,
      stage: nextStage,
    };
  }

  // Reached end of blocks in this scene: present choices or detect dead-end
  const choices = getAvailableChoices(story, state);
  const visibleChoices = choices.filter((c) => c.visible);
  if (visibleChoices.length === 0) {
    return {
      ...state,
      status: 'blocked',
      error_message:
        choices.length === 0
          ? `シーン「${scene.title}」の先に選択肢やエンディングが接続されていません。`
          : `シーン「${scene.title}」で条件を満たす選択肢が1つもありません。`,
    };
  }

  return {
    ...state,
    status: 'awaiting_choice',
  };
}

export function selectChoice(
  story: AxralStoryV2,
  state: RuntimeState,
  choiceId: string
): RuntimeState {
  if (state.current_node_type !== 'scene' || !state.current_node_id) {
    return state;
  }

  const evaluated = getAvailableChoices(story, state);
  const target = evaluated.find((item) => item.choice.id === choiceId);
  if (!target) {
    return {
      ...state,
      status: 'error',
      error_message: `選択肢 "${choiceId}" が現在のシーンに見つかりません。`,
    };
  }
  if (!target.enabled) {
    return state;
  }

  const checkpoint: RuntimeCheckpoint = {
    scene_id: state.current_node_id,
    block_index: state.current_block_index,
    flag_values: cloneFlagValues(state.flag_values),
    stage: cloneStage(state.stage),
    history_length: state.history.length,
  };

  const effectResult = applyEffects(target.choice.effects, state.flag_values, story.flags);
  const nextHistory: RuntimeHistoryEntry[] = [
    ...state.history,
    {
      step: state.history.length + 1,
      kind: 'choice',
      node_id: target.choice.id,
      title: target.choice.label,
      detail: `選択 → ${target.choice.target_type}:${target.choice.target_id}`,
    },
  ];
  if (effectResult.appliedLogs.length > 0) {
    nextHistory.push({
      step: nextHistory.length + 1,
      kind: 'effect',
      node_id: target.choice.id,
      title: 'フラグ更新',
      detail: effectResult.appliedLogs.join(' / '),
    });
  }
  if (effectResult.errors.length > 0) {
    return {
      ...state,
      status: 'error',
      flag_values: effectResult.nextFlags,
      history: [
        ...nextHistory,
        {
          step: nextHistory.length + 1,
          kind: 'error',
          node_id: target.choice.id,
          title: 'Effectエラー',
          detail: effectResult.errors.join(' / '),
        },
      ],
      checkpoints: [...state.checkpoints, checkpoint],
      error_message: effectResult.errors.join('\n'),
    };
  }

  if (target.choice.target_type === 'ending') {
    const ending = findEndingById(story, target.choice.target_id);
    if (!ending) {
      return {
        ...state,
        status: 'error',
        flag_values: effectResult.nextFlags,
        history: nextHistory,
        checkpoints: [...state.checkpoints, checkpoint],
        error_message: `遷移先のエンディング "${target.choice.target_id}" が見つかりません。`,
      };
    }
    const endBlocks = getPlayerBlocks(ending.blocks);
    const stage = endBlocks[0] ? applyBlockToStage(state.stage, endBlocks[0]) : cloneStage(state.stage);
    return {
      status: endBlocks.length <= 1 ? 'ended' : 'playing',
      current_node_type: 'ending',
      current_node_id: ending.id,
      current_block_index: 0,
      flag_values: effectResult.nextFlags,
      stage,
      history: [
        ...nextHistory,
        {
          step: nextHistory.length + 1,
          kind: 'enter_ending',
          node_id: ending.id,
          title: ending.title,
          detail: ending.summary || 'エンディングに到達',
        },
      ],
      checkpoints: [...state.checkpoints, checkpoint],
    };
  }

  const nextScene = findSceneById(story, target.choice.target_id);
  if (!nextScene) {
    return {
      ...state,
      status: 'error',
      flag_values: effectResult.nextFlags,
      history: nextHistory,
      checkpoints: [...state.checkpoints, checkpoint],
      error_message: `遷移先のシーン "${target.choice.target_id}" が見つかりません。`,
    };
  }

  return enterSceneState(
    story,
    nextScene,
    effectResult.nextFlags,
    state.stage,
    nextHistory,
    [...state.checkpoints, checkpoint]
  );
}

export function stepBackToLastChoice(state: RuntimeState): RuntimeState {
  if (state.checkpoints.length === 0) return state;
  const last = state.checkpoints[state.checkpoints.length - 1];
  return {
    status: 'awaiting_choice',
    current_node_type: 'scene',
    current_node_id: last.scene_id,
    current_block_index: last.block_index,
    flag_values: cloneFlagValues(last.flag_values),
    stage: cloneStage(last.stage),
    history: state.history.slice(0, last.history_length),
    checkpoints: state.checkpoints.slice(0, -1),
  };
}
