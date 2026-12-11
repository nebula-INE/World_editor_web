/**
 * True Incremental Parser for Axral WorldCode
 * Combines a content-keyed line token cache (skipping regex/qualifier parsing on unchanged lines)
 * with periodic prefix WorldModel checkpoints (skipping model construction before the edit site).
 */
import {
  applyLineTokensToState,
  applyPatches,
  CachedLineTokens,
  createInitialParserState,
  KnowledgeAssignment,
  NaturalLine,
  parseRawLineTokens,
  ParseIssue,
  ParseResult,
  ParserExecutionState,
  SecretDeclaration,
} from './parser';

export interface IncrementalParseStats {
  durationMs: number;
  totalLines: number;
  reusedLines: number;
  isIncremental: boolean;
  checkpointReusedLines?: number;
  tokenCacheHits?: number;
  rebuiltLines?: number;
}

interface TokenCacheEntry {
  tokens: CachedLineTokens;
  epoch: number;
}

interface ParserCheckpoint {
  processedLines: number;
  state: ParserExecutionState;
}

const MAX_TOKEN_CACHE_ENTRIES = 25000;
const MIN_CHECKPOINT_INTERVAL = 16;
const TARGET_MAX_CHECKPOINTS = 40;

function clonePendingPatches(
  pending: Record<string, Record<string, [string, string | null]>>
): Record<string, Record<string, [string, string | null]>> {
  const copy: Record<string, Record<string, [string, string | null]>> = {};
  for (const [refKey, fields] of Object.entries(pending)) {
    const fieldCopy: Record<string, [string, string | null]> = {};
    for (const [field, pair] of Object.entries(fields)) {
      fieldCopy[field] = [pair[0], pair[1]];
    }
    copy[refKey] = fieldCopy;
  }
  return copy;
}

function cloneParserState(state: ParserExecutionState): ParserExecutionState {
  return {
    model: state.model.clone(),
    issues: state.issues.map((issue: ParseIssue) => ({ ...issue })),
    natural_lines: state.natural_lines.map((nl: NaturalLine) => ({ ...nl })),
    secrets: state.secrets.map((sec: SecretDeclaration) => ({
      ...sec,
      keywords: [...sec.keywords],
    })),
    initial_knowledge: state.initial_knowledge.map((ik: KnowledgeAssignment) => ({ ...ik })),
    pending_patches: clonePendingPatches(state.pending_patches),
    pending_patch_lines: { ...state.pending_patch_lines },
    in_patch_block: state.in_patch_block,
    current_patch_ref: state.current_patch_ref,
  };
}

export class IncrementalParser {
  private lastText: string = '';
  private lastLines: string[] = [];
  private lastResult: ParseResult | null = null;
  private tokenCache: Map<string, TokenCacheEntry> = new Map();
  private checkpoints: ParserCheckpoint[] = [];
  private parseEpoch: number = 0;
  private lastStats: IncrementalParseStats = {
    durationMs: 0,
    totalLines: 0,
    reusedLines: 0,
    isIncremental: false,
    checkpointReusedLines: 0,
    tokenCacheHits: 0,
    rebuiltLines: 0,
  };

  reset(): void {
    this.lastText = '';
    this.lastLines = [];
    this.lastResult = null;
    this.tokenCache.clear();
    this.checkpoints = [];
    this.parseEpoch = 0;
    this.lastStats = {
      durationMs: 0,
      totalLines: 0,
      reusedLines: 0,
      isIncremental: false,
      checkpointReusedLines: 0,
      tokenCacheHits: 0,
      rebuiltLines: 0,
    };
  }

