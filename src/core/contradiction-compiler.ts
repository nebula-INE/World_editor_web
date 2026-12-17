/**
 * Axral WorldCode - Deterministic 4-Domain Contradiction Compiler
 *
 * Purely rule-based, sub-millisecond verification engine across:
 *   1. logic_temporal   : Relation polarity, exclusive membership, cycles, demise vs. action, timeline intervals
 *   2. spatial_layer    : Bi-location at same timestamp t, cross-layer boundary violations
 *   3. prose_attribute  : Full-text dead-entity active mentions, attribute/age/affiliation drift, unrecorded fate events
 *   4. epistemic_pov    : Reality vs. Knowledge (POV / Speaker secret leaks before knowledge acquisition)
 */

import type { Event } from './events';
import type { ForeshadowingItem } from './foreshadowing';
import { validateForeshadowing } from './foreshadowing';
import type { IndexResult } from './indexer';
import type { Entity, Relation, WorldModel } from './models';
import type { ParseResult, SecretDeclaration } from './parser';
import type { AnyAxralStory } from './story-v2';
import { WorldState, type WorldStateEngine } from './world_state';

type StoryScene = AnyAxralStory['chapters'][number]['scenes'][number];

export type ContradictionDomain =
  | 'logic_temporal'
  | 'spatial_layer'
  | 'prose_attribute'
  | 'epistemic_pov';

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export type QuickFixKind =
  | 'add_entity_codex'
  | 'add_alias_codex'
  | 'add_death_event'
  | 'add_knowledge_event'
  | 'add_location_event'
  | 'add_relation_end_event'
  | 'shift_event_timestamp'
  | 'shift_scene_timestamp'
  | 'sync_scene_layer'
  | 'sync_scene_location'
  | 'grant_cross_layer'
  | 'update_entity_layer'
  | 'update_entity_attr'
  | 'sync_block_speaker';

export interface QuickFixAction {
  id: string;
  kind: QuickFixKind;
  label: string;
  description: string;
  previewBefore: string;
  previewAfter: string;
  params: Record<string, any>;
}

export interface BlastRadiusSummary {
  entityIds: string[];
  entityNames: string[];
  relationIds: string[];
  relationLabels: string[];
  eventIds: string[];
  eventLabels: string[];
  storyTargets: {
    chapterIndex: number;
    chapterTitle: string;
    sceneId: string;
    sceneTitle: string;
    blockId?: string;
    reason: string;
  }[];
  totalImpactedCount: number;
}

export interface ContradictionDiagnostic {
  id: string;
  code: string;
  domain: ContradictionDomain;
  severity: DiagnosticSeverity;
  title: string;
  message: string;
  line?: number | null;
  timestamp?: number | null;
  sourceKind: 'codex' | 'event' | 'story' | 'foreshadowing';
  chapterIndex?: number;
  sceneIndex?: number;
  sceneId?: string;
  blockIndex?: number;
  blockId?: string;
  eventId?: string;
  involvedEntityIds: string[];
  involvedEntityNames: string[];
  blastRadius: BlastRadiusSummary;
  quickFixes: QuickFixAction[];
}

export interface CompilerInput {
  parseResult: ParseResult;
  engine: WorldStateEngine;
  events: Event[];
  indexResult?: IndexResult | null;
  story?: AnyAxralStory | null;
  foreshadowingItems?: ForeshadowingItem[];
}

export interface CompilerReport {
  diagnostics: ContradictionDiagnostic[];
  countsByDomain: Record<ContradictionDomain, number>;
  countsBySeverity: Record<DiagnosticSeverity, number>;
  secrets: SecretDeclaration[];
  durationMs: number;
}

export const DEAD_EXISTENCE_VALUES = new Set([
  'dead', 'deceased', 'destroyed', 'died', 'erased', 'sealed', 'lost',
  '死亡', '封印', '消滅', '破壊', '故人',
]);

// Opposite / mutually exclusive relation polarity groups
const LETHAL_RELATIONS = new Set(['殺害', '抹殺', '処刑']);
const HOSTILE_RELATIONS = new Set(['対立', '敵対', '裏切り', '憎悪', '抗争']);
const COOPERATIVE_RELATIONS = new Set(['友好', '協力', '同盟', '婚姻', '結婚', '恋愛', '師弟', '尊敬', '信頼']);
const NON_REFLEXIVE_RELATIONS = new Set(['親子', '婚姻', '結婚', '殺害', '師弟', '所属', '統治', '上下関係']);
const HIERARCHICAL_ACYCLIC_RELATIONS = new Set(['親子', '師弟', '統治', '上下関係']);

const RETROSPECTIVE_GUARDS = [
  'かつて', '昔', '生前', '故人', '墓', '墓前', '遺言', '思い出', '記憶',
  '回想', '夢の中', '幻影', '幻覚', '幽霊', '亡霊', '死んだ', '亡くなった',
  '命日', '追悼', '肖像画', '写真', '記録に', '歴史書', '伝説',
];

const ACTIVE_PRESENCE_VERBS = [
  '言った', '笑った', '微笑んだ', '歩いた', '走った', '現れた', '到着', '戦った',
  '頷いた', '立っている', '座っている', '見ている', '見つめた', '答えた', '叫んだ',
  '手を伸ば', '立ち上が', '扉を開け', '剣を抜', '駆け寄', '呟いた', '囁いた',
];

/** Extract scene location from explicit field or screenplay slugline (`〇 場所（時間）`). */
export function resolveSceneLocation(scene: StoryScene): string | null {
  const explicit = (scene as any).location;
  if (typeof explicit === 'string' && explicit.trim().length > 0) {
    return explicit.trim();
  }
  for (const blk of scene.blocks) {
    if (blk.type === 'direction') {
      const trimmed = blk.text.trim();
      if (trimmed.startsWith('〇') || trimmed.startsWith('○')) {
        const line = trimmed.split('\n')[0].replace(/^[〇○]\s*/, '').trim();
        // Strip trailing parenthetical time-of-day like （夜） or (昼)
        const cleaned = line.replace(/[（(][^）)]*[）)]\s*$/, '').trim();
        if (cleaned.length > 0) return cleaned;
      }
    }
  }
  return null;
}

export function resolveSceneTimestamp(scene: StoryScene): number {
  return typeof (scene as any).timestamp === 'number' && Number.isFinite((scene as any).timestamp)
    ? (scene as any).timestamp
    : 0;
}

function findEntityMatch(nameOrAlias: string, entities: Record<string, Entity>): Entity | undefined {
  const trimmed = nameOrAlias.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  for (const ent of Object.values(entities)) {
    if (ent.id === trimmed || ent.name.toLowerCase() === lower) return ent;
    if (ent.aliases && ent.aliases.some(a => a.toLowerCase() === lower)) return ent;
  }
  return undefined;
}

/** Longest-match entity & alias scanner in a piece of Japanese/English text. */
function scanTextEntityMentions(
  text: string,
  entities: Record<string, Entity>
): { entity: Entity; matchedName: string; index: number }[] {
  if (!text) return [];
  const candidates: { entity: Entity; term: string }[] = [];
  for (const ent of Object.values(entities)) {
    if (ent.name && ent.name.length >= 2) {
      candidates.push({ entity: ent, term: ent.name });
    } else if (ent.name && ent.name.length === 1 && /^[A-Za-z\u4E00-\u9FFF]$/.test(ent.name)) {
      candidates.push({ entity: ent, term: ent.name });
    }
    for (const al of ent.aliases || []) {
      if (al && al.length >= 2) candidates.push({ entity: ent, term: al });
    }
  }
  // Longest terms first to avoid partial overlap
  candidates.sort((a, b) => b.term.length - a.term.length);

  const occupied: [number, number][] = [];
  const hits: { entity: Entity; matchedName: string; index: number }[] = [];

  for (const { entity, term } of candidates) {
    let pos = 0;
    while (pos < text.length) {
      const idx = text.indexOf(term, pos);
      if (idx === -1) break;
      const end = idx + term.length;
      const overlaps = occupied.some(([os, oe]) => !(end <= os || idx >= oe));
      if (!overlaps) {
        occupied.push([idx, end]);
        hits.push({ entity, matchedName: term, index: idx });
      }
      pos = idx + 1;
    }
  }
  hits.sort((a, b) => a.index - b.index);
  return hits;
}

