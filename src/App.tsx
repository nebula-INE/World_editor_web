import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Header } from './components/Header';
import { EditorPanel } from './components/EditorPanel';
import { GraphView } from './components/GraphView';
import { CandidatePanel } from './components/CandidatePanel';
import { BottomPanel } from './components/BottomPanel';
import { StatusBar } from './components/StatusBar';
import { AddEventModal } from './components/AddEventModal';
import { RelationEditModal } from './components/RelationEditModal';
import { ConflictModal } from './components/ConflictModal';
import { StoryAuthoring } from './components/StoryAuthoring';
import { DualDimensionBar } from './components/DualDimensionBar';
import { RelationshipGraphModal } from './components/RelationshipGraphModal';
import { TimelineDiffNotice } from './components/TimelineDiffNotice';
import { SemanticSearchModal } from './components/SemanticSearchModal';
import { TimelineBranchModal } from './components/TimelineBranchModal';

import { WorldModel, LAYER_HIERARCHY } from './core/models';
import { extractAllLayers } from './core/layers';
import { Event, newEvent } from './core/events';
import {
  TimelineBranch,
  DEFAULT_TIMELINE_BRANCHES,
  filterEventsForBranch
} from './core/timeline-branching';
import { createProject, parseProject } from './core/project';
import { WorldState, WorldStateEngine } from './core/world_state';
import { ParseResult, PatchConflict, extractRelationType } from './core/parser';
import { indexNaturalLines, IndexResult, Candidate } from './core/indexer';
import { lint, LintIssue } from './core/linter';
import {
  compileContradictions,
  type CompilerReport,
  type QuickFixAction,
} from './core/contradiction-compiler';
import { buildEntityKnowledgeSeed, type WhatIfScenario } from './core/impact-analysis';
import { executeQuickFix } from './core/quick-fixes';
import { parseStory, type AxralStoryV1 } from './core/story';
import type { ForeshadowingItem } from './core/foreshadowing';
import { ImpactMapModal } from './components/ImpactMapModal';
import { KnowledgeSecretModal } from './components/KnowledgeSecretModal';
import { HistoryManager, HistorySnapshot } from './core/history';
import { IncrementalParser, IncrementalParseStats } from './core/incremental-parser';
import { Code2, Network, Sparkles, ShieldAlert } from 'lucide-react';

const DEFAULT_TEXT = `# Axral WorldCode Sample
# Explicit Entity Declarations
[Alice:Character:Su-ken]
[Bob:Character:Su-ken]
[Order:Organization:Kan-ken]

# Explicit Relations
[Alice:Character] -> [Order:Organization] : 所属
[Bob:Character] -> [Order:Organization] : 所属
Alice -> Bob : 友好

# Natural Text (Secondary Indexer will extract suggestions)
BobはかつてAliceを尊敬していた。しかしOrderの教義を巡って対立した。
`;

