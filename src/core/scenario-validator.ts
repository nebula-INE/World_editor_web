/**
 * Deterministic static Scenario Validation for Interactive Axral Story v2.
 * Checks entry reachability, dead ends, escapeless loops, AST conditions/effects,
 * asset references, and world-canon character/entity consistency.
 */
import type { WorldModel } from './models';
import type { WorldState } from './world_state';
import type {
  AxralStoryV2,
  ConditionAst,
  EffectOp,
  StoryBlockV2,
  StoryFlag,
} from './story-v2';

export type ScenarioIssueSeverity = 'error' | 'warning' | 'suggestion';

export type ScenarioIssueCode =
  | 'missing_entry'
  | 'invalid_entry'
  | 'broken_target'
  | 'unreachable_node'
  | 'dead_end_scene'
  | 'no_ending_reachable'
  | 'escapeless_loop'
  | 'undefined_flag'
  | 'flag_type_mismatch'
  | 'always_false_condition'
  | 'invalid_effect'
  | 'missing_asset_ref'
  | 'missing_asset_blob'
  | 'missing_world_entity';

export interface ScenarioIssue {
  id: string;
  code: ScenarioIssueCode;
  severity: ScenarioIssueSeverity;
  title: string;
  message: string;
  targetType: 'story' | 'scene' | 'choice' | 'ending' | 'block' | 'flag' | 'asset';
  targetId: string;
  sceneId?: string;
}

function collectAtomicConstraints(
  cond: ConditionAst,
  positiveConstraints: Map<string, Set<string>>,
  negativeConstraints: Map<string, Set<string>>
): boolean {
  // Returns true if contradiction detected inside an AND branch
  if (cond.op === 'all') {
    for (const c of cond.conditions) {
      if (collectAtomicConstraints(c, positiveConstraints, negativeConstraints)) return true;
    }
    return false;
  }
  if (cond.op === 'eq') {
    const key = cond.flag_id;
    const val = JSON.stringify(cond.value);
    const pos = positiveConstraints.get(key) ?? new Set<string>();
    if (pos.size > 0 && !pos.has(val)) return true;
    const neg = negativeConstraints.get(key);
    if (neg && neg.has(val)) return true;
    pos.add(val);
    positiveConstraints.set(key, pos);
  } else if (cond.op === 'neq') {
    const key = cond.flag_id;
    const val = JSON.stringify(cond.value);
    const pos = positiveConstraints.get(key);
    if (pos && pos.has(val)) return true;
    const neg = negativeConstraints.get(key) ?? new Set<string>();
    neg.add(val);
    negativeConstraints.set(key, neg);
  }
  return false;
}

function hasStaticContradiction(cond: ConditionAst): boolean {
  if (cond.op === 'all') {
    if (cond.conditions.some((c) => hasStaticContradiction(c))) return true;
    return collectAtomicConstraints(cond, new Map(), new Map());
  }
  if (cond.op === 'any') {
    return cond.conditions.length > 0 && cond.conditions.every((c) => hasStaticContradiction(c));
  }
  if (cond.op === 'not') {
    if (cond.condition.op === 'all' && cond.condition.conditions.length === 0) return true;
  }
  return false;
}

