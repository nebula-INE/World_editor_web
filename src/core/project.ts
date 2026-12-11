/** Shared .axral.json v1 project codec. Kept separate from React handlers for direct testing. */
import type { Effect, Event } from './events';
import { LAYER_HIERARCHY, SCHEMA_VERSION } from './models';
import { DEFAULT_TIMELINE_BRANCHES, type TimelineBranch } from './timeline-branching';

export const PROJECT_FORMAT = 'axral-world-project';
export const PROJECT_SCHEMA_VERSION = 1;

export interface GraphPosition {
  x: number;
  y: number;
}

export interface AxralProjectTimeline {
  mode: boolean;
  timestamp: number;
  visible_layers: string[];
  branches?: TimelineBranch[];
  active_branch_id?: string;
}

export interface AxralProjectV1 {
  format: typeof PROJECT_FORMAT;
  schema_version: typeof PROJECT_SCHEMA_VERSION;
  text: string;
  events: Event[];
  graph_positions: Record<string, GraphPosition>;
  timeline: AxralProjectTimeline;
  ignored_candidates: [number, string, string, string][];
  custom_layers?: string[];
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Match Desktop's finite-number validation, including safe-integer limits. */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) &&
    (!Number.isInteger(value) || Number.isSafeInteger(value));
}

function isIgnoredSignature(value: unknown): value is [number, string, string, string] {
  return Array.isArray(value) && value.length === 4 &&
    Number.isSafeInteger(value[0]) &&
    value.slice(1).every((part) => typeof part === 'string');
}

function normalizeBranch(value: unknown, index: number): TimelineBranch {
  if (!isRecord(value) ||
      typeof value.id !== 'string' || !value.id.trim() ||
      typeof value.name !== 'string' || !value.name.trim() ||
      !isFiniteNumber(value.forkTimestamp) ||
      typeof value.color !== 'string' || !value.color.trim() ||
      typeof value.isMain !== 'boolean') {
    throw new Error(`timeline.branches[${index}]のフィールドが不正です。`);
  }

  const parentBranchId = value.parentBranchId === undefined ? null : value.parentBranchId;
  if (parentBranchId !== null && typeof parentBranchId !== 'string') {
    throw new Error(`timeline.branches[${index}].parentBranchIdが不正です。`);
  }

  if (value.description !== undefined && typeof value.description !== 'string') {
    throw new Error(`timeline.branches[${index}].descriptionは文字列である必要があります。`);
  }

  const branch: TimelineBranch = {
    id: value.id.trim(),
    name: value.name.trim(),
    forkTimestamp: value.forkTimestamp,
    parentBranchId,
    color: value.color.trim(),
    isMain: value.isMain,
  };
  if (value.description !== undefined) {
    branch.description = value.description;
  }
  return branch;
}

function normalizeBranches(value: unknown): TimelineBranch[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('timeline.branchesは1件以上の配列である必要があります。');
  }
  const seen = new Set<string>();
  return value.map((item, index) => {
    const branch = normalizeBranch(item, index);
    if (seen.has(branch.id)) {
      throw new Error(`timeline.branches[${index}].id「${branch.id}」が重複しています。`);
    }
    seen.add(branch.id);
    return branch;
  });
}

function areBranchesEqual(a: TimelineBranch[], b: TimelineBranch[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.name !== y.name ||
      x.forkTimestamp !== y.forkTimestamp ||
      (x.parentBranchId ?? null) !== (y.parentBranchId ?? null) ||
      x.color !== y.color ||
      (x.description ?? '') !== (y.description ?? '') ||
      x.isMain !== y.isMain
    ) {
      return false;
    }
  }
  return true;
}