function getSentenceContext(text: string, index: number): string {
  const left = Math.max(0, text.lastIndexOf('。', index), text.lastIndexOf('\n', index));
  const rightDot = text.indexOf('。', index);
  const rightNl = text.indexOf('\n', index);
  let right = text.length;
  if (rightDot !== -1) right = Math.min(right, rightDot + 1);
  if (rightNl !== -1) right = Math.min(right, rightNl);
  return text.slice(left === 0 ? 0 : left + 1, right);
}

/** Build a BlastRadiusSummary for any set of involved entity/relation/event IDs. */
export function computeBlastRadius(
  involvedEntityIds: string[],
  model: WorldModel,
  events: Event[],
  story?: AnyAxralStory | null,
  extraRelationIds: string[] = [],
  extraEventIds: string[] = []
): BlastRadiusSummary {
  const entIdSet = new Set(involvedEntityIds.filter(Boolean));
  const entityNames: string[] = [];
  const matchTerms = new Set<string>();

  for (const eid of entIdSet) {
    const ent = model.entities[eid];
    if (ent) {
      entityNames.push(ent.name);
      matchTerms.add(ent.name);
      for (const al of ent.aliases || []) matchTerms.add(al);
    } else {
      entityNames.push(eid);
      matchTerms.add(eid);
    }
  }

  const relIdSet = new Set(extraRelationIds.filter(Boolean));
  const relationLabels: string[] = [];
  for (const rel of Object.values(model.relations)) {
    if (relIdSet.has(rel.id) || entIdSet.has(rel.source) || entIdSet.has(rel.target)) {
      relIdSet.add(rel.id);
      const sName = model.entities[rel.source]?.name || rel.source;
      const tName = model.entities[rel.target]?.name || rel.target;
      relationLabels.push(`${sName} → ${tName} (${rel.type})`);
    }
  }

  const evtIdSet = new Set(extraEventIds.filter(Boolean));
  const eventLabels: string[] = [];
  for (const ev of events) {
    const touchesEntity =
      ev.participants.some(p => entIdSet.has(p)) ||
      ev.effects.some(eff =>
        (eff.target_id && (entIdSet.has(eff.target_id) || relIdSet.has(eff.target_id))) ||
        entIdSet.has(eff.payload?.source) ||
        entIdSet.has(eff.payload?.target)
      );
    if (evtIdSet.has(ev.id) || touchesEntity) {
      evtIdSet.add(ev.id);
      eventLabels.push(`t=${ev.timestamp} [${ev.type}]`);
    }
  }

  const storyTargets: BlastRadiusSummary['storyTargets'] = [];
  const seenScenes = new Set<string>();
  if (story) {
    story.chapters.forEach((ch, ci) => {
      ch.scenes.forEach((sc) => {
        const pov = (sc as any).pov_character_id;
        let matchedReason = '';
        let matchedBlockId: string | undefined;

        if (pov && matchTerms.has(pov)) {
          matchedReason = `視点キャラクター (${pov})`;
        } else {
          for (const blk of sc.blocks) {
            if (blk.character_id && matchTerms.has(blk.character_id.trim())) {
              matchedReason = `セリフ話者 (${blk.character_id})`;
              matchedBlockId = blk.id;
              break;
            }
            if (blk.entity_refs && blk.entity_refs.some(r => matchTerms.has(r))) {
              matchedReason = '明示エンティティ参照';
              matchedBlockId = blk.id;
              break;
            }
            for (const term of matchTerms) {
              if (term.length >= 2 && blk.text.includes(term)) {
                matchedReason = `本文言及「${term}」`;
                matchedBlockId = blk.id;
                break;
              }
            }
            if (matchedReason) break;
          }
        }

        if (matchedReason && !seenScenes.has(sc.id)) {
          seenScenes.add(sc.id);
          storyTargets.push({
            chapterIndex: ci,
            chapterTitle: ch.title,
            sceneId: sc.id,
            sceneTitle: sc.title,
            blockId: matchedBlockId,
            reason: matchedReason,
          });
        }
      });
    });
  }

  return {
    entityIds: Array.from(entIdSet),
    entityNames,
    relationIds: Array.from(relIdSet),
    relationLabels,
    eventIds: Array.from(evtIdSet),
    eventLabels,
    storyTargets,
    totalImpactedCount: relIdSet.size + evtIdSet.size + storyTargets.length,
  };
}

function parseOptionalInt(val: string | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = parseInt(String(val), 10);
  return isNaN(n) ? null : n;
}

function intervalsOverlap(
  aFrom: number | null,
  aTo: number | null,
  bFrom: number | null,
  bTo: number | null
): boolean {
  const startA = aFrom ?? Number.NEGATIVE_INFINITY;
  const endA = aTo ?? Number.POSITIVE_INFINITY;
  const startB = bFrom ?? Number.NEGATIVE_INFINITY;
  const endB = bTo ?? Number.POSITIVE_INFINITY;
  return startA <= endB && startB <= endA;
}