  private getOrParseLineTokens(
    rawLine: string,
    currentEpoch: number
  ): { tokens: CachedLineTokens; hitFromPreviousParse: boolean } {
    const cached = this.tokenCache.get(rawLine);
    if (cached) {
      // Refresh insertion order for simple LRU behavior
      this.tokenCache.delete(rawLine);
      this.tokenCache.set(rawLine, cached);
      return {
        tokens: cached.tokens,
        hitFromPreviousParse: cached.epoch < currentEpoch,
      };
    }

    const tokens = parseRawLineTokens(rawLine);
    if (this.tokenCache.size >= MAX_TOKEN_CACHE_ENTRIES) {
      const oldestKey = this.tokenCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.tokenCache.delete(oldestKey);
      }
    }
    this.tokenCache.set(rawLine, { tokens, epoch: currentEpoch });
    return { tokens, hitFromPreviousParse: false };
  }

  /**
   * Parse text using prefix WorldModel checkpoints and line-level token caching.
   * Produces output identical to parseCodexSyntax(text) while skipping unaffected work.
   */
  parse(text: string): { result: ParseResult; stats: IncrementalParseStats } {
    const startTime = performance.now();

    // Identical text: return previous result instantly without re-parsing or cloning.
    if (this.lastResult && text === this.lastText) {
      const durationMs = Math.round((performance.now() - startTime) * 100) / 100;
      const stats: IncrementalParseStats = {
        durationMs,
        totalLines: this.lastLines.length,
        reusedLines: this.lastLines.length,
        isIncremental: true,
        checkpointReusedLines: this.lastLines.length,
        tokenCacheHits: 0,
        rebuiltLines: 0,
      };
      this.lastStats = stats;
      return {
        result: this.lastResult,
        stats,
      };
    }

    this.parseEpoch += 1;
    const currentEpoch = this.parseEpoch;
    const currentLines = text.split('\n');

    // Find the longest unchanged leading prefix against the previous parse
    let commonPrefixLines = 0;
    const maxPrefix = Math.min(this.lastLines.length, currentLines.length);
    while (
      commonPrefixLines < maxPrefix &&
      currentLines[commonPrefixLines] === this.lastLines[commonPrefixLines]
    ) {
      commonPrefixLines++;
    }

    // Retain checkpoints that lie strictly within the unchanged leading prefix
    const validCheckpoints: ParserCheckpoint[] = [];
    let bestCheckpoint: ParserCheckpoint | null = null;
    for (const cp of this.checkpoints) {
      if (cp.processedLines <= commonPrefixLines) {
        validCheckpoints.push(cp);
        bestCheckpoint = cp;
      } else {
        break;
      }
    }

    const state = bestCheckpoint
      ? cloneParserState(bestCheckpoint.state)
      : createInitialParserState();
    const startIdx = bestCheckpoint ? bestCheckpoint.processedLines : 0;

    const checkpointInterval = Math.max(
      MIN_CHECKPOINT_INTERVAL,
      Math.ceil(currentLines.length / TARGET_MAX_CHECKPOINTS)
    );
    let lastCheckpointLine = startIdx;
    let tokenCacheHits = 0;

    for (let idx = startIdx; idx < currentLines.length; idx++) {
      const rawLine = currentLines[idx];
      const { tokens, hitFromPreviousParse } = this.getOrParseLineTokens(rawLine, currentEpoch);
      if (hitFromPreviousParse) {
        tokenCacheHits++;
      }

      applyLineTokensToState(state, tokens, rawLine, idx + 1);

      const processed = idx + 1;
      if (
        processed < currentLines.length &&
        processed - lastCheckpointLine >= checkpointInterval
      ) {
        validCheckpoints.push({
          processedLines: processed,
          state: cloneParserState(state),
        });
        lastCheckpointLine = processed;
      }
    }

    const patch_conflicts = applyPatches(
      state.model,
      state.pending_patches,
      state.pending_patch_lines,
      state.issues
    );

    const result: ParseResult = {
      model: state.model,
      issues: state.issues,
      natural_lines: state.natural_lines,
      patch_conflicts,
      secrets: state.secrets,
      initial_knowledge: state.initial_knowledge,
    };

    this.checkpoints = validCheckpoints;
    this.lastText = text;
    this.lastLines = currentLines;
    this.lastResult = result;

    const durationMs = Math.round((performance.now() - startTime) * 100) / 100;
    const checkpointReusedLines = startIdx;
    const reusedLines = checkpointReusedLines + tokenCacheHits;
    const rebuiltLines = currentLines.length - startIdx;
    const stats: IncrementalParseStats = {
      durationMs,
      totalLines: currentLines.length,
      reusedLines,
      isIncremental: checkpointReusedLines > 0 || tokenCacheHits > 0,
      checkpointReusedLines,
      tokenCacheHits,
      rebuiltLines,
    };
    this.lastStats = stats;

    return { result, stats };
  }

  getStats(): IncrementalParseStats {
    return this.lastStats;
  }
}