function normalizeCustomLayers(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((layer) => typeof layer === 'string')) {
    throw new Error('custom_layersは文字列配列である必要があります。');
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of value) {
    const trimmed = raw.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

/** Normalize Event/Effect optional fields the same way as Desktop Event.from_dict. */
function normalizeEvent(value: unknown, index: number): Event {
  if (!isRecord(value) ||
      typeof value.id !== 'string' ||
      !isFiniteNumber(value.timestamp) ||
      typeof value.type !== 'string') {
    throw new Error(`events[${index}]のid・timestamp・typeが不正です。`);
  }

  const participants = value.participants === undefined ? [] : value.participants;
  const effects = value.effects === undefined ? [] : value.effects;
  if (!Array.isArray(participants) || !participants.every((part) => typeof part === 'string')) {
    throw new Error(`events[${index}].participantsは文字列配列である必要があります。`);
  }
  if (!Array.isArray(effects)) {
    throw new Error(`events[${index}].effectsは配列である必要があります。`);
  }

  const normalizedEffects: Effect[] = effects.map((effect, effectIndex) => {
    if (!isRecord(effect) || typeof effect.kind !== 'string') {
      throw new Error(`events[${index}].effects[${effectIndex}].kindが不正です。`);
    }
    const targetId = effect.target_id === undefined ? null : effect.target_id;
    const payload = effect.payload === undefined ? {} : effect.payload;
    if (targetId !== null && typeof targetId !== 'string') {
      throw new Error(`events[${index}].effects[${effectIndex}].target_idが不正です。`);
    }
    if (!isRecord(payload)) {
      throw new Error(`events[${index}].effects[${effectIndex}].payloadはオブジェクトである必要があります。`);
    }
    return { kind: effect.kind, target_id: targetId, payload };
  });

  const isSnapshotPoint = value.is_snapshot_point === undefined ? false : value.is_snapshot_point;
  const schemaVersion = value.schema_version === undefined ? SCHEMA_VERSION : value.schema_version;
  const metadata = value.metadata === undefined ? {} : value.metadata;
  if (typeof isSnapshotPoint !== 'boolean' ||
      !isFiniteNumber(schemaVersion) || !Number.isInteger(schemaVersion) ||
      !isRecord(metadata)) {
    throw new Error(`events[${index}]の任意フィールドが不正です。`);
  }

  return {
    id: value.id,
    timestamp: value.timestamp,
    type: value.type,
    participants: [...participants],
    effects: normalizedEffects,
    is_snapshot_point: isSnapshotPoint,
    schema_version: schemaVersion,
    metadata,
  };
}

export function createProject(input: Omit<AxralProjectV1, 'format' | 'schema_version'>): AxralProjectV1 {
  const timeline: AxralProjectTimeline = {
    mode: input.timeline.mode,
    timestamp: input.timeline.timestamp,
    visible_layers: [...input.timeline.visible_layers],
  };

  let hasCustomBranches = false;
  if (input.timeline.branches !== undefined) {
    const normalizedBranches = normalizeBranches(input.timeline.branches);
    if (!areBranchesEqual(normalizedBranches, DEFAULT_TIMELINE_BRANCHES)) {
      timeline.branches = normalizedBranches;
      hasCustomBranches = true;
    }
  }

  if (input.timeline.active_branch_id !== undefined) {
    const activeId = input.timeline.active_branch_id.trim();
    if (activeId && (hasCustomBranches || activeId !== 'branch_main')) {
      timeline.active_branch_id = activeId;
    }
  }

  const project: AxralProjectV1 = {
    format: PROJECT_FORMAT,
    schema_version: PROJECT_SCHEMA_VERSION,
    text: input.text,
    events: input.events,
    graph_positions: input.graph_positions,
    timeline,
    ignored_candidates: input.ignored_candidates.map((signature) => [...signature] as [number, string, string, string]),
  };

  if (input.custom_layers !== undefined) {
    const normalizedCustomLayers = normalizeCustomLayers(input.custom_layers);
    if (normalizedCustomLayers.length > 0) {
      project.custom_layers = normalizedCustomLayers;
    }
  }

  return project;
}

export function parseProject(value: unknown): AxralProjectV1 {
  if (!isRecord(value) || value.format !== PROJECT_FORMAT || value.schema_version !== PROJECT_SCHEMA_VERSION) {
    throw new Error('Axral World Project形式またはschema_versionが不正です。');
  }
  if (typeof value.text !== 'string' || !Array.isArray(value.events)) {
    throw new Error('textまたはeventsフィールドが不正です。');
  }
  const events = value.events.map((event, index) => normalizeEvent(event, index));

  const rawPositions = value.graph_positions === undefined ? {} : value.graph_positions;
  if (!isRecord(rawPositions)) throw new Error('graph_positionsはオブジェクトである必要があります。');
  const positions: Record<string, GraphPosition> = {};
  for (const [entityId, rawPoint] of Object.entries(rawPositions)) {
    if (!isRecord(rawPoint) ||
        !isFiniteNumber(rawPoint.x) ||
        !isFiniteNumber(rawPoint.y)) {
      throw new Error(`graph_positions.${entityId}の座標が不正です。`);
    }
    positions[entityId] = { x: rawPoint.x, y: rawPoint.y };
  }

  const rawTimeline = value.timeline === undefined ? {} : value.timeline;
  if (!isRecord(rawTimeline)) throw new Error('timelineはオブジェクトである必要があります。');
  const timeline: AxralProjectTimeline = {
    mode: typeof rawTimeline.mode === 'boolean' ? rawTimeline.mode : false,
    timestamp: isFiniteNumber(rawTimeline.timestamp)
      ? Math.trunc(rawTimeline.timestamp) : 0,
    visible_layers: Array.isArray(rawTimeline.visible_layers)
      ? rawTimeline.visible_layers.filter((layer: unknown): layer is string => typeof layer === 'string')
      : [...LAYER_HIERARCHY],
  };

  if (rawTimeline.branches !== undefined) {
    timeline.branches = normalizeBranches(rawTimeline.branches);
  }

  if (rawTimeline.active_branch_id !== undefined) {
    if (typeof rawTimeline.active_branch_id !== 'string' || !rawTimeline.active_branch_id.trim()) {
      throw new Error('timeline.active_branch_idが不正です。');
    }
    const candidateId = rawTimeline.active_branch_id.trim();
    if (timeline.branches) {
      const matched = timeline.branches.find((branch) => branch.id === candidateId);
      timeline.active_branch_id = matched
        ? matched.id
        : (timeline.branches.find((branch) => branch.isMain)?.id ?? timeline.branches[0].id);
    } else {
      timeline.active_branch_id = candidateId;
    }
  }

  const rawIgnored = value.ignored_candidates === undefined ? [] : value.ignored_candidates;
  if (!Array.isArray(rawIgnored)) throw new Error('ignored_candidatesは配列である必要があります。');

  const parsed: AxralProjectV1 = {
    format: PROJECT_FORMAT,
    schema_version: PROJECT_SCHEMA_VERSION,
    text: value.text,
    events,
    graph_positions: positions,
    timeline,
    ignored_candidates: rawIgnored.filter(isIgnoredSignature).map((signature) => [...signature] as [number, string, string, string]),
  };

  if (value.custom_layers !== undefined) {
    parsed.custom_layers = normalizeCustomLayers(value.custom_layers);
  }

  return parsed;
}