/** Main entry point: run all 4 deterministic contradiction rule engines. */
export function compileContradictions(input: CompilerInput): CompilerReport {
  const t0 = performance.now();
  const { parseResult, engine, events, indexResult, story, foreshadowingItems } = input;
  const model = parseResult.model;
  const diagnostics: ContradictionDiagnostic[] = [];
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}_${++seq}`;

  // Collect all secrets from Codex directives + secret-marked relations + Event secrets
  const secretsMap = new Map<string, SecretDeclaration>();
  for (const sec of parseResult.secrets || []) {
    secretsMap.set(sec.id, sec);
  }
  for (const rel of Object.values(model.relations)) {
    if (rel.perspective && rel.perspective.startsWith('secret')) {
      const sName = model.entities[rel.source]?.name || rel.source;
      const tName = model.entities[rel.target]?.name || rel.target;
      const key = rel.perspective.includes(':')
        ? rel.perspective.slice(rel.perspective.indexOf(':') + 1).trim()
        : `${sName}->${tName}:${rel.type}`;
      if (!secretsMap.has(key)) {
        secretsMap.set(key, {
          id: key,
          title: `${sName}と${tName}の秘密（${rel.type}）`,
          keywords: [rel.type, sName, tName],
          line: rel.source_refs?.[0]?.line || 0,
          sourceName: sName,
          targetName: tName,
          relType: rel.type,
        });
      }
    }
  }
  const allSecrets = Array.from(secretsMap.values());

  // ============================================================================
  // DOMAIN 1: LOGIC & TEMPORAL INTEGRITY
  // ============================================================================

  // 1a. Parse issues (duplicate type declarations, unknown layer, alias collisions)
  for (const pi of parseResult.issues) {
    diagnostics.push({
      id: nextId('parse'),
      code: 'PARSE',
      domain: 'logic_temporal',
      severity: 'warning',
      title: '構文・定義の競合',
      message: pi.message,
      line: pi.line,
      sourceKind: 'codex',
      involvedEntityIds: [],
      involvedEntityNames: [],
      blastRadius: computeBlastRadius([], model, events, story),
      quickFixes: [],
    });
  }

  // 1b. Canvas <-> Text patch conflicts
  for (const pc of parseResult.patch_conflicts) {
    diagnostics.push({
      id: nextId('patch'),
      code: 'PATCH_CONFLICT',
      domain: 'logic_temporal',
      severity: 'warning',
      title: 'Canvas PATCH 競合',
      message: `「${pc.ref_key}」の ${pc.field} で競合: 本文="${pc.text_value}" / Patch="${pc.patch_value}" (想定元値="${pc.expected_was}")`,
      line: pc.line,
      sourceKind: 'codex',
      involvedEntityIds: [],
      involvedEntityNames: [],
      blastRadius: computeBlastRadius([], model, events, story),
      quickFixes: [],
    });
  }

  // 1c. Indexer Ambiguities (info)
  if (indexResult) {
    for (const amb of indexResult.ambiguities) {
      diagnostics.push({
        id: nextId('amb'),
        code: 'AMBIGUITY',
        domain: 'logic_temporal',
        severity: 'info',
        title: '曖昧な自然文参照',
        message: amb.message,
        line: amb.line,
        sourceKind: 'codex',
        involvedEntityIds: [],
        involvedEntityNames: [],
        blastRadius: computeBlastRadius([], model, events, story),
        quickFixes: [],
      });
    }
  }

  // 1d. Relation valid_to < valid_from
  const relations = Object.values(model.relations);
  for (const rel of relations) {
    const vf = parseOptionalInt(rel.valid_from);
    const vt = parseOptionalInt(rel.valid_to);
    if (vf !== null && vt !== null && vt < vf) {
      const sName = model.entities[rel.source]?.name || rel.source;
      const tName = model.entities[rel.target]?.name || rel.target;
      diagnostics.push({
        id: nextId('reldate'),
        code: 'RELATION_DATE_CONTRADICTION',
        domain: 'logic_temporal',
        severity: 'error',
        title: '関係有効期間の逆転',
        message: `「${sName} → ${tName} (${rel.type})」は終了時点 (${vt}) が開始時点 (${vf}) より前になっています。`,
        line: rel.source_refs?.[0]?.line ?? null,
        sourceKind: 'codex',
        involvedEntityIds: [rel.source, rel.target],
        involvedEntityNames: [sName, tName],
        blastRadius: computeBlastRadius([rel.source, rel.target], model, events, story, [rel.id]),
        quickFixes: [],
      });
    }

    // Self-loop on non-reflexive relation
    if (rel.source === rel.target && NON_REFLEXIVE_RELATIONS.has(rel.type)) {
      const sName = model.entities[rel.source]?.name || rel.source;
      diagnostics.push({
        id: nextId('selfloop'),
        code: 'RELATION_SELF_LOOP',
        domain: 'logic_temporal',
        severity: 'error',
        title: '非反射的関係の自己ループ',
        message: `「${sName}」が自分自身に対して「${rel.type}」関係を持っています。`,
        line: rel.source_refs?.[0]?.line ?? null,
        sourceKind: 'codex',
        involvedEntityIds: [rel.source],
        involvedEntityNames: [sName],
        blastRadius: computeBlastRadius([rel.source], model, events, story, [rel.id]),
        quickFixes: [],
      });
    }
  }

  // 1e. Relation Polarity Contradiction (same pair with mutually incompatible active relations)
  for (let i = 0; i < relations.length; i++) {
    const rA = relations[i];
    if (rA.status === 'ended') continue;
    for (let j = i + 1; j < relations.length; j++) {
      const rB = relations[j];
      if (rB.status === 'ended') continue;
      if (rA.perspective !== rB.perspective) continue;

      const sameDirected = rA.source === rB.source && rA.target === rB.target;
      const reversed = rA.source === rB.target && rA.target === rB.source;
      if (!sameDirected && !reversed) continue;

      const overlap = intervalsOverlap(
        parseOptionalInt(rA.valid_from),
        parseOptionalInt(rA.valid_to),
        parseOptionalInt(rB.valid_from),
        parseOptionalInt(rB.valid_to)
      );
      if (!overlap) continue;

      const tA = rA.type;
      const tB = rB.type;
      const isPolarityClash =
        (LETHAL_RELATIONS.has(tA) && (COOPERATIVE_RELATIONS.has(tB) || tB === '所属')) ||
        (LETHAL_RELATIONS.has(tB) && (COOPERATIVE_RELATIONS.has(tA) || tA === '所属')) ||
        (HOSTILE_RELATIONS.has(tA) && COOPERATIVE_RELATIONS.has(tB)) ||
        (HOSTILE_RELATIONS.has(tB) && COOPERATIVE_RELATIONS.has(tA));

      const sName = model.entities[rA.source]?.name || rA.source;
      const tName = model.entities[rA.target]?.name || rA.target;

      if (isPolarityClash) {
        diagnostics.push({
          id: nextId('relpol'),
          code: 'RELATION_POLARITY_CONTRADICTION',
          domain: 'logic_temporal',
          severity: 'error',
          title: '関係性の論理矛盾（敵対と協調の両立）',
          message: `「${sName}」と「${tName}」の間に相反する関係「${tA}」と「${tB}」が同時期に有効化されています。期間分割または relation_end が必要です。`,
          line: rB.source_refs?.[0]?.line ?? rA.source_refs?.[0]?.line ?? null,
          sourceKind: 'codex',
          involvedEntityIds: [rA.source, rA.target],
          involvedEntityNames: [sName, tName],
          blastRadius: computeBlastRadius([rA.source, rA.target], model, events, story, [rA.id, rB.id]),
          quickFixes: rA.ref_key
            ? [
                {
                  id: nextId('qf_relend'),
                  kind: 'add_relation_end_event',
                  label: `関係「${tA}」を t=0 で終了するEventを追加`,
                  description: `「${sName}→${tName} (${tA})」を終了させ、関係変化を時系列で整理します。`,
                  previewBefore: `「${tA}」と「${tB}」が同時に有効`,
                  previewAfter: `t=0 で relation_end (${rA.ref_key}) を追加`,
                  params: { refKey: rA.ref_key, relationId: rA.id, timestamp: 0 },
                },
              ]
            : [],
        });
      }

      // Asymmetric hierarchy cycle check (A -> B : 親子 and B -> A : 親子)
      if (reversed && tA === tB && HIERARCHICAL_ACYCLIC_RELATIONS.has(tA)) {
        diagnostics.push({
          id: nextId('relcyc'),
          code: 'HIERARCHY_CYCLE_CONTRADICTION',
          domain: 'logic_temporal',
          severity: 'error',
          title: `非対称関係の循環矛盾（${tA}）`,
          message: `「${sName} → ${tName}」と「${tName} → ${sName}」の両方に有向関係「${tA}」が定義されており循環しています。`,
          line: rB.source_refs?.[0]?.line ?? null,
          sourceKind: 'codex',
          involvedEntityIds: [rA.source, rA.target],
          involvedEntityNames: [sName, tName],
          blastRadius: computeBlastRadius([rA.source, rA.target], model, events, story, [rA.id, rB.id]),
          quickFixes: [],
        });
      }
    }
  }

  // 1f. Simultaneous multiple exclusive faction memberships
  const orgMembershipsByEntity = new Map<string, Relation[]>();
  for (const rel of relations) {
    if (rel.type === '所属' && rel.status !== 'ended') {
      const list = orgMembershipsByEntity.get(rel.source) || [];
      list.push(rel);
      orgMembershipsByEntity.set(rel.source, list);
    }
  }
  for (const [entId, memRels] of orgMembershipsByEntity.entries()) {
    const ent = model.entities[entId];
    if (!ent || ent.attributes?.multi_membership === 'true') continue;
    if (memRels.length < 2) continue;

    for (let i = 0; i < memRels.length; i++) {
      for (let j = i + 1; j < memRels.length; j++) {
        if (memRels[i].target === memRels[j].target) continue;
        const overlap = intervalsOverlap(
          parseOptionalInt(memRels[i].valid_from),
          parseOptionalInt(memRels[i].valid_to),
          parseOptionalInt(memRels[j].valid_from),
          parseOptionalInt(memRels[j].valid_to)
        );
        if (overlap) {
          const orgA = model.entities[memRels[i].target]?.name || memRels[i].target;
          const orgB = model.entities[memRels[j].target]?.name || memRels[j].target;
          diagnostics.push({
            id: nextId('memb'),
            code: 'MEMBERSHIP_CONTRADICTION',
            domain: 'logic_temporal',
            severity: 'warning',
            title: '多重所属（排他組織の重複）',
            message: `「${ent.name}」が同時期に複数の組織「${orgA}」と「${orgB}」に所属しています（二重所属を許可する場合は @attr ${ent.name}.multi_membership = true を指定）。`,
            line: memRels[j].source_refs?.[0]?.line ?? null,
            sourceKind: 'codex',
            involvedEntityIds: [entId, memRels[i].target, memRels[j].target],
            involvedEntityNames: [ent.name, orgA, orgB],
            blastRadius: computeBlastRadius(
              [entId, memRels[i].target, memRels[j].target],
              model,
              events,
              story,
              [memRels[i].id, memRels[j].id]
            ),
            quickFixes: [
              {
                id: nextId('qf_multi'),
                kind: 'update_entity_attr',
                label: '二重所属（兼任）を許可する',
                description: `@attr ${ent.name}.multi_membership = true をCodexに追記します。`,
                previewBefore: '排他所属チェックが有効',
                previewAfter: `@attr ${ent.name}.multi_membership = true`,
                params: { entityName: ent.name, key: 'multi_membership', value: 'true' },
              },
              ...(memRels[i].ref_key
                ? [
                    {
                      id: nextId('qf_memb_end'),
                      kind: 'add_relation_end_event' as const,
                      label: `旧所属「${orgA}」を t=0 で脱退終了`,
                      description: `「${ent.name}→${orgA}」の所属関係を終了させるEventを追加します。`,
                      previewBefore: `「${orgA}」と「${orgB}」に同時所属`,
                      previewAfter: `t=0 で ${orgA} 所属を終了`,
                      params: { refKey: memRels[i].ref_key, relationId: memRels[i].id, timestamp: 0 },
                    },
                  ]
                : []),
            ],
          });
        }
      }
    }
  }

  // 1g. Temporal contradictions across sorted Events (dead entity participation/target + missing refs + membership order)
  const sortedEvents = engine.eventsSorted();
  const deathPeriods: Record<string, [number, number | null][]> = {};
  for (const ev of sortedEvents) {
    for (const eff of ev.effects) {
      if (eff.kind !== 'entity_existence' || !eff.target_id) continue;
      const eid = eff.target_id;
      const val = String(eff.payload?.existence || '').toLowerCase();
      if (!deathPeriods[eid]) deathPeriods[eid] = [];
      if (DEAD_EXISTENCE_VALUES.has(val)) {
        deathPeriods[eid].push([ev.timestamp, null]);
      } else {
        for (let k = deathPeriods[eid].length - 1; k >= 0; k--) {
          if (deathPeriods[eid][k][1] === null && deathPeriods[eid][k][0] < ev.timestamp) {
            deathPeriods[eid][k][1] = ev.timestamp;
            break;
          }
        }
      }
    }
  }

  // Also seed initial dead state from Codex entity.existence at -Infinity
  for (const ent of Object.values(model.entities)) {
    if (DEAD_EXISTENCE_VALUES.has((ent.existence || '').toLowerCase())) {
      if (!deathPeriods[ent.id]) deathPeriods[ent.id] = [];
      deathPeriods[ent.id].unshift([Number.NEGATIVE_INFINITY, null]);
    }
  }

  for (const ev of sortedEvents) {
    // Check participants & effect targets against death periods
    const referencedEntityIds = new Set<string>(ev.participants);
    for (const eff of ev.effects) {
      if (eff.kind !== 'entity_existence' && eff.kind !== 'relation_status' && eff.kind !== 'relation_end') {
        if (eff.target_id && model.entities[eff.target_id]) {
          referencedEntityIds.add(eff.target_id);
        }
        if (eff.payload?.source) referencedEntityIds.add(eff.payload.source);
        if (eff.payload?.target) referencedEntityIds.add(eff.payload.target);
      }
    }

    for (const eid of referencedEntityIds) {
      const periods = deathPeriods[eid] || [];
      for (const [deathTs, endTs] of periods) {
        if (!(deathTs < ev.timestamp && (endTs === null || ev.timestamp < endTs))) continue;
        const isSelfExistenceChange = ev.effects.some(
          eff => eff.kind === 'entity_existence' && eff.target_id === eid
        );
        if (isSelfExistenceChange) continue;

        const ent = model.entities[eid];
        const name = ent ? ent.name : eid;
        const deathLabel = deathTs === Number.NEGATIVE_INFINITY ? '初期状態' : `t=${deathTs}`;
        const safeShiftTs = deathTs === Number.NEGATIVE_INFINITY ? -1 : deathTs - 1;

        diagnostics.push({
          id: nextId('temp'),
          code: 'TEMPORAL_CONTRADICTION',
          domain: 'logic_temporal',
          severity: 'error',
          title: '死亡・消滅後のイベント関与',
          message: `「${name}」は ${deathLabel} で死亡/消滅状態ですが、t=${ev.timestamp} の Event「${ev.type}」に関与しています。`,
          timestamp: ev.timestamp,
          sourceKind: 'event',
          eventId: ev.id,
          involvedEntityIds: [eid],
          involvedEntityNames: [name],
          blastRadius: computeBlastRadius([eid], model, events, story, [], [ev.id]),
          quickFixes:
            deathTs !== Number.NEGATIVE_INFINITY
              ? [
                  {
                    id: nextId('qf_shift_ev'),
                    kind: 'shift_event_timestamp',
                    label: `Eventを死亡前 (t=${safeShiftTs}) に移動`,
                    description: `Event「${ev.type}」の時刻を t=${ev.timestamp} → t=${safeShiftTs} へ変更します。`,
                    previewBefore: `Event [${ev.type}] at t=${ev.timestamp}`,
                    previewAfter: `Event [${ev.type}] at t=${safeShiftTs}`,
                    params: { eventId: ev.id, newTimestamp: safeShiftTs },
                  },
                ]
              : [],
        });
      }
    }

    // Missing entity reference in relation_add
    for (const eff of ev.effects) {
      if (eff.kind === 'relation_add') {
        const state = engine.stateAt(ev.timestamp);
        for (const k of ['source', 'target'] as const) {
          const refId = eff.payload?.[k];
          if (refId && !state.entities[refId]) {
            diagnostics.push({
              id: nextId('missref'),
              code: 'MISSING_REFERENCE',
              domain: 'logic_temporal',
              severity: 'warning',
              title: '存在しないエンティティ参照',
              message: `t=${ev.timestamp} の relation_add Effect が未登録の Entity (${refId}) を参照しています。`,
              timestamp: ev.timestamp,
              sourceKind: 'event',
              eventId: ev.id,
              involvedEntityIds: [refId],
              involvedEntityNames: [refId],
              blastRadius: computeBlastRadius([refId], model, events, story, [], [ev.id]),
              quickFixes: [],
            });
          }
        }
      }
    }
  }

  // 1h. Foreshadowing order contradictions (if provided)
  if (story && foreshadowingItems && foreshadowingItems.length > 0) {
    const fshFindings = validateForeshadowing(foreshadowingItems, story);
    for (const ff of fshFindings) {
      diagnostics.push({
        id: nextId('fsh'),
        code: `FORESHADOWING_${ff.type.toUpperCase()}`,
        domain: 'logic_temporal',
        severity: ff.severity,
        title: ff.type === 'order_error' ? '伏線回収の時系列逆転' : '伏線管理の警告',
        message: ff.message,
        sourceKind: 'foreshadowing',
        involvedEntityIds: [],
        involvedEntityNames: [],
        blastRadius: computeBlastRadius([], model, events, story),
        quickFixes: [],
      });
    }
  }

  // ============================================================================
  // DOMAIN 2 & 3 & 4: STORY SCENES (SPATIAL, PROSE/ATTRIBUTE, EPISTEMIC/POV)
  // ============================================================================
  if (story) {
    // Track when each character first learns each secret from Events or earlier Scenes
    const scenePresenceByTimestamp = new Map<
      number,
      {
        entityId: string;
        entityName: string;
        location: string;
        layer: string | null;
        chapterIndex: number;
        sceneIndex: number;
        scene: StoryScene;
        blockId?: string;
      }[]
    >();

    // Helper: check if character knows secret at timestamp t
    const characterKnowsSecretAt = (entityId: string, secretId: string, t: number): { knows: boolean; learnedAt?: number } => {
      const stateAtT = engine.stateAt(t);
      const learnedList = stateAtT.knowledgeByEntity[entityId] || [];
      if (learnedList.includes(secretId)) {
        return { knows: true };
      }
      // Also check if an Event ever teaches this secret at a later time (for helpful diagnostics)
      let futureLearnedAt: number | undefined;
      for (const ev of sortedEvents) {
        for (const eff of ev.effects) {
          if (eff.kind === 'knowledge_gain' && eff.target_id === entityId && eff.payload?.secret_id === secretId) {
            if (futureLearnedAt === undefined || ev.timestamp < futureLearnedAt) {
              futureLearnedAt = ev.timestamp;
            }
          }
        }
      }
      return { knows: false, learnedAt: futureLearnedAt };
    };

    story.chapters.forEach((chapter, ci) => {
      chapter.scenes.forEach((scene, si) => {
        const sceneTs = resolveSceneTimestamp(scene);
        const sceneLayer =
          typeof (scene as any).layer === 'string' && (scene as any).layer.trim().length > 0
            ? (scene as any).layer.trim()
            : null;
        const sceneLocation = resolveSceneLocation(scene);
        const povName =
          typeof (scene as any).pov_character_id === 'string' &&
          (scene as any).pov_character_id !== '三人称客観'
            ? (scene as any).pov_character_id.trim()
            : null;

        let stateAtScene: WorldState;
        try {
          stateAtScene = engine.stateAt(sceneTs);
        } catch {
          stateAtScene = new WorldState(sceneTs, model.entities, model.relations);
        }

        const sceneSpeakersOrPresent = new Set<string>();

        // Scan each block in the scene
        scene.blocks.forEach((block, bi) => {
          // ------------------------------------------------------------------
          // Check A: Dialogue Speaker existence, layer, demise, and spatial presence
          // ------------------------------------------------------------------
          if (block.type === 'dialogue') {
            const speakerName = (block.character_id || '').trim();
            if (!speakerName) {
              diagnostics.push({
                id: nextId('nospeaker'),
                code: 'MISSING_SPEAKER',
                domain: 'prose_attribute',
                severity: 'info',
                title: 'セリフ話者が未指定',
                message: `シーン「${scene.title}」のセリフブロックに話者名がありません。`,
                timestamp: sceneTs,
                sourceKind: 'story',
                chapterIndex: ci,
                sceneIndex: si,
                sceneId: scene.id,
                blockIndex: bi,
                blockId: block.id,
                involvedEntityIds: [],
                involvedEntityNames: [],
                blastRadius: computeBlastRadius([], model, events, story),
                quickFixes: [],
              });
            } else {
              const entity = findEntityMatch(speakerName, stateAtScene.entities);
              if (!entity) {
                const baseEnt = findEntityMatch(speakerName, model.entities);
                if (baseEnt) {
                  diagnostics.push({
                    id: nextId('sc_demise'),
                    code: 'TIMELINE_DEMISE',
                    domain: 'logic_temporal',
                    severity: 'error',
                    title: 'タイムライン存在矛盾（話者不在）',
                    message: `「${speakerName}」は t=${sceneTs} 時点で世界に存在しないか退場済みです。`,
                    timestamp: sceneTs,
                    sourceKind: 'story',
                    chapterIndex: ci,
                    sceneIndex: si,
                    sceneId: scene.id,
                    blockIndex: bi,
                    blockId: block.id,
                    involvedEntityIds: [baseEnt.id],
                    involvedEntityNames: [baseEnt.name],
                    blastRadius: computeBlastRadius([baseEnt.id], model, events, story),
                    quickFixes: [
                      {
                        id: nextId('qf_ts0'),
                        kind: 'shift_scene_timestamp',
                        label: 'シーン時点を t=0 に調整',
                        description: `シーン「${scene.title}」の時点を t=0 に変更します。`,
                        previewBefore: `シーン時点 t=${sceneTs}`,
                        previewAfter: `シーン時点 t=0`,
                        params: { sceneId: scene.id, timestamp: 0 },
                      },
                    ],
                  });
                } else {
                  diagnostics.push({
                    id: nextId('unreg'),
                    code: 'UNREGISTERED_ENTITY',
                    domain: 'prose_attribute',
                    severity: 'warning',
                    title: '未登録キャラクターの発言',
                    message: `「${speakerName}」は WorldCode に登録されていません。`,
                    timestamp: sceneTs,
                    sourceKind: 'story',
                    chapterIndex: ci,
                    sceneIndex: si,
                    sceneId: scene.id,
                    blockIndex: bi,
                    blockId: block.id,
                    involvedEntityIds: [],
                    involvedEntityNames: [speakerName],
                    blastRadius: computeBlastRadius([], model, events, story),
                    quickFixes: [
                      {
                        id: nextId('qf_addent'),
                        kind: 'add_entity_codex',
                        label: `WorldCodeに「${speakerName}」を登録`,
                        description: `[${speakerName}:Character:${sceneLayer || 'Su-ken'}] を追加します。`,
                        previewBefore: '未登録キャラクター',
                        previewAfter: `[${speakerName}:Character:${sceneLayer || 'Su-ken'}]`,
                        params: { name: speakerName, type: 'Character', layer: sceneLayer || 'Su-ken' },
                      },
                    ],
                  });
                }
              } else {
                sceneSpeakersOrPresent.add(entity.id);

                // Dead / Sealed status check at sceneTs
                const existence = (entity.existence || '').toLowerCase();
                if (DEAD_EXISTENCE_VALUES.has(existence)) {
                  const firstDeath = (deathPeriods[entity.id] || []).find(([ts]) => ts <= sceneTs);
                  const safeBeforeTs =
                    firstDeath && firstDeath[0] !== Number.NEGATIVE_INFINITY ? firstDeath[0] - 1 : -1;
                  diagnostics.push({
                    id: nextId('dead_speak'),
                    code: 'DEAD_SPEAKER',
                    domain: 'logic_temporal',
                    severity: 'error',
                    title: '死亡・封印キャラクターの発言',
                    message: `「${speakerName}」は t=${sceneTs} 時点でステータス「${entity.existence}」のため発言できません。`,
                    timestamp: sceneTs,
                    sourceKind: 'story',
                    chapterIndex: ci,
                    sceneIndex: si,
                    sceneId: scene.id,
                    blockIndex: bi,
                    blockId: block.id,
                    involvedEntityIds: [entity.id],
                    involvedEntityNames: [entity.name],
                    blastRadius: computeBlastRadius([entity.id], model, events, story),
                    quickFixes: [
                      {
                        id: nextId('qf_before_death'),
                        kind: 'shift_scene_timestamp',
                        label: `死亡前の時点 (t=${safeBeforeTs}) へ移動`,
                        description: `シーンのタイムスタンプを t=${safeBeforeTs} に変更します。`,
                        previewBefore: `シーン時点 t=${sceneTs}`,
                        previewAfter: `シーン時点 t=${safeBeforeTs}`,
                        params: { sceneId: scene.id, timestamp: safeBeforeTs },
                      },
                    ],
                  });
                }

                // Domain 2: Cross-Layer check
                const charLayer = entity.layer || 'Su-ken';
                const canCross =
                  String(entity.attributes?.can_cross_layer || '').toLowerCase() === 'true' ||
                  Object.values(stateAtScene.relations).some(
                    r =>
                      (r.source === entity.id || r.target === entity.id) &&
                      (r.type.includes('界渡') || r.type.includes('転移'))
                  );
                if (sceneLayer && sceneLayer !== charLayer && !canCross) {
                  diagnostics.push({
                    id: nextId('layer_cross'),
                    code: 'CROSS_LAYER_VIOLATION',
                    domain: 'spatial_layer',
                    severity: 'warning',
                    title: 'レイヤー越境矛盾（未許可の界渡り）',
                    message: `「${entity.name}」の所属は【${charLayer}】ですが、シーン舞台は【${sceneLayer}】であり界渡り能力・関係が未定義です。`,
                    timestamp: sceneTs,
                    sourceKind: 'story',
                    chapterIndex: ci,
                    sceneIndex: si,
                    sceneId: scene.id,
                    blockIndex: bi,
                    blockId: block.id,
                    involvedEntityIds: [entity.id],
                    involvedEntityNames: [entity.name],
                    blastRadius: computeBlastRadius([entity.id], model, events, story),
                    quickFixes: [
                      {
                        id: nextId('qf_grant_cross'),
                        kind: 'grant_cross_layer',
                        label: `「${entity.name}」に界渡り許可を付与`,
                        description: `@attr ${entity.name}.can_cross_layer = true を追記します。`,
                        previewBefore: `越境不可 (${charLayer} ≠ ${sceneLayer})`,
                        previewAfter: `@attr ${entity.name}.can_cross_layer = true`,
                        params: { entityName: entity.name },
                      },
                      {
                        id: nextId('qf_sync_layer'),
                        kind: 'update_entity_layer',
                        label: `所属レイヤーを【${sceneLayer}】に変更`,
                        description: `WorldCodeの所属レイヤーを ${sceneLayer} に揃えます。`,
                        previewBefore: `[${entity.name}:${entity.type}:${charLayer}]`,
                        previewAfter: `[${entity.name}:${entity.type}:${sceneLayer}]`,
                        params: { entityName: entity.name, newLayer: sceneLayer },
                      },
                    ],
                  });
                }

                // Domain 2: Entity location vs. Scene location check at t
                const trackedLoc = stateAtScene.locationsByEntity[entity.id];
                if (sceneLocation && trackedLoc && trackedLoc !== sceneLocation) {
                  diagnostics.push({
                    id: nextId('loc_drift'),
                    code: 'SPATIAL_LOCATION_MISMATCH',
                    domain: 'spatial_layer',
                    severity: 'error',
                    title: '現在地とシーン舞台の空間矛盾',
                    message: `「${entity.name}」は t=${sceneTs} 時点で「${trackedLoc}」にいる設定ですが、舞台「${sceneLocation}」のシーンで発言しています。`,
                    timestamp: sceneTs,
                    sourceKind: 'story',
                    chapterIndex: ci,
                    sceneIndex: si,
                    sceneId: scene.id,
                    blockIndex: bi,
                    blockId: block.id,
                    involvedEntityIds: [entity.id],
                    involvedEntityNames: [entity.name],
                    blastRadius: computeBlastRadius([entity.id], model, events, story),
                    quickFixes: [
                      {
                        id: nextId('qf_move_loc'),
                        kind: 'add_location_event',
                        label: `t=${sceneTs} に「${sceneLocation}」への移動Eventを追加`,
                        description: `「${entity.name}」が「${sceneLocation}」へ移動する location_move Event を追加します。`,
                        previewBefore: `現在地: ${trackedLoc}`,
                        previewAfter: `t=${sceneTs}: ${entity.name} → ${sceneLocation}`,
                        params: { entityId: entity.id, entityName: entity.name, location: sceneLocation, timestamp: sceneTs },
                      },
                      {
                        id: nextId('qf_sync_scloc'),
                        kind: 'sync_scene_location',
                        label: `シーン舞台を「${trackedLoc}」に合わせる`,
                        description: `シーン「${scene.title}」の舞台場所を「${trackedLoc}」へ更新します。`,
                        previewBefore: `舞台: ${sceneLocation}`,
                        previewAfter: `舞台: ${trackedLoc}`,
                        params: { sceneId: scene.id, location: trackedLoc },
                      },
                    ],
                  });
                }
              }
            }
          }

          // ------------------------------------------------------------------
          // Check B: Full-Text Prose & Attribute Scanner (Domain 3)
          // ------------------------------------------------------------------
          const text = block.text || '';
          const mentions = scanTextEntityMentions(text, stateAtScene.entities);

          for (const mention of mentions) {
            const ent = mention.entity;
            const sentence = getSentenceContext(text, mention.index);
            const isRetrospective = RETROSPECTIVE_GUARDS.some(g => sentence.includes(g));
            const hasActiveVerb = ACTIVE_PRESENCE_VERBS.some(v => sentence.includes(v));

            // B1. Dead entity active in prose/narration/direction
            if (
              block.type !== 'note' &&
              DEAD_EXISTENCE_VALUES.has((ent.existence || '').toLowerCase()) &&
              !isRetrospective &&
              hasActiveVerb &&
              !(block.type === 'dialogue' && block.character_id?.trim() === ent.name)
            ) {
              diagnostics.push({
                id: nextId('prose_dead'),
                code: 'PROSE_DEAD_ENTITY_ACTIVE',
                domain: 'prose_attribute',
                severity: 'error',
                title: '死亡済みキャラの本文内での生存行動',
                message: `「${ent.name}」は t=${sceneTs} 時点で「${ent.existence}」ですが、本文内で現在進行形で行動しています: 「${sentence.slice(0, 48)}」`,
                timestamp: sceneTs,
                sourceKind: 'story',
                chapterIndex: ci,
                sceneIndex: si,
                sceneId: scene.id,
                blockIndex: bi,
                blockId: block.id,
                involvedEntityIds: [ent.id],
                involvedEntityNames: [ent.name],
                blastRadius: computeBlastRadius([ent.id], model, events, story),
                quickFixes: [
                  {
                    id: nextId('qf_shift_dead_sc'),
                    kind: 'shift_scene_timestamp',
                    label: 'シーンを死亡前の時点 (t=-1) へ変更',
                    description: `このシーンのタイムスタンプを t=-1 に移動します。`,
                    previewBefore: `シーン時点 t=${sceneTs}`,
                    previewAfter: `シーン時点 t=-1`,
                    params: { sceneId: scene.id, timestamp: -1 },
                  },
                ],
              });
            }

            // B2. Unrecorded fate event: prose declares death ("Xは死んだ/死亡した") while entity is still alive
            const escapedTerm = mention.matchedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const deathAssertionRe = new RegExp(`${escapedTerm}[はが](?:死んだ|死亡した|殺された|命を落とした|消滅した)`);
            if (
              block.type !== 'note' &&
              !DEAD_EXISTENCE_VALUES.has((ent.existence || '').toLowerCase()) &&
              deathAssertionRe.test(sentence)
            ) {
              diagnostics.push({
                id: nextId('unrec_death'),
                code: 'UNRECORDED_FATE_EVENT',
                domain: 'prose_attribute',
                severity: 'warning',
                title: '本文中の死亡描写がTimelineに未記録',
                message: `本文中で「${ent.name}」の死亡/消滅が描写されていますが、t<=${sceneTs} に死亡Eventが登録されていません。`,
                timestamp: sceneTs,
                sourceKind: 'story',
                chapterIndex: ci,
                sceneIndex: si,
                sceneId: scene.id,
                blockIndex: bi,
                blockId: block.id,
                involvedEntityIds: [ent.id],
                involvedEntityNames: [ent.name],
                blastRadius: computeBlastRadius([ent.id], model, events, story),
                quickFixes: [
                  {
                    id: nextId('qf_add_death'),
                    kind: 'add_death_event',
                    label: `t=${sceneTs} に「${ent.name}」死亡Eventを追加`,
                    description: `Timelineに entity_existence="dead" のEventを自動追加し世界状態を同期します。`,
                    previewBefore: `${ent.name}.existence = ${ent.existence}`,
                    previewAfter: `t=${sceneTs}: ${ent.name}.existence = dead`,
                    params: { entityId: ent.id, entityName: ent.name, timestamp: sceneTs },
                  },
                ],
              });
            }

            // B3. Numeric Age Mismatch (`Aliceは30歳` vs `@attr Alice.age = 17`)
            if (ent.attributes?.age !== undefined) {
              const declaredAge = String(ent.attributes.age).replace(/歳|才/g, '').trim();
              const ageMatch = new RegExp(`${escapedTerm}[^。\\n]{0,12}?(\\d{1,4})[歳才]`).exec(sentence);
              if (ageMatch && declaredAge && ageMatch[1] !== declaredAge) {
                diagnostics.push({
                  id: nextId('attr_age'),
                  code: 'PROSE_ATTRIBUTE_MISMATCH',
                  domain: 'prose_attribute',
                  severity: 'warning',
                  title: '設定属性の矛盾（年齢）',
                  message: `「${ent.name}」の設定年齢は ${declaredAge}歳 ですが、本文では ${ageMatch[1]}歳 と記述されています。`,
                  timestamp: sceneTs,
                  sourceKind: 'story',
                  chapterIndex: ci,
                  sceneIndex: si,
                  sceneId: scene.id,
                  blockIndex: bi,
                  blockId: block.id,
                  involvedEntityIds: [ent.id],
                  involvedEntityNames: [ent.name],
                  blastRadius: computeBlastRadius([ent.id], model, events, story),
                  quickFixes: [
                    {
                      id: nextId('qf_upd_age'),
                      kind: 'update_entity_attr',
                      label: `設定年齢を ${ageMatch[1]} に更新`,
                      description: `WorldCode側の @attr ${ent.name}.age を ${ageMatch[1]} に変更します。`,
                      previewBefore: `@attr ${ent.name}.age = ${declaredAge}`,
                      previewAfter: `@attr ${ent.name}.age = ${ageMatch[1]}`,
                      params: { entityName: ent.name, key: 'age', value: ageMatch[1] },
                    },
                  ],
                });
              }
            }

            // B4. Affiliation Mismatch (`元<Org>` vs active `所属` in Org)
            const activeMemberships = stateAtScene.membershipsByEntity[ent.id] || [];
            for (const orgName of activeMemberships) {
              const escapedOrg = orgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const exOrgRe = new RegExp(`(?:元|かつての|離脱した|抜けた|追放された)${escapedOrg}|${escapedOrg}(?:を離脱|を抜け|を裏切)`);
              if (exOrgRe.test(sentence) && sentence.includes(mention.matchedName)) {
                diagnostics.push({
                  id: nextId('attr_org'),
                  code: 'PROSE_ATTRIBUTE_MISMATCH',
                  domain: 'prose_attribute',
                  severity: 'warning',
                  title: '所属設定の矛盾（離脱描写と有効所属）',
                  message: `本文では「${ent.name}」が「${orgName}」を離脱済みのように描かれていますが、t=${sceneTs} 時点で所属関係が有効のままです。`,
                  timestamp: sceneTs,
                  sourceKind: 'story',
                  chapterIndex: ci,
                  sceneIndex: si,
                  sceneId: scene.id,
                  blockIndex: bi,
                  blockId: block.id,
                  involvedEntityIds: [ent.id],
                  involvedEntityNames: [ent.name],
                  blastRadius: computeBlastRadius([ent.id], model, events, story),
                  quickFixes: [],
                });
              }
            }
          }

          // Check explicit entity_refs
          if (block.entity_refs && block.entity_refs.length > 0) {
            for (const ref of block.entity_refs) {
              if (!findEntityMatch(ref, stateAtScene.entities)) {
                diagnostics.push({
                  id: nextId('ref_miss'),
                  code: 'UNREGISTERED_ENTITY',
                  domain: 'prose_attribute',
                  severity: 'info',
                  title: '未定義エンティティ参照',
                  message: `参照タグ「${ref}」は t=${sceneTs} の WorldCode に存在しません。`,
                  timestamp: sceneTs,
                  sourceKind: 'story',
                  chapterIndex: ci,
                  sceneIndex: si,
                  sceneId: scene.id,
                  blockIndex: bi,
                  blockId: block.id,
                  involvedEntityIds: [],
                  involvedEntityNames: [ref],
                  blastRadius: computeBlastRadius([], model, events, story),
                  quickFixes: [
                    {
                      id: nextId('qf_add_ref'),
                      kind: 'add_entity_codex',
                      label: `設定に「${ref}」を追加`,
                      description: `[${ref}:Character:${sceneLayer || 'Su-ken'}] をWorldCodeに追加します。`,
                      previewBefore: '未登録タグ',
                      previewAfter: `[${ref}:Character:${sceneLayer || 'Su-ken'}]`,
                      params: { name: ref, type: 'Character', layer: sceneLayer || 'Su-ken' },
                    },
                  ],
                });
              }
            }
          }

          // ------------------------------------------------------------------
          // Check C: Epistemic / Reality vs. Knowledge Secret Leak (Domain 4)
          // ------------------------------------------------------------------
          if (allSecrets.length > 0 && block.type !== 'note') {
            // Determine epistemic subject for this block
            let subjectName: string | null = null;
            if (block.type === 'dialogue' && block.character_id?.trim()) {
              subjectName = block.character_id.trim();
            } else if ((block.type === 'prose' || block.type === 'narration') && povName) {
              subjectName = povName;
            }

            if (subjectName) {
              const subjectEnt = findEntityMatch(subjectName, stateAtScene.entities);
              if (subjectEnt) {
                for (const secret of allSecrets) {
                  // Does the text expose this secret?
                  let leaked = false;
                  if (secret.sourceName && secret.targetName && secret.relType) {
                    // Relation secret: requires relType keyword AND at least one of the two entity names (or spoken by one of them)
                    const mentionsRel = text.includes(secret.relType);
                    const mentionsRelated =
                      text.includes(secret.sourceName) ||
                      text.includes(secret.targetName) ||
                      subjectEnt.name === secret.sourceName ||
                      subjectEnt.name === secret.targetName;
                    leaked = mentionsRel && mentionsRelated;
                  } else {
                    leaked = secret.keywords.some(kw => kw.length >= 2 && text.includes(kw));
                  }

                  if (leaked) {
                    const { knows, learnedAt } = characterKnowsSecretAt(subjectEnt.id, secret.id, sceneTs);
                    if (!knows) {
                      const learnTs = sceneTs > 0 ? sceneTs - 1 : sceneTs;
                      const quickFixes: QuickFixAction[] = [
                        {
                          id: nextId('qf_know'),
                          kind: 'add_knowledge_event',
                          label: `t=${learnTs} に「${subjectEnt.name}」の秘密習得Eventを追加`,
                          description: `「${subjectEnt.name}」が秘密「${secret.title}」を知る knowledge_gain Event を挿入します。`,
                          previewBefore: `${subjectEnt.name} は「${secret.title}」を未習得`,
                          previewAfter: `t=${learnTs}: ${subjectEnt.name} が「${secret.title}」を習得`,
                          params: {
                            entityId: subjectEnt.id,
                            entityName: subjectEnt.name,
                            secretId: secret.id,
                            secretTitle: secret.title,
                            timestamp: learnTs,
                          },
                        },
                      ];
                      if (learnedAt !== undefined && learnedAt > sceneTs) {
                        quickFixes.push({
                          id: nextId('qf_shift_leak'),
                          kind: 'shift_scene_timestamp',
                          label: `習得後の時点 (t=${learnedAt}) にシーン移動`,
                          description: `このシーンの時点を習得後の t=${learnedAt} へ移動します。`,
                          previewBefore: `シーン時点 t=${sceneTs}`,
                          previewAfter: `シーン時点 t=${learnedAt}`,
                          params: { sceneId: scene.id, timestamp: learnedAt },
                        });
                      }

                      const learnedMsg =
                        learnedAt !== undefined
                          ? `（${subjectEnt.name} がこの秘密を知るのは t=${learnedAt} 以降です）`
                          : '（現在この秘密の習得履歴がありません）';

                      diagnostics.push({
                        id: nextId('leak'),
                        code: 'KNOWLEDGE_LEAK',
                        domain: 'epistemic_pov',
                        severity: 'error',
                        title: '知識漏洩（POV / 話者の認識矛盾）',
                        message: `${block.type === 'dialogue' ? '話者' : '視点キャラ'}「${subjectEnt.name}」が t=${sceneTs} 時点でまだ知らないはずの秘密「${secret.title}」に言及しています${learnedMsg}。`,
                        timestamp: sceneTs,
                        line: secret.line || null,
                        sourceKind: 'story',
                        chapterIndex: ci,
                        sceneIndex: si,
                        sceneId: scene.id,
                        blockIndex: bi,
                        blockId: block.id,
                        involvedEntityIds: [subjectEnt.id],
                        involvedEntityNames: [subjectEnt.name],
                        blastRadius: computeBlastRadius([subjectEnt.id], model, events, story),
                        quickFixes,
                      });
                    }
                  }
                }
              }
            }
          }
        });

        // Record scene spatial presence for Domain 2 bi-location detection
        if (sceneLocation) {
          for (const eid of sceneSpeakersOrPresent) {
            const ent = stateAtScene.entities[eid];
            if (!ent) continue;
            const list = scenePresenceByTimestamp.get(sceneTs) || [];
            list.push({
              entityId: eid,
              entityName: ent.name,
              location: sceneLocation,
              layer: sceneLayer,
              chapterIndex: ci,
              sceneIndex: si,
              scene,
            });
            scenePresenceByTimestamp.set(sceneTs, list);
          }
        }
      });
    });

    // Domain 2: Bi-Location check across distinct scenes sharing timestamp t
    for (const [ts, presences] of scenePresenceByTimestamp.entries()) {
      const byEntity = new Map<string, typeof presences>();
      for (const p of presences) {
        const list = byEntity.get(p.entityId) || [];
        list.push(p);
        byEntity.set(p.entityId, list);
      }

      for (const [eid, items] of byEntity.entries()) {
        const distinctLocs = Array.from(new Set(items.map(i => i.location)));
        if (distinctLocs.length > 1) {
          const first = items[0];
          const second = items.find(i => i.location !== first.location)!;
          diagnostics.push({
            id: nextId('biloc'),
            code: 'SPATIAL_BILOCATION',
            domain: 'spatial_layer',
            severity: 'error',
            title: '同時刻の複数場所出現（分身矛盾）',
            message: `「${first.entityName}」が同一時刻 t=${ts} に異なる場所「${first.location}」（${first.scene.title}）と「${second.location}」（${second.scene.title}）に同時出現しています。`,
            timestamp: ts,
            sourceKind: 'story',
            chapterIndex: second.chapterIndex,
            sceneIndex: second.sceneIndex,
            sceneId: second.scene.id,
            involvedEntityIds: [eid],
            involvedEntityNames: [first.entityName],
            blastRadius: computeBlastRadius([eid], model, events, story),
            quickFixes: [
              {
                id: nextId('qf_shift_biloc'),
                kind: 'shift_scene_timestamp',
                label: `「${second.scene.title}」を t=${ts + 1} にずらす`,
                description: `2つ目のシーンのタイムスタンプを t=${ts + 1} に変更して同時出現を解消します。`,
                previewBefore: `${second.scene.title}: t=${ts}`,
                previewAfter: `${second.scene.title}: t=${ts + 1}`,
                params: { sceneId: second.scene.id, timestamp: ts + 1 },
              },
              {
                id: nextId('qf_sync_biloc'),
                kind: 'sync_scene_location',
                label: `舞台を「${first.location}」に統一`,
                description: `「${second.scene.title}」の舞台場所を「${first.location}」に揃えます。`,
                previewBefore: `舞台: ${second.location}`,
                previewAfter: `舞台: ${first.location}`,
                params: { sceneId: second.scene.id, location: first.location },
              },
            ],
          });
        }
      }
    }
  }

  const countsByDomain: Record<ContradictionDomain, number> = {
    logic_temporal: 0,
    spatial_layer: 0,
    prose_attribute: 0,
    epistemic_pov: 0,
  };
  const countsBySeverity: Record<DiagnosticSeverity, number> = {
    error: 0,
    warning: 0,
    info: 0,
  };

  for (const d of diagnostics) {
    countsByDomain[d.domain]++;
    countsBySeverity[d.severity]++;
  }

  // Sort errors first, then warnings, then info
  const sevRank: Record<DiagnosticSeverity, number> = { error: 0, warning: 1, info: 2 };
  diagnostics.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  const durationMs = Math.round((performance.now() - t0) * 100) / 100;

  return {
    diagnostics,
    countsByDomain,
    countsBySeverity,
    secrets: allSecrets,
    durationMs,
  };
}