function inspectConditionAst(
  cond: ConditionAst,
  flagMap: Map<string, StoryFlag>,
  choiceId: string,
  sceneId: string,
  issues: ScenarioIssue[]
): void {
  if (hasStaticContradiction(cond)) {
    issues.push({
      id: `cond_false_${choiceId}`,
      code: 'always_false_condition',
      severity: 'warning',
      title: '常に偽になる条件式',
      message: '選択肢の条件式が論理的に矛盾しており、常に選択不能になる可能性があります。',
      targetType: 'choice',
      targetId: choiceId,
      sceneId,
    });
  }

  const walk = (node: ConditionAst) => {
    if ('conditions' in node) {
      node.conditions.forEach(walk);
      return;
    }
    if ('condition' in node) {
      walk(node.condition);
      return;
    }
    const def = flagMap.get(node.flag_id);
    if (!def) {
      issues.push({
        id: `undef_flag_cond_${choiceId}_${node.flag_id}`,
        code: 'undefined_flag',
        severity: 'error',
        title: '未定義のフラグ参照',
        message: `条件式が未定義フラグ「${node.flag_id}」を参照しています。`,
        targetType: 'choice',
        targetId: choiceId,
        sceneId,
      });
      return;
    }
    if (
      (node.op === 'gt' || node.op === 'gte' || node.op === 'lt' || node.op === 'lte') &&
      (def.type !== 'number' || typeof node.value !== 'number')
    ) {
      issues.push({
        id: `type_mismatch_cond_${choiceId}_${def.id}`,
        code: 'flag_type_mismatch',
        severity: 'error',
        title: '条件式の型不一致',
        message: `フラグ「${def.name}」の数値比較に数値型以外が使用されています。`,
        targetType: 'choice',
        targetId: choiceId,
        sceneId,
      });
    } else if (
      (node.op === 'eq' || node.op === 'neq') &&
      ((def.type === 'boolean' && typeof node.value !== 'boolean') ||
        (def.type === 'number' && typeof node.value !== 'number') ||
        (def.type === 'string' && typeof node.value !== 'string'))
    ) {
      issues.push({
        id: `type_mismatch_eq_${choiceId}_${def.id}`,
        code: 'flag_type_mismatch',
        severity: 'error',
        title: '条件比較の型不一致',
        message: `フラグ「${def.name}」(${def.type}) と比較値の型が一致していません。`,
        targetType: 'choice',
        targetId: choiceId,
        sceneId,
      });
    } else if (
      node.op === 'contains' &&
      def.type !== 'string' &&
      def.type !== 'string_list'
    ) {
      issues.push({
        id: `type_mismatch_contains_${choiceId}_${def.id}`,
        code: 'flag_type_mismatch',
        severity: 'error',
        title: 'contains演算子の型不一致',
        message: `フラグ「${def.name}」(${def.type}) には contains を使用できません。`,
        targetType: 'choice',
        targetId: choiceId,
        sceneId,
      });
    }
  };
  walk(cond);
}

function inspectEffects(
  effects: EffectOp[],
  flagMap: Map<string, StoryFlag>,
  choiceId: string,
  sceneId: string,
  issues: ScenarioIssue[]
): void {
  effects.forEach((eff, idx) => {
    const def = flagMap.get(eff.flag_id);
    if (!def) {
      issues.push({
        id: `undef_flag_eff_${choiceId}_${idx}`,
        code: 'undefined_flag',
        severity: 'error',
        title: 'Effectの未定義フラグ参照',
        message: `Effect が未定義フラグ「${eff.flag_id}」を更新しようとしています。`,
        targetType: 'choice',
        targetId: choiceId,
        sceneId,
      });
      return;
    }
    if (eff.op === 'increment' && def.type !== 'number') {
      issues.push({
        id: `invalid_eff_inc_${choiceId}_${idx}`,
        code: 'invalid_effect',
        severity: 'error',
        title: 'incrementの対象型エラー',
        message: `数値型ではないフラグ「${def.name}」(${def.type}) に increment は使用できません。`,
        targetType: 'choice',
        targetId: choiceId,
        sceneId,
      });
    }
    if (eff.op === 'append' && def.type !== 'string_list') {
      issues.push({
        id: `invalid_eff_app_${choiceId}_${idx}`,
        code: 'invalid_effect',
        severity: 'error',
        title: 'appendの対象型エラー',
        message: `文字列リスト型ではないフラグ「${def.name}」(${def.type}) に append は使用できません。`,
        targetType: 'choice',
        targetId: choiceId,
        sceneId,
      });
    }
    if (
      eff.op === 'set' &&
      ((def.type === 'boolean' && typeof eff.value !== 'boolean') ||
        (def.type === 'number' && typeof eff.value !== 'number') ||
        (def.type === 'string' && typeof eff.value !== 'string') ||
        (def.type === 'string_list' && !Array.isArray(eff.value)))
    ) {
      issues.push({
        id: `invalid_eff_set_${choiceId}_${idx}`,
        code: 'flag_type_mismatch',
        severity: 'error',
        title: 'set値の型不一致',
        message: `フラグ「${def.name}」(${def.type}) に互換性のない値が設定されています。`,
        targetType: 'choice',
        targetId: choiceId,
        sceneId,
      });
    }
  });
}

