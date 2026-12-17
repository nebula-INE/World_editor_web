/**
 * Axral WorldCode - Blast-Radius Impact & What-If Simulator
 * Deterministically traces upstream/downstream dependencies across Entities, Relations,
 * Timeline Events, and Story Chapters/Scenes/Blocks, and simulates hypothetical edits.
 */

import {
  compileContradictions,
  computeBlastRadius,
  type BlastRadiusSummary,
  type ContradictionDiagnostic,
} from './contradiction-compiler';
import { newEvent, type Event } from './events';
import type { ForeshadowingItem } from './foreshadowing';
import type { ParseResult } from './parser';
import type { AnyAxralStory } from './story-v2';
import { WorldStateEngine } from './world_state';

export type WhatIfScenario =
  | { kind: 'kill_entity'; entityId: string; timestamp: number }
  | { kind: 'change_layer'; entityId: string; newLayer: string }
  | { kind: 'move_location'; entityId: string; location: string; timestamp: number }
  | { kind: 'shift_event'; eventId: string; newTimestamp: number }
  | { kind: 'make_relation_secret'; relationId: string; secretTitle: string };

export interface WhatIfSimulationResult {
  scenarioLabel: string;
  baselineCount: number;
  simulatedCount: number;
  deltaCount: number;
  newDiagnostics: ContradictionDiagnostic[];
  resolvedDiagnostics: ContradictionDiagnostic[];
  blastRadius: BlastRadiusSummary;
}

export function buildEntityKnowledgeSeed(parseResult: ParseResult): Record<string, string[]> {
  const seed: Record<string, string[]> = {};
  for (const k of parseResult.initial_knowledge || []) {
    const ent = parseResult.model.resolve(k.entityName);
    const key = ent ? ent.id : k.entityName;
    if (!seed[key]) seed[key] = [];
    if (!seed[key].includes(k.secretId)) seed[key].push(k.secretId);
  }
  return seed;
}

