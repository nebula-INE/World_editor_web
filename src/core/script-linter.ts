/**
 * Axral Codex - Script Inconsistency Linter
 * Real-time consistency verification between script scenes/dialogue and world state.
 * Integrates all 4 deterministic domains: Logic/Temporal, Spatial/Layer, Prose/Attribute, Epistemic/POV.
 */

import {
  compileContradictions,
  type BlastRadiusSummary,
  type ContradictionDomain,
  type QuickFixAction,
} from './contradiction-compiler';
import type { Event } from './events';
import type { Entity, WorldModel } from './models';
import type { ParseResult } from './parser';
import type { AnyAxralStory } from './story-v2';
import { WorldState, WorldStateEngine } from './world_state';

export interface ScriptLintIssue {
  id: string;
  chapterIndex: number;
  sceneIndex: number;
  blockIndex: number;
  blockId: string;
  sceneId?: string;
  domain?: ContradictionDomain;
  code?: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  message: string;
  characterName?: string;
  blastRadius?: BlastRadiusSummary;
  quickFixes?: QuickFixAction[];
  suggestedAction?: {
    type: 'add_entity' | 'sync_layer' | 'sync_timestamp';
    label: string;
    targetName?: string;
    targetLayer?: string;
    targetTimestamp?: number;
  };
}

/**
 * Finds matching entity in world by exact name or alias.
 */
export function findEntityByNameOrAlias(
  name: string,
  entities: Record<string, Entity>
): Entity | undefined {
  const trimmed = name.trim();
  if (!trimmed) return undefined;

  for (const ent of Object.values(entities)) {
    if (ent.id === trimmed || ent.name.toLowerCase() === trimmed.toLowerCase()) {
      return ent;
    }
    if (ent.aliases && ent.aliases.some(a => a.toLowerCase() === trimmed.toLowerCase())) {
      return ent;
    }
  }
  return undefined;
}

export interface LintScriptOptions {
  story: AnyAxralStory;
  worldModel: WorldModel | WorldState;
  engine?: WorldStateEngine | null;
  parseResult?: ParseResult | null;
  events?: Event[];
  allLayers?: string[];
}

/**
 * Lints a story against the world model, timeline engine, spatial state, and epistemic knowledge graph.
 */
export function lintScriptConsistency(options: LintScriptOptions): ScriptLintIssue[] {
  const { story, worldModel, engine, parseResult, events = [] } = options;

  // Build fallback ParseResult & Engine when called without full compiler inputs
  const effectiveModel = worldModel as WorldModel;
  const effectiveParseResult: ParseResult = parseResult || {
    model: effectiveModel,
    issues: [],
    natural_lines: [],
    patch_conflicts: [],
    secrets: [],
    initial_knowledge: [],
  };
  const effectiveEngine = engine || new WorldStateEngine(effectiveModel);
  const effectiveEvents = events.length > 0 ? events : effectiveEngine.eventsSorted();

  const report = compileContradictions({
    parseResult: effectiveParseResult,
    engine: effectiveEngine,
    events: effectiveEvents,
    story,
  });

  return report.diagnostics
    .filter(d => d.sourceKind === 'story')
    .map(d => {
      let suggestedAction: ScriptLintIssue['suggestedAction'] | undefined;
      const firstFix = d.quickFixes[0];
      if (firstFix) {
        if (firstFix.kind === 'add_entity_codex') {
          suggestedAction = {
            type: 'add_entity',
            label: firstFix.label,
            targetName: firstFix.params.name,
            targetLayer: firstFix.params.layer,
          };
        } else if (firstFix.kind === 'update_entity_layer') {
          suggestedAction = {
            type: 'sync_layer',
            label: firstFix.label,
            targetName: firstFix.params.entityName,
            targetLayer: firstFix.params.newLayer,
          };
        } else if (firstFix.kind === 'shift_scene_timestamp') {
          suggestedAction = {
            type: 'sync_timestamp',
            label: firstFix.label,
            targetTimestamp: firstFix.params.timestamp,
          };
        }
      }

      // Attach scene-level diagnostics (like SPATIAL_BILOCATION) to block 0 if blockId is absent
      const fallbackBlockId =
        d.blockId ||
        (d.chapterIndex !== undefined &&
          d.sceneIndex !== undefined &&
          story.chapters[d.chapterIndex]?.scenes[d.sceneIndex]?.blocks[0]?.id) ||
        'scene_level';

      return {
        id: d.id,
        chapterIndex: d.chapterIndex ?? 0,
        sceneIndex: d.sceneIndex ?? 0,
        blockIndex: d.blockIndex ?? 0,
        blockId: fallbackBlockId,
        sceneId: d.sceneId,
        domain: d.domain,
        code: d.code,
        severity: d.severity,
        title: d.title,
        message: d.message,
        characterName: d.involvedEntityNames[0],
        blastRadius: d.blastRadius,
        quickFixes: d.quickFixes,
        suggestedAction,
      };
    });
}