export function validateScenario(
  story: AxralStoryV2,
  options?: {
    worldModel?: WorldModel | WorldState | null;
    availableAssetBlobIds?: Set<string> | null;
  }
): ScenarioIssue[] {
  const issues: ScenarioIssue[] = [];
  const allScenes = story.chapters.flatMap((c) => c.scenes);
  const sceneMap = new Map(allScenes.map((s) => [s.id, s]));
  const endingMap = new Map(story.endings.map((e) => [e.id, e]));
  const flagMap = new Map(story.flags.map((f) => [f.id, f]));
  const assetMap = new Map(story.assets.map((a) => [a.id, a]));

  // 1. Entry scene validation
  if (!story.entry_scene_id) {
    issues.push({
      id: 'missing_entry',
      code: 'missing_entry',
      severity: 'error',
      title: '開始シーン (Entry) が未設定です',
      message: 'インタラクティブ作品の再生開始地点となる Entry Scene を設定してください。',
      targetType: 'story',
      targetId: story.work_id,
    });
  } else if (!sceneMap.has(story.entry_scene_id)) {
    issues.push({
      id: 'invalid_entry',
      code: 'invalid_entry',
      severity: 'error',
      title: '開始シーン (Entry) が存在しません',
      message: `entry_scene_id "${story.entry_scene_id}" に対応するシーンが見つかりません。`,
      targetType: 'story',
      targetId: story.work_id,
    });
  }

  // 2. Choices: broken targets, conditions, effects
  const outgoingChoices = new Map<string, string[]>(); // scene_id -> target_ids
  const reverseEdges = new Map<string, string[]>(); // target_id -> source scene_ids

  for (const choice of story.choices) {
    if (!sceneMap.has(choice.scene_id)) {
      issues.push({
        id: `broken_choice_src_${choice.id}`,
        code: 'broken_target',
        severity: 'error',
        title: '存在しないシーンの選択肢',
        message: `選択肢「${choice.label}」の親シーン "${choice.scene_id}" が存在しません。`,
        targetType: 'choice',
        targetId: choice.id,
      });
      continue;
    }

    const targetValid =
      choice.target_type === 'scene'
        ? sceneMap.has(choice.target_id)
        : endingMap.has(choice.target_id);

    if (!targetValid) {
      issues.push({
        id: `broken_target_${choice.id}`,
        code: 'broken_target',
        severity: 'error',
        title: '遷移先が見つかりません',
        message: `選択肢「${choice.label}」の遷移先 (${choice.target_type}: ${choice.target_id}) が存在しません。`,
        targetType: 'choice',
        targetId: choice.id,
        sceneId: choice.scene_id,
      });
    } else {
      const outs = outgoingChoices.get(choice.scene_id) ?? [];
      outs.push(choice.target_id);
      outgoingChoices.set(choice.scene_id, outs);

      const revs = reverseEdges.get(choice.target_id) ?? [];
      revs.push(choice.scene_id);
      reverseEdges.set(choice.target_id, revs);
    }

    if (choice.condition) {
      inspectConditionAst(choice.condition, flagMap, choice.id, choice.scene_id, issues);
    }
    if (choice.effects && choice.effects.length > 0) {
      inspectEffects(choice.effects, flagMap, choice.id, choice.scene_id, issues);
    }
  }

  // 3. Forward BFS from Entry -> Reachable scenes & endings
  const reachableNodes = new Set<string>();
  if (story.entry_scene_id && sceneMap.has(story.entry_scene_id)) {
    const queue = [story.entry_scene_id];
    reachableNodes.add(story.entry_scene_id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nxt of outgoingChoices.get(cur) ?? []) {
        if (!reachableNodes.has(nxt)) {
          reachableNodes.add(nxt);
          if (sceneMap.has(nxt)) queue.push(nxt);
        }
      }
    }
  }

  for (const sc of allScenes) {
    if (story.entry_scene_id && sceneMap.has(story.entry_scene_id) && !reachableNodes.has(sc.id)) {
      issues.push({
        id: `unreachable_scene_${sc.id}`,
        code: 'unreachable_node',
        severity: 'warning',
        title: '到達不能なシーン',
        message: `シーン「${sc.title}」は Entry Scene からどの分岐を通っても到達できません。`,
        targetType: 'scene',
        targetId: sc.id,
        sceneId: sc.id,
      });
    }
    const outs = story.choices.filter((c) => c.scene_id === sc.id);
    if (outs.length === 0) {
      issues.push({
        id: `dead_end_${sc.id}`,
        code: 'dead_end_scene',
        severity: 'error',
        title: '進行不能なシーン（選択肢なし）',
        message: `シーン「${sc.title}」には次のシーンやエンディングへ進む選択肢がありません。`,
        targetType: 'scene',
        targetId: sc.id,
        sceneId: sc.id,
      });
    }
  }

  for (const end of story.endings) {
    if (story.entry_scene_id && sceneMap.has(story.entry_scene_id) && !reachableNodes.has(end.id)) {
      issues.push({
        id: `unreachable_end_${end.id}`,
        code: 'unreachable_node',
        severity: 'warning',
        title: '到達不能なエンディング',
        message: `エンディング「${end.title}」へ到達できるルートがありません。`,
        targetType: 'ending',
        targetId: end.id,
      });
    }
  }

  // 4. Backward BFS from all Endings -> detect nodes with no path to any Ending & escapeless loops
  const canReachEnding = new Set<string>(story.endings.map((e) => e.id));
  const revQueue = [...story.endings.map((e) => e.id)];
  while (revQueue.length > 0) {
    const cur = revQueue.shift()!;
    for (const prev of reverseEdges.get(cur) ?? []) {
      if (!canReachEnding.has(prev)) {
        canReachEnding.add(prev);
        revQueue.push(prev);
      }
    }
  }

  // Detect cycles among reachable scenes that cannot reach an Ending
  const reportedLoopIds = new Set<string>();
  for (const sc of allScenes) {
    if (!reachableNodes.has(sc.id)) continue;
    const outs = outgoingChoices.get(sc.id) ?? [];
    if (outs.length === 0) continue; // Already flagged as dead_end_scene
    if (!canReachEnding.has(sc.id)) {
      // Check if sc is in a cycle
      const visited = new Set<string>();
      const stack = [...outs];
      let hasCycle = false;
      while (stack.length > 0) {
        const cur = stack.pop()!;
        if (cur === sc.id) {
          hasCycle = true;
          break;
        }
        if (!visited.has(cur) && sceneMap.has(cur)) {
          visited.add(cur);
          stack.push(...(outgoingChoices.get(cur) ?? []));
        }
      }

      if (hasCycle && !reportedLoopIds.has(sc.id)) {
        reportedLoopIds.add(sc.id);
        issues.push({
          id: `escapeless_loop_${sc.id}`,
          code: 'escapeless_loop',
          severity: 'warning',
          title: 'エンディングへ脱出できないループ',
          message: `シーン「${sc.title}」を含むループからどのエンディングにも抜けることができません。`,
          targetType: 'scene',
          targetId: sc.id,
          sceneId: sc.id,
        });
      } else if (!hasCycle) {
        issues.push({
          id: `no_ending_${sc.id}`,
          code: 'no_ending_reachable',
          severity: 'warning',
          title: 'エンディング未接続ルート',
          message: `シーン「${sc.title}」の先からいずれのエンディングにも到達できません。`,
          targetType: 'scene',
          targetId: sc.id,
          sceneId: sc.id,
        });
      }
    }
  }

  // 5. Asset references & uploaded blob checks
  const checkAssetRef = (assetId: string | undefined, blk: StoryBlockV2, sceneId?: string) => {
    if (!assetId) return;
    if (!assetMap.has(assetId)) {
      issues.push({
        id: `missing_asset_ref_${blk.id}_${assetId}`,
        code: 'missing_asset_ref',
        severity: 'warning',
        title: '未登録の素材参照',
        message: `ブロックが Asset ID "${assetId}" を参照していますが、マニフェストに存在しません。`,
        targetType: 'block',
        targetId: blk.id,
        sceneId,
      });
    } else if (
      options?.availableAssetBlobIds &&
      !options.availableAssetBlobIds.has(assetId)
    ) {
      const asset = assetMap.get(assetId)!;
      issues.push({
        id: `missing_asset_blob_${blk.id}_${assetId}`,
        code: 'missing_asset_blob',
        severity: 'warning',
        title: 'ローカル素材ファイル未読込',
        message: `素材「${asset.name}」のローカルファイルがブラウザにまだアップロードされていません。`,
        targetType: 'asset',
        targetId: assetId,
        sceneId,
      });
    }
  };

  const knownEntityIdsOrNames = new Set<string>();
  if (options?.worldModel?.entities) {
    for (const [id, ent] of Object.entries(options.worldModel.entities)) {
      knownEntityIdsOrNames.add(id);
      knownEntityIdsOrNames.add(ent.name.toLowerCase());
    }
  }

  const checkBlock = (blk: StoryBlockV2, sceneId?: string) => {
    checkAssetRef(blk.portrait_asset_id, blk, sceneId);
    checkAssetRef(blk.voice_asset_id, blk, sceneId);
    checkAssetRef(blk.cue?.visual?.asset_id, blk, sceneId);
    checkAssetRef(blk.cue?.audio?.asset_id, blk, sceneId);

    if (options?.worldModel?.entities) {
      if (blk.character_id && blk.character_id.trim()) {
        const key = blk.character_id.trim();
        if (!knownEntityIdsOrNames.has(key) && !knownEntityIdsOrNames.has(key.toLowerCase())) {
          issues.push({
            id: `missing_world_char_${blk.id}_${key}`,
            code: 'missing_world_entity',
            severity: 'suggestion',
            title: '世界設定未登録の話者',
            message: `話者「${key}」は World Graph にまだ登録されていません。`,
            targetType: 'block',
            targetId: blk.id,
            sceneId,
          });
        }
      }
      if (Array.isArray(blk.entity_refs)) {
        for (const ref of blk.entity_refs) {
          if (ref && !knownEntityIdsOrNames.has(ref) && !knownEntityIdsOrNames.has(ref.toLowerCase())) {
            issues.push({
              id: `missing_world_ref_${blk.id}_${ref}`,
              code: 'missing_world_entity',
              severity: 'suggestion',
              title: '世界設定参照が見つかりません',
              message: `参照先エンティティ "${ref}" が World Graph に見つかりません。`,
              targetType: 'block',
              targetId: blk.id,
              sceneId,
            });
          }
        }
      }
    }
  };

  allScenes.forEach((sc) => sc.blocks.forEach((blk) => checkBlock(blk, sc.id)));
  story.endings.forEach((end) => end.blocks.forEach((blk) => checkBlock(blk)));

  return issues;
}
