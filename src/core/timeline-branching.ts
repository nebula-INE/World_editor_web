/**
 * Timeline Branching & Multi-Route Tree Engine
 * Enables branching timelines, loop scenarios, and IF-routes for games, TRPG, and multi-ending stories.
 */
import type { Event as WorldEvent } from './events';
import type { WorldState, WorldStateEngine } from './world_state';

export interface TimelineBranch {
  id: string;
  name: string;
  forkTimestamp: number;
  parentBranchId?: string | null;
  color: string;
  description?: string;
  isMain: boolean;
}

export interface BranchDiffReport {
  branchA: TimelineBranch;
  branchB: TimelineBranch;
  timestamp: number;
  differences: {
    entityId: string;
    entityName: string;
    stateInA: { existence: string; layer: string };
    stateInB: { existence: string; layer: string };
    hasConflict: boolean;
  }[];
}

export const DEFAULT_TIMELINE_BRANCHES: TimelineBranch[] = [
  {
    id: 'branch_main',
    name: '正史ルート (Canon Route)',
    forkTimestamp: 0,
    parentBranchId: null,
    color: '#06b6d4', // cyan-500
    description: '基本となるメイン世界線。物語の主軸進行。',
    isMain: true
  },
  {
    id: 'branch_if_ruin',
    name: 'IF分岐: 破滅ルート (Ruin)',
    forkTimestamp: 2,
    parentBranchId: 'branch_main',
    color: '#f43f5e', // rose-500
    description: 't=2の決断で教団との対立が激化し、境界崩壊が起きた世界線。',
    isMain: false
  },
  {
    id: 'branch_loop_2',
    name: '周回ルート: ループ2周目 (Loop 2)',
    forkTimestamp: 1,
    parentBranchId: 'branch_main',
    color: '#a855f7', // purple-500
    description: '記憶を引き継ぎ、t=1の過去へ時間遡行した第2周回世界線。',
    isMain: false
  }
];

/**
 * Filter events applicable to a specific timeline branch.
 * Inherits parent branch events up to forkTimestamp, plus branch-specific events.
 */
export function filterEventsForBranch(
  events: WorldEvent[],
  branchId: string,
  branches: TimelineBranch[]
): WorldEvent[] {
  const branchMap = new Map<string, TimelineBranch>(branches.map(b => [b.id, b]));
  const targetBranch = branchMap.get(branchId);
  if (!targetBranch) return events;

  // Build ancestral chain of branches
  const ancestorBranches: { branch: TimelineBranch; untilTimestamp: number }[] = [];
  let current: TimelineBranch | undefined = targetBranch;
  let childForkTime = Infinity;

  while (current) {
    ancestorBranches.unshift({
      branch: current,
      untilTimestamp: childForkTime
    });
    childForkTime = current.forkTimestamp;
    current = current.parentBranchId ? branchMap.get(current.parentBranchId) : undefined;
  }

  // Filter events matching branch chain
  return events.filter(ev => {
    const eventBranchId = (ev.metadata?.branch_id as string) || 'branch_main';

    for (const { branch, untilTimestamp } of ancestorBranches) {
      if (branch.id === eventBranchId) {
        return ev.timestamp <= untilTimestamp;
      }
    }

    // Default global events (unassigned) apply if before fork
    if (!ev.metadata?.branch_id) {
      return ev.timestamp <= targetBranch.forkTimestamp || targetBranch.isMain;
    }

    return false;
  });
}

/**
 * Compare states between two branches at a specific timestamp $t$
 */
export function compareBranchStates(
  engine: WorldStateEngine,
  events: WorldEvent[],
  branchA: TimelineBranch,
  branchB: TimelineBranch,
  timestamp: number,
  branches: TimelineBranch[]
): BranchDiffReport {
  // Compute state in A
  const eventsA = filterEventsForBranch(events, branchA.id, branches);
  const engA = new (engine.constructor as any)(engine.initialModel);
  for (const ev of eventsA) engA.addEvent(ev);
  const stateA: WorldState = engA.stateAt(timestamp);

  // Compute state in B
  const eventsB = filterEventsForBranch(events, branchB.id, branches);
  const engB = new (engine.constructor as any)(engine.initialModel);
  for (const ev of eventsB) engB.addEvent(ev);
  const stateB: WorldState = engB.stateAt(timestamp);

  const allEntityIds = new Set([
    ...Object.keys(stateA.entities || {}),
    ...Object.keys(stateB.entities || {})
  ]);

  const differences: BranchDiffReport['differences'] = [];

  for (const id of allEntityIds) {
    const entA = stateA.entities[id];
    const entB = stateB.entities[id];
    const name = entA?.name || entB?.name || id;

    const existA = entA?.existence || '未存在';
    const layerA = entA?.layer || '未所属';
    const existB = entB?.existence || '未存在';
    const layerB = entB?.layer || '未所属';

    if (existA !== existB || layerA !== layerB) {
      differences.push({
        entityId: id,
        entityName: name,
        stateInA: { existence: existA, layer: layerA },
        stateInB: { existence: existB, layer: layerB },
        hasConflict: existA !== existB
      });
    }
  }

  return {
    branchA,
    branchB,
    timestamp,
    differences
  };
}