export const App: React.FC = () => {
  // Core text state
  const [editorText, setEditorText] = useState<string>(() => {
    return localStorage.getItem('axral_worldcode_text') || localStorage.getItem('axral_codex_text') || DEFAULT_TEXT;
  });

  // Highlighted line from Linter
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);

  // Ignored candidate signatures use the portable [line, source, target, relationType] contract.
  const [ignoredCandidateIds, setIgnoredCandidateIds] = useState<Set<string>>(new Set());

  // Events state (persisted across browser reloads)
  const [events, setEvents] = useState<Event[]>(() => {
    try {
      const saved = localStorage.getItem('axral_worldcode_events');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Timeline & Layer filters (persisted)
  const [timelineMode, setTimelineMode] = useState<boolean>(() => {
    return localStorage.getItem('axral_worldcode_timeline_mode') === 'true';
  });
  const [currentTimestamp, setCurrentTimestamp] = useState<number>(() => {
    const v = localStorage.getItem('axral_worldcode_timestamp');
    return v !== null ? Number(v) : 0;
  });
  const [customLayers, setCustomLayers] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('axral_custom_layers') || '[]');
    } catch {
      return [];
    }
  });
  const [visibleLayers, setVisibleLayers] = useState<Set<string>>(new Set(LAYER_HIERARCHY));
  const [graphPositions, setGraphPositions] = useState<Record<string, { x: number; y: number }>>(() => {
    try {
      const saved = localStorage.getItem('axral_worldcode_positions');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });
  // Remount the canvas when a different document is opened so its layout/camera cannot leak across documents.
  const [documentSessionId, setDocumentSessionId] = useState(0);

  const [storyAuthoringOpen, setStoryAuthoringOpen] = useState(false);
  const [storyJumpSceneId, setStoryJumpSceneId] = useState<string | null>(null);
  const [isMainRelationshipGraphOpen, setIsMainRelationshipGraphOpen] = useState(false);
  const [isSemanticSearchOpen, setIsSemanticSearchOpen] = useState(false);
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [isImpactMapOpen, setIsImpactMapOpen] = useState(false);
  const [impactMapDiagId, setImpactMapDiagId] = useState<string | null>(null);
  const [isKnowledgeModalOpen, setIsKnowledgeModalOpen] = useState(false);
  const [mobileActivePane, setMobileActivePane] = useState<'editor' | 'graph' | 'candidates' | 'tools'>('editor');
  const [quickStartDismissed, setQuickStartDismissed] = useState(
    () => localStorage.getItem('axral_worldcode_quick_start_dismissed') === 'true'
  );

  const [activeStory, setActiveStory] = useState<AxralStoryV1 | null>(() => {
    try {
      const saved = localStorage.getItem('axral_active_story');
      if (saved) return parseStory(JSON.parse(saved));
    } catch {}
    return null;
  });

  const [foreshadowingItems, setForeshadowingItems] = useState<ForeshadowingItem[]>(() => {
    try {
      const saved = localStorage.getItem('axral_foreshadowing_items');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  useEffect(() => {
    if (!storyAuthoringOpen) {
      try {
        const saved = localStorage.getItem('axral_foreshadowing_items');
        if (saved) setForeshadowingItems(JSON.parse(saved));
      } catch {}
    }
  }, [storyAuthoringOpen]);

  // Timeline Branching (IF Routes & Parallel Timelines)
  const [branches, setBranches] = useState<TimelineBranch[]>(() => {
    try {
      const saved = localStorage.getItem('axral_timeline_branches');
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_TIMELINE_BRANCHES;
  });
  const [activeBranchId, setActiveBranchId] = useState<string>(() => {
    return localStorage.getItem('axral_active_branch_id') || 'branch_main';
  });

  const activeBranch = useMemo(() => {
    return branches.find(b => b.id === activeBranchId) || branches[0] || DEFAULT_TIMELINE_BRANCHES[0];
  }, [branches, activeBranchId]);

  // Persist branches and custom layers on change
  useEffect(() => {
    localStorage.setItem('axral_timeline_branches', JSON.stringify(branches));
  }, [branches]);

  useEffect(() => {
    localStorage.setItem('axral_active_branch_id', activeBranchId);
  }, [activeBranchId]);

  useEffect(() => {
    localStorage.setItem('axral_custom_layers', JSON.stringify(customLayers));
  }, [customLayers]);

  // Active events filtered by branch hierarchy
  const activeBranchEvents = useMemo(() => {
    return filterEventsForBranch(events, activeBranchId, branches);
  }, [events, activeBranchId, branches]);

  // Modals state
  const [isAddEventOpen, setIsAddEventOpen] = useState(false);
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
  const [relationEditTarget, setRelationEditTarget] = useState<{ refKey: string; oldType: string } | null>(null);

  // File input ref for opening files
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Incremental Parser instance
  const incrementalParser = useRef<IncrementalParser>(new IncrementalParser());
  const prevAllLayersRef = useRef<Set<string> | null>(null);
  const [parseStats, setParseStats] = useState<IncrementalParseStats>({
    durationMs: 0,
    totalLines: 0,
    reusedLines: 0,
    isIncremental: false
  });

  // Parse result & Engine state
  const [parseResult, setParseResult] = useState<ParseResult>(() => {
    const parsed = incrementalParser.current.parse(editorText);
    return parsed.result;
  });

  // Persist only positions belonging to the active document model
  const graphEntityIdsRef = useRef<Set<string>>(new Set(Object.keys(parseResult.model.entities)));
  graphEntityIdsRef.current = new Set(Object.keys(parseResult.model.entities));
  const handleGraphPositionsChange = useCallback((positions: Record<string, { x: number; y: number }>) => {
    const activeIds = graphEntityIdsRef.current;
    const activePositions: Record<string, { x: number; y: number }> = {};
    for (const [entityId, point] of Object.entries(positions)) {
      if (activeIds.has(entityId)) activePositions[entityId] = point;
    }
    setGraphPositions(activePositions);
    localStorage.setItem('axral_worldcode_positions', JSON.stringify(activePositions));
  }, []);

  const [indexResult, setIndexResult] = useState<IndexResult>({ candidates: [], ambiguities: [] });
  const [lintIssues, setLintIssues] = useState<LintIssue[]>([]);
  const [compilerReport, setCompilerReport] = useState<CompilerReport>({
    diagnostics: [],
    countsByDomain: {
      logic_temporal: 0,
      spatial_layer: 0,
      prose_attribute: 0,
      epistemic_pov: 0,
    },
    countsBySeverity: { error: 0, warning: 0, info: 0 },
    secrets: parseResult.secrets || [],
    durationMs: 0,
  });
  const [engine, setEngine] = useState<WorldStateEngine>(() => {
    return new WorldStateEngine(parseResult.model, buildEntityKnowledgeSeed(parseResult));
  });

  // Integrated History Manager (Undo / Redo)
  const isRestoringHistory = useRef<boolean>(false);
  const historyManager = useRef<HistoryManager>(new HistoryManager(50, 500));
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);

  const updateHistoryStatus = useCallback(() => {
    setCanUndo(historyManager.current.canUndo());
    setCanRedo(historyManager.current.canRedo());
    setUndoCount(historyManager.current.getUndoCount());
    setRedoCount(historyManager.current.getRedoCount());
  }, []);

  // Initialize history with initial state
  useEffect(() => {
    historyManager.current.init({
      text: editorText,
      events,
      graphPositions,
      timelineMode,
      currentTimestamp
    }, '初期ロード');
    updateHistoryStatus();
  }, []);

  // Push to history when state changes (if not restoring)
  useEffect(() => {
    if (isRestoringHistory.current) {
      isRestoringHistory.current = false;
      return;
    }
    historyManager.current.pushState({
      text: editorText,
      events,
      graphPositions,
      timelineMode,
      currentTimestamp
    }, '編集');
    updateHistoryStatus();
  }, [editorText, events, graphPositions, timelineMode, currentTimestamp, updateHistoryStatus]);

  // Undo / Redo handlers
  const handleUndo = useCallback(() => {
    const prev = historyManager.current.undo();
    if (prev) {
      isRestoringHistory.current = true;
      setEditorText(prev.text);
      setEvents(prev.events);
      setGraphPositions(prev.graphPositions);
      setTimelineMode(prev.timelineMode);
      setCurrentTimestamp(prev.currentTimestamp);
      localStorage.setItem('axral_worldcode_text', prev.text);
      localStorage.setItem('axral_worldcode_events', JSON.stringify(prev.events));
      localStorage.setItem('axral_worldcode_positions', JSON.stringify(prev.graphPositions));
      updateHistoryStatus();
    }
  }, [updateHistoryStatus]);

  const handleRedo = useCallback(() => {
    const next = historyManager.current.redo();
    if (next) {
      isRestoringHistory.current = true;
      setEditorText(next.text);
      setEvents(next.events);
      setGraphPositions(next.graphPositions);
      setTimelineMode(next.timelineMode);
      setCurrentTimestamp(next.currentTimestamp);
      localStorage.setItem('axral_worldcode_text', next.text);
      localStorage.setItem('axral_worldcode_events', JSON.stringify(next.events));
      localStorage.setItem('axral_worldcode_positions', JSON.stringify(next.graphPositions));
      updateHistoryStatus();
    }
  }, [updateHistoryStatus]);

  // Global Keyboard Shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if inside input/textarea unless it's Ctrl+K
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const mod = isMac ? e.metaKey : e.ctrlKey;

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSemanticSearchOpen(prev => !prev);
      } else if (!isInput && mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (!isInput && ((mod && e.shiftKey && e.key.toLowerCase() === 'z') || (mod && e.key.toLowerCase() === 'y'))) {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  // Persist events & timeline states on change
  useEffect(() => {
    localStorage.setItem('axral_worldcode_events', JSON.stringify(events));
  }, [events]);

  useEffect(() => {
    localStorage.setItem('axral_worldcode_timeline_mode', String(timelineMode));
  }, [timelineMode]);

  useEffect(() => {
    localStorage.setItem('axral_worldcode_timestamp', String(currentTimestamp));
  }, [currentTimestamp]);

  // Debounced pipeline with Incremental Parser
  useEffect(() => {
    localStorage.setItem('axral_worldcode_text', editorText);
    const timer = setTimeout(() => {
      const { result: parsed, stats } = incrementalParser.current.parse(editorText);
      setParseResult(parsed);
      setParseStats(stats);

      // Run Secondary Indexer on natural lines
      const indexed = indexNaturalLines(parsed.natural_lines, Object.values(parsed.model.entities));
      // Filter out ignored candidates
      const filteredCandidates = indexed.candidates.filter(c => !ignoredCandidateIds.has(candidateSignatureKey(c)));
      const cleanIndexResult = { ...indexed, candidates: filteredCandidates };
      setIndexResult(cleanIndexResult);

      // Update Engine with active branch's events and @know seeds
      const eng = new WorldStateEngine(parsed.model, buildEntityKnowledgeSeed(parsed));
      for (const ev of activeBranchEvents) {
        eng.addEvent(ev);
      }
      setEngine(eng);

      // Run 4-domain deterministic Contradiction Compiler
      const report = compileContradictions({
        parseResult: parsed,
        engine: eng,
        events: activeBranchEvents,
        indexResult: cleanIndexResult,
        story: activeStory,
        foreshadowingItems,
      });
      setCompilerReport(report);
      setLintIssues(
        report.diagnostics.map(d => ({
          code: d.code,
          severity: d.severity === 'error' ? 'warning' : d.severity,
          message: `${d.title}: ${d.message}`,
          line: d.line ?? null,
          diagnostic: d,
        }))
      );
    }, 150);

    return () => clearTimeout(timer);
  }, [editorText, activeBranchEvents, ignoredCandidateIds, activeStory, foreshadowingItems]);

  // Compute model to display in GraphView
  const displayModel = useMemo<WorldModel | WorldState>(() => {
    if (timelineMode && engine) {
      return engine.stateAt(currentTimestamp);
    }
    return parseResult.model;
  }, [timelineMode, engine, currentTimestamp, parseResult.model]);

  // All active layers (extracted from entities + customLayers + defaults)
  const allLayers = useMemo(() => {
    return extractAllLayers(displayModel.entities, customLayers);
  }, [displayModel.entities, customLayers]);

  // Keep visibleLayers in sync when new layers are introduced
  useEffect(() => {
    const prevSet = prevAllLayersRef.current;
    prevAllLayersRef.current = new Set(allLayers);
    const newlyIntroduced = prevSet
      ? allLayers.filter(layer => !prevSet.has(layer) && !LAYER_HIERARCHY.includes(layer))
      : allLayers.filter(layer => !LAYER_HIERARCHY.includes(layer));
    if (newlyIntroduced.length === 0) return;

    setVisibleLayers(prev => {
      const next = new Set(prev);
      let changed = false;
      for (const layer of newlyIntroduced) {
        if (!next.has(layer)) {
          next.add(layer);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [allLayers]);

  // Count entities in each layer
  const entityCountByLayer = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const l of allLayers) counts[l] = 0;
    for (const ent of Object.values(displayModel.entities)) {
      const l = ent.layer || '未分類';
      counts[l] = (counts[l] || 0) + 1;
    }
    return counts;
  }, [displayModel.entities, allLayers]);

  // Compute change summary for current timestamp
  const changeSummaryText = useMemo(() => {
    if (!timelineMode || !engine) return '';
    const evsAtTs = events.filter(e => e.timestamp === currentTimestamp);
    if (evsAtTs.length === 0) {
      return `t = ${currentTimestamp} : このタイムスタンプでのEventはありません。`;
    }

    const stateBefore = engine.stateAt(currentTimestamp - 1);
    const stateAfter = engine.stateAt(currentTimestamp);

    const lines: string[] = [];
    for (const ev of evsAtTs) {
      lines.push(`[Event: ${ev.type}] (t = ${ev.timestamp})`);
      for (const eff of ev.effects) {
        if (eff.kind === 'entity_existence' && eff.target_id) {
          const name = stateBefore.entities[eff.target_id]?.name || eff.target_id;
          const oldVal = stateBefore.entities[eff.target_id]?.existence || 'confirmed';
          const newVal = stateAfter.entities[eff.target_id]?.existence || eff.payload.existence;
          lines.push(`  • ${name}.existence: "${oldVal}" → "${newVal}"`);
        } else if (eff.kind === 'relation_status' && eff.target_id) {
          const oldStatus = stateBefore.relations[eff.target_id]?.status || 'confirmed';
          const newStatus = stateAfter.relations[eff.target_id]?.status || eff.payload.status;
          lines.push(`  • ${eff.target_id}.status: "${oldStatus}" → "${newStatus}"`);
        } else if (eff.kind === 'relation_end' && eff.target_id) {
          lines.push(`  • 関係終了: ${eff.target_id}`);
        } else if (eff.kind === 'location_move' && eff.target_id) {
          const name = stateBefore.entities[eff.target_id]?.name || eff.target_id;
          const oldLoc = stateBefore.locationsByEntity[eff.target_id] || '未設定';
          lines.push(`  • ${name}.location: "${oldLoc}" → "${eff.payload.location || ''}"`);
        } else if (eff.kind === 'knowledge_gain' && eff.target_id) {
          const name = stateBefore.entities[eff.target_id]?.name || eff.target_id;
          lines.push(`  • ${name} が秘密「${eff.payload.secret_title || eff.payload.secret_id}」を習得`);
        } else if ((eff.kind === 'membership_join' || eff.kind === 'membership_leave') && eff.target_id) {
          const name = stateBefore.entities[eff.target_id]?.name || eff.target_id;
          const actionLabel = eff.kind === 'membership_join' ? '所属開始' : '脱退';
          lines.push(`  • ${name}: ${eff.payload.organization || ''} (${actionLabel})`);
        } else {
          lines.push(`  • Effect (${eff.kind}): ${JSON.stringify(eff.payload)}`);
        }
      }
    }
    return lines.join('\n');
  }, [timelineMode, engine, currentTimestamp, events]);

  // --- Handlers ---

  // Candidate Accepted: append non-destructively to Generated Relations (§10.1)
  const handleCandidateAccept = (candId: string) => {
    const cand = indexResult.candidates.find(c => c.id === candId);
    if (!cand) return;

    setIgnoredCandidateIds(prev => new Set(prev).add(candidateSignatureKey(cand)));

    setEditorText(prev => {
      let text = prev;
      const genHeading = '# Generated Relations';
      const newLine = `${cand.source_name} -> ${cand.target_name} : ${cand.rel_type}`;

      if (!text.includes(genHeading)) {
        text = text.trimEnd() + `\n\n${genHeading}\n${newLine}\n`;
      } else {
        text = text.trimEnd() + `\n${newLine}\n`;
      }
      return text;
    });
  };

  // Candidate Ignored
  const handleCandidateIgnore = (candId: string) => {
    const cand = indexResult.candidates.find(c => c.id === candId);
    if (!cand) return;
    setIgnoredCandidateIds(prev => new Set(prev).add(candidateSignatureKey(cand)));
  };

  // Relation Type Edit Requested from Graph Canvas (§10.2 Patch-style Sync)
  const handleRelationTypeEditRequested = (refKey: string, oldType: string, newType: string) => {
    setEditorText(prev => {
      let text = prev;
      const genHeading = '# Generated Relations';
      if (!text.includes(genHeading)) {
        text = text.trimEnd() + `\n\n${genHeading}\n`;
      }

      // Check if PATCH block for this refKey already exists
      const patchRegex = new RegExp(`PATCH\\s+${escapeRegex(refKey)}\\s*:[\\s\\S]*?(?=\\nPATCH|\\n#|$)`, 'g');
      const match = patchRegex.exec(text);

      if (match) {
        // Update existing PATCH block
        const updatedBlock = `PATCH ${refKey}:\n  type = "${newType}"  # was: "${oldType}"`;
        text = text.replace(match[0].trim(), updatedBlock);
      } else {
        // Append new PATCH block
        const patchBlock = `\nPATCH ${refKey}:\n  type = "${newType}"  # was: "${oldType}"\n`;
        text = text.trimEnd() + patchBlock;
      }
      return text;
    });
  };

  // Conflict Resolution (§11)
  const handleConflictResolve = (
    conflict: PatchConflict,
    action: 'keep_text' | 'apply_patch' | 'merge',
    mergeValue?: string
  ) => {
    setEditorText(prev => {
      let text = prev;
      const refKey = conflict.ref_key;

      // 1. Remove the PATCH block
      const patchBlockRegex = new RegExp(`PATCH\\s+${escapeRegex(refKey)}\\s*:[\\r\\n]+(?:[ \\t]+[A-Za-z_]+\\s*=\\s*"[^"]*"(?:\\s*#\\s*was:[^\\r\\n]*)?[\\r\\n]*)+`, 'g');
      text = text.replace(patchBlockRegex, '');

      // 2. If action is 'apply_patch' or 'merge', update the original text line
      const targetVal = action === 'apply_patch' ? conflict.patch_value : (action === 'merge' ? mergeValue : null);
      if (targetVal) {
        const lines = text.split('\n');
        // Find relation line matching ref_key
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const relType = extractRelationType(line);
          if (relType && (line.includes(refKey.split('->')[0].replace(/\[|\]/g, '')) || line.includes('->'))) {
            // Replace the relation type part at the end
            lines[i] = line.replace(/:\s*.+$/, `: ${targetVal}`);
            break;
          }
        }
        text = lines.join('\n');
      }

      return text;
    });
  };

  // Canvas & Story Entity Operations
  const handleAddEntity = (name: string, type: string, layer?: string) => {
    setEditorText(prev => {
      const decl = layer ? `[${name}:${type}:${layer}]` : `[${name}:${type}]`;
      if (prev.includes(`[${name}:`)) return prev;

      const explicitHeader = '# Explicit Entity Declarations';
      if (prev.includes(explicitHeader)) {
        return prev.replace(explicitHeader, `${explicitHeader}\n${decl}`);
      }
      return `${decl}\n${prev}`;
    });
  };

  const handleAddRelation = (source: string, target: string, relType: string) => {
    setEditorText(prev => {
      const relLine = `${source} -> ${target} : ${relType}`;
      if (prev.includes(`${source} -> ${target}`)) return prev;

      const explicitRelHeader = '# Explicit Relations';
      if (prev.includes(explicitRelHeader)) {
        return prev.replace(explicitRelHeader, `${explicitRelHeader}\n${relLine}`);
      }
      return `${prev.trimEnd()}\n\n# Explicit Relations\n${relLine}\n`;
    });
  };

  const handleAddBatchCodex = (codexText: string) => {
    if (!codexText.trim()) return;
    setEditorText(prev => {
      return `${prev.trimEnd()}\n\n# Extracted Story WorldCode\n${codexText.trim()}\n`;
    });
  };

  const handleUpdateEntityLayer = (entityName: string, newLayer: string) => {
    setEditorText(prev => {
      const regex = new RegExp(`\\[\\s*${escapeRegex(entityName)}\\s*:\\s*([A-Za-z0-9_-]+)(?:\\s*:\\s*[^\\]]+)?\\s*\\]`, 'g');
      if (regex.test(prev)) {
        return prev.replace(regex, `[${entityName}:$1:${newLayer}]`);
      }
      return `[${entityName}:Character:${newLayer}]\n${prev}`;
    });
  };

  const handleDeleteEntity = (entityName: string) => {
    if (!window.confirm(`「${entityName}」を世界設定から削除しますか？関連する宣言や関係も削除されます。`)) return;
    setEditorText(prev => {
      const lines = prev.split('\n');
      const filtered = lines.filter(line => {
        const trimmed = line.trim();
        if (trimmed.startsWith(`[${entityName}:`) || trimmed === `[${entityName}]`) return false;
        if (trimmed.startsWith(`${entityName} `) || trimmed.startsWith(`[${entityName}]`) || trimmed.includes(`-> ${entityName}`) || trimmed.includes(`-> [${entityName}]`)) return false;
        return true;
      });
      return filtered.join('\n');
    });
  };

  // Event Management
  const handleAddEvent = (data: {
    timestamp: number;
    type: string;
    isSnapshotPoint: boolean;
    effectKind: string;
    target: string;
    value: string;
  }) => {
    let effectPayload: Record<string, any> = {};
    let targetId = data.target;
    let participants: string[] = [];

    if (data.effectKind === 'entity_existence') {
      const resolved = parseResult.model.resolve(data.target);
      if (resolved) targetId = resolved.id;
      participants = [targetId];
      effectPayload = { existence: data.value };
    } else if (data.effectKind === 'relation_status') {
      const relation = parseResult.model.findByRefKey(data.target);
      if (relation) targetId = relation.id;
      effectPayload = { status: data.value };
    } else if (data.effectKind === 'location_move') {
      const resolved = parseResult.model.resolve(data.target);
      if (resolved) targetId = resolved.id;
      participants = [targetId];
      effectPayload = { location: data.value };
    } else if (data.effectKind === 'knowledge_gain') {
      const resolved = parseResult.model.resolve(data.target);
      if (resolved) targetId = resolved.id;
      participants = [targetId];
      effectPayload = { secret_id: data.value, secret_title: data.value };
    } else if (data.effectKind === 'membership_join' || data.effectKind === 'membership_leave') {
      const resolved = parseResult.model.resolve(data.target);
      if (resolved) targetId = resolved.id;
      participants = [targetId];
      effectPayload = { organization: data.value };
    }

    const ev = newEvent(
      data.timestamp,
      data.type,
      participants,
      [
        {
          kind: data.effectKind,
          target_id: targetId,
          payload: effectPayload,
        },
      ],
      data.isSnapshotPoint
    );

    setEvents(prev => [...prev, ev]);
  };

  const handleDeleteEvent = (eventId: string) => {
    setEvents(prev => prev.filter(e => e.id !== eventId));
    if (selectedEventId === eventId) {
      setSelectedEventId(null);
    }
  };

  // One-Click Deterministic QuickFix Executor
  const handleApplyQuickFix = useCallback((fix: QuickFixAction) => {
    const result = executeQuickFix(fix, {
      editorText,
      events,
      story: activeStory,
    });
    if (result.nextEditorText !== undefined) {
      setEditorText(result.nextEditorText);
    }
    if (result.nextEvents !== undefined) {
      setEvents(result.nextEvents);
    }
    if (result.nextStory !== undefined) {
      setActiveStory(result.nextStory);
      localStorage.setItem('axral_active_story', JSON.stringify(result.nextStory));
    }
  }, [editorText, events, activeStory]);

  // Apply What-If Simulator Scenario into real Workspace State
  const handleApplyWhatIfScenario = useCallback((scenario: WhatIfScenario) => {
    if (scenario.kind === 'kill_entity') {
      const ent = parseResult.model.entities[scenario.entityId];
      const ev = newEvent(
        scenario.timestamp,
        `${ent?.name || scenario.entityId} 死亡`,
        [scenario.entityId],
        [{ kind: 'entity_existence', target_id: scenario.entityId, payload: { existence: 'dead' } }],
        false
      );
      setEvents(prev => [...prev, ev]);
    } else if (scenario.kind === 'change_layer') {
      const ent = parseResult.model.entities[scenario.entityId];
      if (ent) handleUpdateEntityLayer(ent.name, scenario.newLayer);
    } else if (scenario.kind === 'move_location') {
      const ent = parseResult.model.entities[scenario.entityId];
      const ev = newEvent(
        scenario.timestamp,
        `${ent?.name || scenario.entityId} 移動 (${scenario.location})`,
        [scenario.entityId],
        [{ kind: 'location_move', target_id: scenario.entityId, payload: { location: scenario.location } }],
        false
      );
      setEvents(prev => [...prev, ev]);
    } else if (scenario.kind === 'shift_event') {
      setEvents(prev =>
        prev.map(ev => (ev.id === scenario.eventId ? { ...ev, timestamp: scenario.newTimestamp } : ev))
      );
    } else if (scenario.kind === 'make_relation_secret') {
      const rel = parseResult.model.relations[scenario.relationId];
      if (rel) {
        const key = scenario.secretTitle.trim() || `${rel.type}_secret`;
        const lineNum = rel.source_refs?.[0]?.line;
        setEditorText(prev => {
          const lines = prev.split('\n');
          if (lineNum && lines[lineNum - 1] && !lines[lineNum - 1].includes('[secret')) {
            lines[lineNum - 1] = `${lines[lineNum - 1].trimEnd()} [secret:${key}]`;
          }
          let updated = lines.join('\n');
          if (!updated.includes(`@secret ${key}`)) {
            updated = `${updated.trimEnd()}\n@secret ${key} : ${rel.type}, ${key}\n`;
          }
          return updated;
        });
      }
    }
    setIsImpactMapOpen(false);
  }, [parseResult.model]);

  const handleJumpToStoryScene = useCallback((sceneId: string) => {
    setStoryJumpSceneId(sceneId);
    setIsImpactMapOpen(false);
    setStoryAuthoringOpen(true);
  }, []);

  // Toggle Layer Filter
  const handleToggleLayer = (layer: string) => {
    setVisibleLayers(prev => {
      const next = new Set(prev);
      if (next.has(layer)) {
        if (next.size > 1) next.delete(layer);
      } else {
        next.add(layer);
      }
      return next;
    });
  };

  const handleSetAllLayersVisible = () => {
    setVisibleLayers(new Set(allLayers));
  };

  const handleSelectOnlyLayer = (layer: string) => {
    setVisibleLayers(new Set([layer]));
  };

  const handleAddCustomLayer = (newLayerName: string) => {
    const trimmed = newLayerName.trim();
    if (!trimmed) return;
    if (!customLayers.includes(trimmed)) {
      const updated = [...customLayers, trimmed];
      setCustomLayers(updated);
      localStorage.setItem('axral_custom_layers', JSON.stringify(updated));
    }
    setVisibleLayers(prev => new Set(prev).add(trimmed));

    // Append a template entity declaration for the new layer
    setEditorText(prev => {
      if (prev.includes(`:${trimmed}]`)) return prev;
      return `${prev.trimEnd()}\n\n# New Layer: ${trimmed}\n[新規エンティティ:Character:${trimmed}]\n`;
    });
  };

  // File Operations
  const handleOpenFileClick = () => {
    fileInputRef.current?.click();
  };

  // A text file is a new document, not an edit to the previous document's Timeline session.
  const resetDocumentSession = (nextText: string) => {
    incrementalParser.current.reset();
    const { result: parsed, stats } = incrementalParser.current.parse(nextText);
    const defaultBranches = DEFAULT_TIMELINE_BRANCHES.map((branch) => ({ ...branch }));
    setParseResult(parsed);
    setParseStats(stats);
    setEngine(new WorldStateEngine(parsed.model, buildEntityKnowledgeSeed(parsed)));
    setIndexResult({ candidates: [], ambiguities: [] });
    setLintIssues([]);
    setCompilerReport({
      diagnostics: [],
      countsByDomain: { logic_temporal: 0, spatial_layer: 0, prose_attribute: 0, epistemic_pov: 0 },
      countsBySeverity: { error: 0, warning: 0, info: 0 },
      secrets: parsed.secrets || [],
      durationMs: 0,
    });
    setEvents([]);
    setGraphPositions({});
    setSelectedEventId(null);
    setIgnoredCandidateIds(new Set());
    setTimelineMode(false);
    setCurrentTimestamp(0);
    setVisibleLayers(new Set(LAYER_HIERARCHY));
    setBranches(defaultBranches);
    setActiveBranchId('branch_main');
    setCustomLayers([]);
    localStorage.setItem('axral_timeline_branches', JSON.stringify(defaultBranches));
    localStorage.setItem('axral_active_branch_id', 'branch_main');
    localStorage.setItem('axral_custom_layers', '[]');
    setHighlightedLine(null);
    setIsAddEventOpen(false);
    setIsConflictModalOpen(false);
    setIsImpactMapOpen(false);
    setIsKnowledgeModalOpen(false);
    setRelationEditTarget(null);
    setDocumentSessionId(prev => prev + 1);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (events.length > 0 && !window.confirm(
      `現在のTimeline Event ${events.length}件は現在の文書に保存されていません。読み込むデータに置き換えますか？`
    )) {
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content === undefined) return;
      if (file.name.toLowerCase().endsWith('.axral.json')) {
        try {
          const project = parseProject(JSON.parse(content));
          const nextBranches = project.timeline.branches
            ? project.timeline.branches.map((branch) => ({ ...branch }))
            : DEFAULT_TIMELINE_BRANCHES.map((branch) => ({ ...branch }));
          const candidateBranchId = project.timeline.active_branch_id || 'branch_main';
          const nextActiveBranchId = nextBranches.some((branch) => branch.id === candidateBranchId)
            ? candidateBranchId
            : (nextBranches.find((branch) => branch.isMain)?.id ?? nextBranches[0].id);
          const nextCustomLayers = project.custom_layers ? [...project.custom_layers] : [];

          resetDocumentSession(project.text);
          const loadedModel = incrementalParser.current.parse(project.text).result.model;
          prevAllLayersRef.current = new Set([
            ...extractAllLayers(loadedModel.entities, nextCustomLayers),
            ...project.timeline.visible_layers,
          ]);
          setEditorText(project.text);
          setEvents(project.events);
          setGraphPositions(project.graph_positions);
          setIgnoredCandidateIds(new Set(project.ignored_candidates.map((signature) => JSON.stringify(signature))));
          setTimelineMode(project.timeline.mode);
          setCurrentTimestamp(project.timeline.timestamp);
          setVisibleLayers(new Set(project.timeline.visible_layers));
          setBranches(nextBranches);
          setActiveBranchId(nextActiveBranchId);
          setCustomLayers(nextCustomLayers);
          localStorage.setItem('axral_timeline_branches', JSON.stringify(nextBranches));
          localStorage.setItem('axral_active_branch_id', nextActiveBranchId);
          localStorage.setItem('axral_custom_layers', JSON.stringify(nextCustomLayers));
        } catch (error) {
          window.alert(`プロジェクトを読み込めませんでした: ${error instanceof Error ? error.message : String(error)}`);
        }
        return;
      }
      resetDocumentSession(content);
      setGraphPositions({});
      setEditorText(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveFile = () => {
    const blob = new Blob([editorText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'axral_worldcode.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveProject = () => {
    const project = createProject({
      text: editorText,
      events,
      graph_positions: graphPositions,
      timeline: {
        mode: timelineMode,
        timestamp: currentTimestamp,
        visible_layers: [...visibleLayers],
        branches,
        active_branch_id: activeBranchId,
      },
      ignored_candidates: [...ignoredCandidateIds].map((signature) => JSON.parse(signature)),
      custom_layers: customLayers,
    });
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'world.axral.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const jsonText = parseResult.model.toJson();
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'world_canonical.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInsertTemplate = (tmpl: string) => {
    setEditorText(prev => prev.trimEnd() + '\n' + tmpl + '\n');
  };

  const handleResetSample = () => {
    if (window.confirm(`サンプルテキストに初期化しますか？（現在の編集内容とTimeline Event ${events.length}件が破棄されます）`)) {
      resetDocumentSession(DEFAULT_TEXT);
      setEditorText(DEFAULT_TEXT);
    }
  };

  const entityNames = Object.values(parseResult.model.entities).map(e => e.name);
  const relationRefs = Object.values(parseResult.model.relations).map(r => r.ref_key || r.id);

  return (
    <div className="h-[100dvh] w-full min-w-0 flex flex-col bg-[#121418] text-gray-200 overflow-hidden font-sans">
      {/* Hidden File Input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".txt,.md,.codex,.axral.json"
        className="hidden"
      />

      {/* Top Header Menu Bar */}
      <Header
        onOpenFile={handleOpenFileClick}
        onSaveFile={handleSaveFile}
        onSaveProject={handleSaveProject}
        onExportJson={handleExportJson}
        onResolveConflicts={() => setIsConflictModalOpen(true)}
        conflictCount={parseResult.patch_conflicts.length}
        onInsertTemplate={handleInsertTemplate}
        onResetSample={handleResetSample}
        onOpenStoryAuthoring={() => setStoryAuthoringOpen(true)}
        onOpenRelationshipGraph={() => setIsMainRelationshipGraphOpen(true)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        undoCount={undoCount}
        redoCount={redoCount}
        onOpenSemanticSearch={() => setIsSemanticSearchOpen(true)}
        parseStats={parseStats}
      />

      {/* Dual Dimension Control Bar: 所属レイヤー (Layer) & 世界線 (Timeline) */}
      <DualDimensionBar
        allLayers={allLayers}
        visibleLayers={visibleLayers}
        onToggleLayer={handleToggleLayer}
        onSetAllLayersVisible={handleSetAllLayersVisible}
        onSelectOnlyLayer={handleSelectOnlyLayer}
        entityCountByLayer={entityCountByLayer}
        onAddCustomLayer={handleAddCustomLayer}
        timelineMode={timelineMode}
        onToggleTimelineMode={setTimelineMode}
        timestamp={currentTimestamp}
        onTimestampChange={setCurrentTimestamp}
        events={activeBranchEvents}
        onOpenAddEventModal={() => setIsAddEventOpen(true)}
        activeBranchName={activeBranch.name}
        activeBranchColor={activeBranch.color}
        onOpenBranchModal={() => setIsBranchModalOpen(true)}
      />

      {!quickStartDismissed && (
        <section
          data-testid="quick-start-guide"
          aria-label="はじめての方へ"
          className="shrink-0 border-b border-[#2D3748] bg-[#17202D] px-3 py-2.5"
        >
          <div className="mx-auto flex max-w-screen-2xl flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-indigo-300" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">はじめての方へ</p>
                <p className="text-[11px] text-slate-300">本文 → グラフ → 候補確認、の順で始められます。</p>
              </div>
            </div>
            <ol className="grid flex-1 grid-cols-1 gap-1.5 sm:grid-cols-3">
              <li className="flex min-w-0 items-start gap-2 rounded-md border border-[#334155] bg-[#1D2938] px-2.5 py-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-[10px] font-bold text-indigo-200">1</span>
                <span className="min-w-0 text-[11px] leading-relaxed text-slate-200">
                  <strong className="block text-white">本文を書く</strong>
                  人物や場所を <code className="text-emerald-200">[名前:Character]</code> の形で登録。
                </span>
              </li>
              <li className="flex min-w-0 items-start gap-2 rounded-md border border-[#334155] bg-[#1D2938] px-2.5 py-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 text-[10px] font-bold text-cyan-200">2</span>
                <span className="min-w-0 text-[11px] leading-relaxed text-slate-200">
                  <strong className="block text-white">グラフで確認</strong>
                  中央に関係が反映されます。ノードはドラッグで配置できます。
                </span>
              </li>
              <li className="flex min-w-0 items-start gap-2 rounded-md border border-[#334155] bg-[#1D2938] px-2.5 py-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[10px] font-bold text-amber-200">3</span>
                <span className="min-w-0 text-[11px] leading-relaxed text-slate-200">
                  <strong className="block text-white">候補を判断</strong>
                  右の関係候補は未確定です。内容を確認してから採用します。
                </span>
              </li>
            </ol>
            <button
              type="button"
              data-testid="dismiss-quick-start"
              aria-label="初回利用ガイドを閉じる"
              onClick={() => {
                localStorage.setItem('axral_worldcode_quick_start_dismissed', 'true');
                setQuickStartDismissed(true);
              }}
              className="min-h-[36px] shrink-0 self-end rounded-md border border-[#46566B] px-3 py-1.5 text-[11px] text-slate-200 transition-colors hover:bg-[#26364A] lg:self-center"
            >
              閉じる
            </button>
          </div>
        </section>
      )}

      {/* Main Split Area (Desktop: 3-Column, Mobile/Tablet: Tab-Switched Single Pane) */}
      <main className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Left: Codex Syntax Editor */}
        <div
          className={`${
            mobileActivePane === 'editor' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-[30%] lg:min-w-[280px] lg:max-w-[460px] h-full flex-shrink-0 flex-col min-w-0`}
        >
          <EditorPanel
            text={editorText}
            onChange={setEditorText}
            highlightedLine={highlightedLine}
            onClearHighlight={() => setHighlightedLine(null)}
          />
        </div>

        {/* Center: Graph View Canvas */}
        <div
          className={`${
            mobileActivePane === 'graph' ? 'flex w-full' : 'hidden'
          } lg:flex flex-1 h-full min-w-0 lg:min-w-[320px] relative flex-col`}
        >
          <GraphView
            key={documentSessionId}
            model={displayModel}
            visibleLayers={visibleLayers}
            allLayers={allLayers}
            initialPositions={graphPositions}
            onPositionsChange={handleGraphPositionsChange}
            onRelationTypeEdit={(refKey, oldType) => {
              setRelationEditTarget({ refKey, oldType });
            }}
            onAddEntity={handleAddEntity}
            onUpdateEntityLayer={handleUpdateEntityLayer}
            onDeleteEntity={handleDeleteEntity}
          />
        </div>

        {/* Right: Candidate Panel */}
        <div
          className={`${
            mobileActivePane === 'candidates' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-[28%] lg:min-w-[260px] lg:max-w-[420px] h-full flex-shrink-0 flex-col min-w-0`}
        >
          <CandidatePanel
            candidates={indexResult.candidates}
            onAccept={handleCandidateAccept}
            onIgnore={handleCandidateIgnore}
          />
        </div>

        {/* Mobile Tools Tab (Layers / Timeline / 4-Domain Linter full-height) */}
        {mobileActivePane === 'tools' && (
          <div className="lg:hidden flex w-full h-full flex-col min-w-0 min-h-0">
            <BottomPanel
              mobileFullHeight
              timelineMode={timelineMode}
              onToggleTimelineMode={setTimelineMode}
              timestamp={currentTimestamp}
              onTimestampChange={setCurrentTimestamp}
              events={activeBranchEvents}
              onAddEvent={() => setIsAddEventOpen(true)}
              onDeleteEvent={handleDeleteEvent}
              selectedEventId={selectedEventId}
              onSelectEventId={setSelectedEventId}
              changeSummary={changeSummaryText}
              visibleLayers={visibleLayers}
              onToggleLayer={handleToggleLayer}
              allLayers={allLayers}
              entityCountByLayer={entityCountByLayer}
              onAddCustomLayer={handleAddCustomLayer}
              lintIssues={lintIssues}
              diagnostics={compilerReport.diagnostics}
              countsByDomain={compilerReport.countsByDomain}
              onJumpToLine={(line) => {
                setHighlightedLine(line);
                setMobileActivePane('editor');
              }}
              onJumpToStoryScene={handleJumpToStoryScene}
              onApplyQuickFix={handleApplyQuickFix}
              onOpenImpactMap={(diagId) => {
                setImpactMapDiagId(diagId || null);
                setIsImpactMapOpen(true);
              }}
              onOpenKnowledgeModal={() => setIsKnowledgeModalOpen(true)}
            />
          </div>
        )}
      </main>

      {/* Desktop Bottom Panel: Layers, Timeline Lens & Linter */}
      <div className="hidden lg:block shrink-0">
        <BottomPanel
          timelineMode={timelineMode}
          onToggleTimelineMode={setTimelineMode}
          timestamp={currentTimestamp}
          onTimestampChange={setCurrentTimestamp}
          events={activeBranchEvents}
          onAddEvent={() => setIsAddEventOpen(true)}
          onDeleteEvent={handleDeleteEvent}
          selectedEventId={selectedEventId}
          onSelectEventId={setSelectedEventId}
          changeSummary={changeSummaryText}
          visibleLayers={visibleLayers}
          onToggleLayer={handleToggleLayer}
          allLayers={allLayers}
          entityCountByLayer={entityCountByLayer}
          onAddCustomLayer={handleAddCustomLayer}
          lintIssues={lintIssues}
          diagnostics={compilerReport.diagnostics}
          countsByDomain={compilerReport.countsByDomain}
          onJumpToLine={(line) => setHighlightedLine(line)}
          onJumpToStoryScene={handleJumpToStoryScene}
          onApplyQuickFix={handleApplyQuickFix}
          onOpenImpactMap={(diagId) => {
            setImpactMapDiagId(diagId || null);
            setIsImpactMapOpen(true);
          }}
          onOpenKnowledgeModal={() => setIsKnowledgeModalOpen(true)}
        />
      </div>

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label="ワークスペース切替"
        className="lg:hidden h-14 bg-[#15181E] border-t border-[#2A2E38] grid grid-cols-4 shrink-0 z-30 select-none"
      >
        <button
          type="button"
          data-testid="mobile-nav-editor"
          onClick={() => setMobileActivePane('editor')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
            mobileActivePane === 'editor'
              ? 'text-indigo-300 bg-[#1D212B] border-t-2 border-indigo-400'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <Code2 className="w-4 h-4" />
          <span>エディタ</span>
        </button>

        <button
          type="button"
          data-testid="mobile-nav-graph"
          onClick={() => setMobileActivePane('graph')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
            mobileActivePane === 'graph'
              ? 'text-cyan-300 bg-[#1D212B] border-t-2 border-cyan-400'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <Network className="w-4 h-4" />
          <span>グラフ</span>
        </button>

        <button
          type="button"
          data-testid="mobile-nav-candidates"
          onClick={() => setMobileActivePane('candidates')}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
            mobileActivePane === 'candidates'
              ? 'text-sky-300 bg-[#1D212B] border-t-2 border-sky-400'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <div className="relative">
            <Sparkles className="w-4 h-4" />
            {indexResult.candidates.length > 0 && (
              <span className="absolute -top-1.5 -right-3 px-1 min-w-[16px] h-4 rounded-full bg-sky-600 text-white text-[9px] font-mono tabular-nums flex items-center justify-center">
                {indexResult.candidates.length}
              </span>
            )}
          </div>
          <span>候補</span>
        </button>

        <button
          type="button"
          data-testid="mobile-nav-tools"
          onClick={() => setMobileActivePane('tools')}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
            mobileActivePane === 'tools'
              ? 'text-amber-300 bg-[#1D212B] border-t-2 border-amber-400'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <div className="relative">
            <ShieldAlert className="w-4 h-4" />
            {lintIssues.length > 0 && (
              <span className="absolute -top-1.5 -right-3 px-1 min-w-[16px] h-4 rounded-full bg-amber-600 text-white text-[9px] font-mono tabular-nums flex items-center justify-center">
                {lintIssues.length}
              </span>
            )}
          </div>
          <span>検証</span>
        </button>
      </nav>

      {/* Status Bar */}
      <StatusBar
        entityCount={Object.keys(parseResult.model.entities).length}
        relationCount={Object.keys(parseResult.model.relations).length}
        candidateCount={indexResult.candidates.length}
        ambiguousCount={indexResult.ambiguities.length}
        conflictCount={parseResult.patch_conflicts.length}
        linterIssueCount={lintIssues.length}
        isTimelineMode={timelineMode}
        currentTimestamp={currentTimestamp}
      />

      {storyAuthoringOpen && (
        <StoryAuthoring
          onClose={() => {
            setStoryAuthoringOpen(false);
            setStoryJumpSceneId(null);
          }}
          worldModel={displayModel}
          parseResult={parseResult}
          engine={engine}
          events={activeBranchEvents}
          allLayers={allLayers}
          externalStory={activeStory}
          initialSelectedSceneId={storyJumpSceneId}
          onStoryChange={setActiveStory}
          onApplyQuickFix={handleApplyQuickFix}
          onOpenImpactMap={(diagId) => {
            setImpactMapDiagId(diagId || null);
            setIsImpactMapOpen(true);
          }}
          onAddEntityToWorld={(charName, layer) => {
            handleAddEntity(charName, 'Character', layer || 'Su-ken');
          }}
          onAddRelationToWorld={(source, target, relType) => {
            handleAddRelation(source, target, relType);
          }}
          onAddBatchCodex={(codex) => {
            handleAddBatchCodex(codex);
          }}
        />
      )}

      {/* Modals */}
      <AddEventModal
        isOpen={isAddEventOpen}
        onClose={() => setIsAddEventOpen(false)}
        onAdd={handleAddEvent}
        entityNames={entityNames}
        relationRefs={relationRefs}
        secretIds={compilerReport.secrets.map(s => s.id)}
      />

      {relationEditTarget && (
        <RelationEditModal
          isOpen={!!relationEditTarget}
          onClose={() => setRelationEditTarget(null)}
          refKey={relationEditTarget.refKey}
          currentType={relationEditTarget.oldType}
          onConfirm={(refKey, oldType, newType) => {
            handleRelationTypeEditRequested(refKey, oldType, newType);
          }}
        />
      )}

      <ConflictModal
        isOpen={isConflictModalOpen}
        onClose={() => setIsConflictModalOpen(false)}
        conflicts={parseResult.patch_conflicts}
        onResolve={handleConflictResolve}
      />

      {/* Floating Timeline World-State Diff Notice */}
      <TimelineDiffNotice
        currentTimestamp={currentTimestamp}
        engine={engine}
        events={events}
      />

      {/* Main Dynamic Relationship Web Modal */}
      {isMainRelationshipGraphOpen && (
        <RelationshipGraphModal
          isOpen={isMainRelationshipGraphOpen}
          onClose={() => setIsMainRelationshipGraphOpen(false)}
          worldModel={displayModel}
          engine={engine}
          currentTimestamp={currentTimestamp}
          onOpenWiki={() => setStoryAuthoringOpen(true)}
        />
      )}

      {/* Cross-Cutting Semantic & Lore Search Modal (Ctrl+K) */}
      <SemanticSearchModal
        isOpen={isSemanticSearchOpen}
        onClose={() => setIsSemanticSearchOpen(false)}
        worldModel={parseResult.model}
        events={activeBranchEvents}
        onJumpToLine={(line) => {
          setHighlightedLine(line);
          setMobileActivePane('editor');
        }}
        onOpenWiki={() => setStoryAuthoringOpen(true)}
      />

      {/* Branching Timeline & IF Routes Modal */}
      <TimelineBranchModal
        isOpen={isBranchModalOpen}
        onClose={() => setIsBranchModalOpen(false)}
        branches={branches}
        activeBranchId={activeBranchId}
        onSelectBranch={(id) => {
          setActiveBranchId(id);
          const targetBranch = branches.find(b => b.id === id);
          if (targetBranch) {
            setCurrentTimestamp(targetBranch.forkTimestamp);
          }
        }}
        onAddBranch={(newBranch) => {
          setBranches(prev => [...prev, newBranch]);
          setActiveBranchId(newBranch.id);
          setCurrentTimestamp(newBranch.forkTimestamp);
        }}
        onUpdateBranch={(updated) => {
          setBranches(prev => prev.map(b => b.id === updated.id ? updated : b));
        }}
        onDeleteBranch={(id) => {
          if (id === 'branch_main') return;
          setBranches(prev => prev.filter(b => b.id !== id));
          if (activeBranchId === id) {
            setActiveBranchId('branch_main');
          }
        }}
        events={events}
        engine={engine}
        currentTimestamp={currentTimestamp}
      />

      {/* Blast-Radius Impact Map & What-If Simulator Modal */}
      <ImpactMapModal
        isOpen={isImpactMapOpen}
        onClose={() => setIsImpactMapOpen(false)}
        diagnostics={compilerReport.diagnostics}
        initialDiagnosticId={impactMapDiagId}
        parseResult={parseResult}
        events={activeBranchEvents}
        story={activeStory}
        foreshadowingItems={foreshadowingItems}
        allLayers={allLayers}
        currentTimestamp={currentTimestamp}
        onJumpToLine={(line) => {
          setIsImpactMapOpen(false);
          setHighlightedLine(line);
          setMobileActivePane('editor');
        }}
        onJumpToStoryScene={handleJumpToStoryScene}
        onApplyQuickFix={handleApplyQuickFix}
        onApplyWhatIfScenario={handleApplyWhatIfScenario}
      />

      {/* Reality vs Knowledge Secret Matrix Modal */}
      <KnowledgeSecretModal
        isOpen={isKnowledgeModalOpen}
        onClose={() => setIsKnowledgeModalOpen(false)}
        secrets={compilerReport.secrets}
        model={parseResult.model}
        engine={engine}
        currentTimestamp={currentTimestamp}
        onAddSecretDirective={(key, keywords) => {
          setEditorText(prev => `${prev.trimEnd()}\n@secret ${key} : ${keywords}\n`);
        }}
        onGrantKnowledgeAtTimestamp={(entityId, entityName, secretId, secretTitle, ts) => {
          const ev = newEvent(
            ts,
            `${entityName} が秘密「${secretTitle}」を知る`,
            [entityId],
            [{ kind: 'knowledge_gain', target_id: entityId, payload: { secret_id: secretId, secret_title: secretTitle } }],
            false
          );
          setEvents(prev => [...prev, ev]);
        }}
        onAddInitialKnowledgeDirective={(entityName, secretId) => {
          setEditorText(prev => `${prev.trimEnd()}\n@know ${entityName} : ${secretId}\n`);
        }}
      />
    </div>
  );
};

function escapeRegex(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default App;


function candidateSignatureKey(candidate: Candidate): string {
  return JSON.stringify([candidate.line, candidate.source_name, candidate.target_name, candidate.rel_type]);
}