export function simulateWhatIfChange(
  scenario: WhatIfScenario,
  parseResult: ParseResult,
  events: Event[],
  story: AnyAxralStory | null | undefined,
  foreshadowingItems?: ForeshadowingItem[]
): WhatIfSimulationResult {
  const knowledgeSeed = buildEntityKnowledgeSeed(parseResult);

  // 1. Baseline run
  const baseEngine = new WorldStateEngine(parseResult.model, knowledgeSeed);
  for (const ev of events) baseEngine.addEvent(ev);
  const baseReport = compileContradictions({
    parseResult,
    engine: baseEngine,
    events,
    story,
    foreshadowingItems,
  });

  // 2. Cloned mutated state for simulation
  const simModel = parseResult.model.clone();
  const simSecrets = [...(parseResult.secrets || [])];
  let simEvents = events.map(e => ({
    ...e,
    participants: [...e.participants],
    effects: e.effects.map(ef => ({ ...ef, payload: { ...ef.payload } })),
    metadata: { ...e.metadata },
  }));

  let scenarioLabel = '';
  let rootEntityIds: string[] = [];
  let extraRelIds: string[] = [];
  let extraEventIds: string[] = [];

  if (scenario.kind === 'kill_entity') {
    const ent = simModel.entities[scenario.entityId];
    const name = ent?.name || scenario.entityId;
    scenarioLabel = `もし「${name}」が t=${scenario.timestamp} で死亡/退場したら`;
    rootEntityIds = [scenario.entityId];
    const simEv = newEvent(
      scenario.timestamp,
      'WhatIf死亡',
      [scenario.entityId],
      [{ kind: 'entity_existence', target_id: scenario.entityId, payload: { existence: 'dead' } }]
    );
    simEvents.push(simEv);
    extraEventIds = [simEv.id];
  } else if (scenario.kind === 'change_layer') {
    const ent = simModel.entities[scenario.entityId];
    const name = ent?.name || scenario.entityId;
    scenarioLabel = `もし「${name}」の所属レイヤーを【${scenario.newLayer}】に変更したら`;
    rootEntityIds = [scenario.entityId];
    if (ent) {
      ent.layer = scenario.newLayer;
    }
  } else if (scenario.kind === 'move_location') {
    const ent = simModel.entities[scenario.entityId];
    const name = ent?.name || scenario.entityId;
    scenarioLabel = `もし「${name}」が t=${scenario.timestamp} で「${scenario.location}」へ移動したら`;
    rootEntityIds = [scenario.entityId];
    const simEv = newEvent(
      scenario.timestamp,
      'WhatIf移動',
      [scenario.entityId],
      [{ kind: 'location_move', target_id: scenario.entityId, payload: { location: scenario.location } }]
    );
    simEvents.push(simEv);
    extraEventIds = [simEv.id];
  } else if (scenario.kind === 'shift_event') {
    const targetEv = simEvents.find(e => e.id === scenario.eventId);
    scenarioLabel = `もし Event「${targetEv?.type || scenario.eventId}」を t=${scenario.newTimestamp} へ移動したら`;
    if (targetEv) {
      targetEv.timestamp = scenario.newTimestamp;
      rootEntityIds = [...targetEv.participants];
      extraEventIds = [targetEv.id];
    }
  } else if (scenario.kind === 'make_relation_secret') {
    const rel = simModel.relations[scenario.relationId];
    const sName = rel ? simModel.entities[rel.source]?.name || rel.source : '';
    const tName = rel ? simModel.entities[rel.target]?.name || rel.target : '';
    scenarioLabel = `もし関係「${sName} → ${tName} (${rel?.type || ''})」を秘密設定にしたら`;
    if (rel) {
      rel.perspective = `secret:${scenario.secretTitle || `${sName}->${tName}:${rel.type}`}`;
      rootEntityIds = [rel.source, rel.target];
      extraRelIds = [rel.id];
      simSecrets.push({
        id: scenario.secretTitle || `${sName}->${tName}:${rel.type}`,
        title: scenario.secretTitle || `${sName}と${tName}の秘密（${rel.type}）`,
        keywords: [rel.type, sName, tName],
        line: rel.source_refs?.[0]?.line || 0,
        sourceName: sName,
        targetName: tName,
        relType: rel.type,
      });
    }
  }

  const simParseResult: ParseResult = {
    ...parseResult,
    model: simModel,
    secrets: simSecrets,
  };
  const simEngine = new WorldStateEngine(simModel, knowledgeSeed);
  for (const ev of simEvents) simEngine.addEvent(ev);

  const simReport = compileContradictions({
    parseResult: simParseResult,
    engine: simEngine,
    events: simEvents,
    story,
    foreshadowingItems,
  });

  // Diff diagnostics by semantic signature (code + message + sceneId + eventId)
  const sig = (d: ContradictionDiagnostic) =>
    `${d.code}::${d.sceneId || ''}::${d.blockId || ''}::${d.eventId || ''}::${d.involvedEntityIds.join(',')}`;

  const baseSigs = new Set(baseReport.diagnostics.map(sig));
  const simSigs = new Set(simReport.diagnostics.map(sig));

  const newDiagnostics = simReport.diagnostics.filter(d => !baseSigs.has(sig(d)));
  const resolvedDiagnostics = baseReport.diagnostics.filter(d => !simSigs.has(sig(d)));

  const blastRadius = computeBlastRadius(
    rootEntityIds,
    simModel,
    simEvents,
    story,
    extraRelIds,
    extraEventIds
  );

  return {
    scenarioLabel,
    baselineCount: baseReport.diagnostics.length,
    simulatedCount: simReport.diagnostics.length,
    deltaCount: simReport.diagnostics.length - baseReport.diagnostics.length,
    newDiagnostics,
    resolvedDiagnostics,
    blastRadius,
  };
}
