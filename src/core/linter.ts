/**
 * Axral Codex - Worldbuilding Linter (Phase 4, §15)
 * Ported faithfully from Python desktop version.
 */

import { compileContradictions, type ContradictionDiagnostic } from './contradiction-compiler';
import { IndexResult } from './indexer';
import { WorldModel } from './models';
import { ParseResult } from './parser';
import { WorldStateEngine } from './world_state';

export const DEAD_VALUES = new Set(["dead", "deceased", "destroyed", "died"]);

export type Severity = "warning" | "info";

export interface LintIssue {
  code: "PARSE" | "PATCH_CONFLICT" | "AMBIGUITY" | "TEMPORAL_CONTRADICTION" | "RELATION_DATE_CONTRADICTION" | "MISSING_REFERENCE" | string;
  severity: Severity;
  message: string;
  line?: number | null;
  diagnostic?: ContradictionDiagnostic;
}

export function lint(
  parseResult: ParseResult,
  engine: WorldStateEngine,
  indexResult?: IndexResult | null
): LintIssue[] {
  const report = compileContradictions({
    parseResult,
    engine,
    events: engine.eventsSorted(),
    indexResult: indexResult ?? null,
    story: null,
  });

  return report.diagnostics.map(d => ({
    code: d.code,
    severity: d.severity === 'error' ? 'warning' : d.severity,
    message: d.message,
    line: d.line ?? null,
    diagnostic: d,
  }));
}
