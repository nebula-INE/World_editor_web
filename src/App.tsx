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
import { parseCodexSyntax, ParseResult, PatchConflict, extractRelationType } from './core/parser';
import { indexNaturalLines, IndexResult, Candidate } from './core/indexer';
import { lint, LintIssue } from './core/linter';
import { HistoryManager, HistorySnapshot } from './core/history';
import { IncrementalParser, IncrementalParseStats } from './core/incremental-parser';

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
  const [isMainRelationshipGraphOpen, setIsMainRelationshipGraphOpen] = useState(false);
  const [isSemanticSearchOpen, setIsSemanticSearchOpen] = useState(false);
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);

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

  // Persist branches on change
  useEffect(() => {
    localStorage.setItem('axral_timeline_branches', JSON.stringify(branches));
  }, [branches]);

  useEffect(() => {
    localStorage.setItem('axral_active_branch_id', activeBranchId);
  }, [activeBranchId]);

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
  const [engine, setEngine] = useState<WorldStateEngine>(() => new WorldStateEngine(parseResult.model));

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

      // Update Engine with active branch's events
      const eng = new WorldStateEngine(parsed.model);
      for (const ev of activeBranchEvents) {
        eng.addEvent(ev);
      }
      setEngine(eng);

      // Run Linter
      const issues = lint(parsed, eng, cleanIndexResult);
      setLintIssues(issues);
    }, 150);

    return () => clearTimeout(timer);
  }, [editorText, activeBranchEvents, ignoredCandidateIds]);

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
    setVisibleLayers(prev => {
      const next = new Set(prev);
      let changed = false;
      for (const layer of allLayers) {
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

    // Resolve entity name to ID if target is entity name
    if (data.effectKind === 'entity_existence') {
      const resolved = parseResult.model.resolve(data.target);
      if (resolved) {
        targetId = resolved.id;
      }
      effectPayload = { existence: data.value };
    } else if (data.effectKind === 'relation_status') {
      const relation = parseResult.model.findByRefKey(data.target);
      if (relation) {
        targetId = relation.id;
      }
      effectPayload = { status: data.value };
    }

    const ev = newEvent(
      data.timestamp,
      data.type,
      data.effectKind === 'entity_existence' ? [targetId] : [],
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
    const parsed = parseCodexSyntax(nextText);
    setParseResult(parsed);
    setEngine(new WorldStateEngine(parsed.model));
    setIndexResult({ candidates: [], ambiguities: [] });
    setLintIssues([]);
    setEvents([]);
    setGraphPositions({});
    setSelectedEventId(null);
    setIgnoredCandidateIds(new Set());
    setTimelineMode(false);
    setCurrentTimestamp(0);
    setVisibleLayers(new Set(LAYER_HIERARCHY));
    setHighlightedLine(null);
    setIsAddEventOpen(false);
    setIsConflictModalOpen(false);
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
          resetDocumentSession(project.text);
          setEditorText(project.text);
          setEvents(project.events);
          setGraphPositions(project.graph_positions);
          setIgnoredCandidateIds(new Set(project.ignored_candidates.map((signature) => JSON.stringify(signature))));
          setTimelineMode(project.timeline.mode);
          setCurrentTimestamp(project.timeline.timestamp);
          setVisibleLayers(new Set(project.timeline.visible_layers));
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
      },
      ignored_candidates: [...ignoredCandidateIds].map((signature) => JSON.parse(signature)),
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
    <div className="h-screen w-screen flex flex-col bg-[#121418] text-gray-200 overflow-hidden font-sans">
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

      {/* Main 3-Column Split Area */}
      <main className="flex-1 flex overflow-hidden">
        {/* Left: Codex Syntax Editor (approx 28% width) */}
        <div className="w-[30%] min-w-[280px] max-w-[460px] h-full flex-shrink-0">
          <EditorPanel
            text={editorText}
            onChange={setEditorText}
            highlightedLine={highlightedLine}
            onClearHighlight={() => setHighlightedLine(null)}
          />
        </div>

        {/* Center: Graph View Canvas (flex-1) */}
        <div className="flex-1 h-full min-w-[320px] relative">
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

        {/* Right: Candidate Panel (approx 26% width) */}
        <div className="w-[28%] min-w-[260px] max-w-[420px] h-full flex-shrink-0">
          <CandidatePanel
            candidates={indexResult.candidates}
            onAccept={handleCandidateAccept}
            onIgnore={handleCandidateIgnore}
          />
        </div>
      </main>

      {/* Bottom Panel: Layers, Timeline Lens & Linter */}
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
        onJumpToLine={(line) => setHighlightedLine(line)}
      />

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
          onClose={() => setStoryAuthoringOpen(false)}
          worldModel={displayModel}
          engine={engine}
          events={activeBranchEvents}
          allLayers={allLayers}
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
        onJumpToLine={(line) => setHighlightedLine(line)}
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
