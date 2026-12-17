import React, { useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Compass,
  Edit3,
  Flag,
  GitBranch,
  Layers,
  Maximize2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CONDITION_COMPARISON_OPS,
  FLAG_TYPES,
  type AxralStoryV2,
  type ConditionAst,
  type ConditionComparisonOp,
  type EffectOp,
  type FlagPrimitive,
  type FlagValue,
  type ScenarioNodePosition,
  type StoryChoice,
  type StoryEnding,
  type StoryFlag,
  type StoryFlagType,
} from '../core/story-v2';
import {
  addAnyScene,
  addChoice,
  deleteChoice,
  deleteEnding,
  setEntryScene,
  updateChoice,
  updateNodePositions,
  upsertEnding,
  upsertFlag,
  deleteFlag,
} from '../core/story-v2-editing';
import type { ScenarioIssue } from '../core/scenario-validator';

interface ScenarioGraphViewProps {
  story: AxralStoryV2;
  issues: ScenarioIssue[];
  selectedSceneId: string | null;
  onUpdateStory: (updater: (current: AxralStoryV2) => AxralStoryV2) => void;
  onJumpToSceneEditor: (sceneId: string) => void;
  onPlayFromScene: (sceneId: string) => void;
}

const NODE_WIDTH = 236;
const NODE_HEIGHT = 96;
const uid = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

function parseLiteralForFlag(raw: string, flagType: StoryFlagType | undefined): FlagPrimitive {
  if (flagType === 'boolean') return raw === 'true';
  if (flagType === 'number') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  return raw;
}

function defaultValueForType(type: StoryFlagType): FlagValue {
  if (type === 'boolean') return false;
  if (type === 'number') return 0;
  if (type === 'string_list') return [];
  return '';
}

export const ScenarioGraphView: React.FC<ScenarioGraphViewProps> = ({
  story,
  issues,
  selectedSceneId,
  onUpdateStory,
  onJumpToSceneEditor,
  onPlayFromScene,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState({ x: 40, y: 40, scale: 1 });
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedChapterIds, setCollapsedChapterIds] = useState<Set<string>>(new Set());
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    selectedSceneId || story.entry_scene_id || story.chapters[0]?.scenes[0]?.id || null
  );
  const [inspectorTab, setInspectorTab] = useState<'node' | 'flags' | 'endings'>('node');
  const [showMobileInspector, setShowMobileInspector] = useState<boolean>(false);

  // Dragging node or panning canvas
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number }>({
    x: 0,
    y: 0,
    origX: 0,
    origY: 0,
  });

  // New Flag Form state
  const [newFlagName, setNewFlagName] = useState('');
  const [newFlagType, setNewFlagType] = useState<StoryFlagType>('boolean');
  const [newFlagInit, setNewFlagInit] = useState('false');

  // New Choice Draft state
  const [newChoiceLabel, setNewChoiceLabel] = useState('');
  const [newChoiceTargetType, setNewChoiceTargetType] = useState<'scene' | 'ending'>('scene');
  const [newChoiceTargetId, setNewChoiceTargetId] = useState('');

  const allScenes = useMemo(
    () =>
      story.chapters.flatMap((ch, chIdx) =>
        ch.scenes.map((sc) => ({
          ...sc,
          chapterId: ch.id,
          chapterTitle: ch.title,
          chapterIndex: chIdx,
        }))
      ),
    [story.chapters]
  );

  const issuesByNodeId = useMemo(() => {
    const map = new Map<string, ScenarioIssue[]>();
    for (const iss of issues) {
      const key = iss.sceneId || iss.targetId;
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(iss);
      map.set(key, list);
    }
    return map;
  }, [issues]);

  const nodePositions = useMemo(() => {
    const pos: Record<string, ScenarioNodePosition> = { ...story.scenario_layout.node_positions };
    let idx = 0;
    for (const sc of allScenes) {
      if (!pos[sc.id]) {
        pos[sc.id] = { x: 80 + (idx % 4) * 300, y: 80 + Math.floor(idx / 4) * 180 };
      }
      idx++;
    }
    story.endings.forEach((end, eIdx) => {
      if (!pos[end.id]) {
        pos[end.id] = { x: 140 + (idx % 4) * 300, y: 280 + eIdx * 150 };
      }
    });
    return pos;
  }, [allScenes, story.endings, story.scenario_layout.node_positions]);

  const visibleScenes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allScenes.filter((sc) => {
      if (collapsedChapterIds.has(sc.chapterId)) return false;
      if (!q) return true;
      return sc.title.toLowerCase().includes(q) || sc.id.toLowerCase().includes(q);
    });
  }, [allScenes, collapsedChapterIds, searchQuery]);

  const visibleEndings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return story.endings;
    return story.endings.filter(
      (e) => e.title.toLowerCase().includes(q) || e.id.toLowerCase().includes(q)
    );
  }, [story.endings, searchQuery]);

  const visibleNodeSet = useMemo(() => {
    const set = new Set<string>();
    visibleScenes.forEach((s) => set.add(s.id));
    visibleEndings.forEach((e) => set.add(e.id));
    return set;
  }, [visibleScenes, visibleEndings]);

  const selectedScene = allScenes.find((s) => s.id === selectedNodeId) ?? null;
  const selectedEnding = story.endings.find((e) => e.id === selectedNodeId) ?? null;
  const selectedSceneChoices = useMemo(
    () =>
      selectedScene
        ? story.choices
            .filter((c) => c.scene_id === selectedScene.id)
            .sort((a, b) => a.order - b.order)
        : [],
    [selectedScene, story.choices]
  );

  // Auto-layout nodes in clean topological layers from Entry Scene
  const handleAutoLayout = () => {
    const depths = new Map<string, number>();
    const entry = story.entry_scene_id || allScenes[0]?.id;
    if (entry) {
      const queue: Array<{ id: string; depth: number }> = [{ id: entry, depth: 0 }];
      depths.set(entry, 0);
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const ch of story.choices) {
          if (ch.scene_id === cur.id && !depths.has(ch.target_id)) {
            depths.set(ch.target_id, cur.depth + 1);
            queue.push({ id: ch.target_id, depth: cur.depth + 1 });
          }
        }
      }
    }

    const maxDepth = Math.max(0, ...Array.from(depths.values()));
    allScenes.forEach((sc) => {
      if (!depths.has(sc.id)) depths.set(sc.id, maxDepth + 1);
    });
    story.endings.forEach((e) => {
      if (!depths.has(e.id)) depths.set(e.id, maxDepth + 2);
    });

    const columns = new Map<number, string[]>();
    for (const [id, d] of depths.entries()) {
      const list = columns.get(d) ?? [];
      list.push(id);
      columns.set(d, list);
    }

    const nextPositions: Record<string, ScenarioNodePosition> = {};
    columns.forEach((ids, col) => {
      ids.forEach((id, row) => {
        nextPositions[id] = {
          x: 80 + col * 320,
          y: 80 + row * 150,
        };
      });
    });
    onUpdateStory((s) => updateNodePositions(s, nextPositions));
  };

  const handleFitView = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    const coords = Object.values(nodePositions);
    if (!rect || coords.length === 0) {
      setTransform({ x: 40, y: 40, scale: 1 });
      return;
    }
    const minX = Math.min(...coords.map((p) => p.x));
    const maxX = Math.max(...coords.map((p) => p.x + NODE_WIDTH));
    const minY = Math.min(...coords.map((p) => p.y));
    const maxY = Math.max(...coords.map((p) => p.y + NODE_HEIGHT));
    const w = Math.max(200, maxX - minX);
    const h = Math.max(200, maxY - minY);
    const scale = Math.min(1.15, Math.max(0.35, Math.min((rect.width - 80) / w, (rect.height - 80) / h)));
    setTransform({
      scale,
      x: (rect.width - w * scale) / 2 - minX * scale,
      y: (rect.height - h * scale) / 2 - minY * scale,
    });
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-scenario-node]')) return;
    setIsPanning(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, origX: transform.x, origY: transform.y };
  };

  const handleNodePointerDown = (e: React.PointerEvent<HTMLDivElement>, nodeId: string) => {
    e.stopPropagation();
    setSelectedNodeId(nodeId);
    setInspectorTab('node');
    setDraggingNodeId(nodeId);
    const cur = nodePositions[nodeId] || { x: 100, y: 100 };
    dragStartRef.current = { x: e.clientX, y: e.clientY, origX: cur.x, origY: cur.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingNodeId) {
      const dx = (e.clientX - dragStartRef.current.x) / transform.scale;
      const dy = (e.clientY - dragStartRef.current.y) / transform.scale;
      const nextPos = {
        x: Math.round(dragStartRef.current.origX + dx),
        y: Math.round(dragStartRef.current.origY + dy),
      };
      onUpdateStory((s) => updateNodePositions(s, { [draggingNodeId]: nextPos }));
    } else if (isPanning) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setTransform((t) => ({ ...t, x: dragStartRef.current.origX + dx, y: dragStartRef.current.origY + dy }));
    }
  };

  const handlePointerUp = () => {
    setDraggingNodeId(null);
    setIsPanning(false);
  };

  const handleCreateChoice = () => {
    if (!selectedScene) return;
    const targetId =
      newChoiceTargetId ||
      (newChoiceTargetType === 'scene'
        ? allScenes.find((s) => s.id !== selectedScene.id)?.id || selectedScene.id
        : story.endings[0]?.id || '');
    if (!targetId) return;

    onUpdateStory((s) =>
      addChoice(s, {
        id: uid('choice'),
        scene_id: selectedScene.id,
        label: newChoiceLabel.trim() || '次へ進む',
        target_type: newChoiceTargetType,
        target_id: targetId,
      })
    );
    setNewChoiceLabel('');
  };

  const handleCreateEnding = () => {
    const newId = uid('end');
    onUpdateStory((s) =>
      upsertEnding(s, {
        id: newId,
        title: `エンディング ${s.endings.length + 1}`,
        summary: 'エンディングの説明を入力してください。',
        route_id: `route_${s.endings.length + 1}`,
        blocks: [
          {
            id: uid('blk'),
            type: 'narration',
            order: 0,
            text: '物語はここで幕を下ろした。',
          },
        ],
      })
    );
    setSelectedNodeId(newId);
    setInspectorTab('node');
  };

  const handleAddSceneNode = () => {
    const firstChapter = story.chapters[0];
    if (!firstChapter) return;
    const newId = uid('scene');
    onUpdateStory((s) => addAnyScene(s, firstChapter.id, newId, `シーン ${allScenes.length + 1}`) as AxralStoryV2);
    setSelectedNodeId(newId);
    setInspectorTab('node');
  };

  const handleCreateFlag = () => {
    const cleanName = newFlagName.trim();
    if (!cleanName) return;
    const cleanId =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '') || uid('flag');
    const finalId = story.flags.some((f) => f.id === cleanId) ? uid('flag') : cleanId;
    const initialVal: FlagValue =
      newFlagType === 'boolean'
        ? newFlagInit === 'true'
        : newFlagType === 'number'
        ? Number(newFlagInit) || 0
        : newFlagType === 'string_list'
        ? []
        : newFlagInit;

    onUpdateStory((s) =>
      upsertFlag(s, {
        id: finalId,
        name: cleanName,
        type: newFlagType,
        initial_value: initialVal,
        scope: 'session',
      })
    );
    setNewFlagName('');
    setNewFlagInit(newFlagType === 'boolean' ? 'false' : '');
  };

  return (
    <div className="flex flex-1 flex-col xl:flex-row min-h-0 overflow-hidden bg-[#0D0F13]">
      {/* Left/Center Interactive Graph Canvas */}
      <div className="flex-1 flex flex-col min-w-0 min-h-[260px]">
        {/* Top Graph Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 border-b border-[#2B2E36] bg-[#16181D] px-2.5 sm:px-3 py-1.5 sm:py-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ノード検索..."
                className="w-28 sm:w-36 xl:w-40 rounded border border-[#343842] bg-[#1D2027] pl-7 pr-2 py-1 text-xs text-gray-200 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {story.chapters.length > 1 && (
              <div className="flex items-center gap-1">
                {story.chapters.map((ch, idx) => {
                  const collapsed = collapsedChapterIds.has(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() =>
                        setCollapsedChapterIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(ch.id)) next.delete(ch.id);
                          else next.add(ch.id);
                          return next;
                        })
                      }
                      className={`px-2 py-1 rounded border text-[11px] whitespace-nowrap transition-colors ${
                        collapsed
                          ? 'border-[#2B2E36] bg-[#14161B] text-gray-500'
                          : 'border-[#343842] bg-[#1D2027] text-gray-200 hover:border-indigo-500'
                      }`}
                      title={`章「${ch.title}」の表示切替`}
                    >
                      <Layers className="w-3 h-3 inline mr-1 text-indigo-400" />
                      {idx + 1}章
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={handleAutoLayout}
              className="flex items-center gap-1 rounded border border-[#343842] bg-[#1D2027] px-2.5 py-1 text-xs text-gray-200 hover:bg-[#262A34] whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5 text-indigo-400" />
              <span>自動整列</span>
            </button>
            <button
              type="button"
              onClick={handleFitView}
              className="flex items-center gap-1 rounded border border-[#343842] bg-[#1D2027] px-2.5 py-1 text-xs text-gray-200 hover:bg-[#262A34] whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5 text-gray-400" />
              <span>全体表示</span>
            </button>

            <div className="flex items-center rounded border border-[#343842] bg-[#1D2027] p-0.5">
              <button
                type="button"
                onClick={() => setTransform((t) => ({ ...t, scale: Math.max(0.35, t.scale - 0.12) }))}
                className="p-1 text-gray-300 hover:text-white"
                title="縮小"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[11px] font-mono tabular-nums text-gray-400">
                {Math.round(transform.scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setTransform((t) => ({ ...t, scale: Math.min(1.6, t.scale + 0.12) }))}
                className="p-1 text-gray-300 hover:text-white"
                title="拡大"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleAddSceneNode}
              className="flex items-center gap-1 rounded border border-[#343842] bg-[#1D2027] px-2.5 py-1 text-xs text-gray-200 hover:border-indigo-500 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-indigo-400" />
              <span>シーン追加</span>
            </button>
            <button
              type="button"
              onClick={handleCreateEnding}
              className="flex items-center gap-1 rounded border border-emerald-700/60 bg-emerald-950/50 px-2.5 py-1 text-xs text-emerald-200 hover:bg-emerald-900/60 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              <span>エンディング追加</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInspectorTab('flags');
                setShowMobileInspector(true);
              }}
              className="flex items-center gap-1 rounded border border-[#343842] bg-[#1D2027] px-2.5 py-1 text-xs text-amber-200 hover:border-amber-500 whitespace-nowrap tabular-nums"
            >
              <Flag className="w-3.5 h-3.5 text-amber-400" />
              <span>フラグ ({story.flags.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMobileInspector((v) => !v)}
              className={`xl:hidden flex items-center gap-1 rounded border px-2.5 py-1 text-xs whitespace-nowrap ${
                showMobileInspector
                  ? 'border-indigo-500 bg-indigo-950/70 text-indigo-200'
                  : 'border-[#343842] bg-[#1D2027] text-gray-200'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{showMobileInspector ? '詳細を閉じる' : '詳細・分岐編集'}</span>
            </button>
            {story.entry_scene_id && (
              <button
                type="button"
                onClick={() => onPlayFromScene(story.entry_scene_id!)}
                className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>プレビュー再生</span>
              </button>
            )}
          </div>
        </div>

        {/* Canvas Viewport */}
        <div
          ref={containerRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={(e) => {
            const delta = e.deltaY < 0 ? 0.08 : -0.08;
            setTransform((t) => ({
              ...t,
              scale: Math.min(1.6, Math.max(0.35, t.scale + delta)),
            }));
          }}
          className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing select-none"
          style={{
            backgroundImage: 'radial-gradient(rgba(148,163,184,0.14) 1px, transparent 1px)',
            backgroundSize: `${24 * transform.scale}px ${24 * transform.scale}px`,
            backgroundPosition: `${transform.x}px ${transform.y}px`,
          }}
        >
          <div
            style={{
              transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
              transformOrigin: '0 0',
            }}
            className="absolute inset-0"
          >
            {/* Directed Choice Edges */}
            <svg className="overflow-visible absolute inset-0 pointer-events-none" width="4000" height="4000">
              <defs>
                <marker id="scenario-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8 Z" fill="#6366f1" />
                </marker>
                <marker id="scenario-arrow-broken" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8 Z" fill="#dc2626" />
                </marker>
              </defs>
              {story.choices.map((ch) => {
                if (!visibleNodeSet.has(ch.scene_id) || !visibleNodeSet.has(ch.target_id)) return null;
                const src = nodePositions[ch.scene_id];
                const dst = nodePositions[ch.target_id];
                if (!src || !dst) return null;

                const sx = src.x + NODE_WIDTH;
                const sy = src.y + NODE_HEIGHT / 2 + (ch.order - 0.5) * 14;
                const dx = dst.x;
                const dy = dst.y + NODE_HEIGHT / 2;
                const cx = Math.max(60, Math.abs(dx - sx) * 0.45);
                const pathD = `M ${sx} ${sy} C ${sx + cx} ${sy}, ${dx - cx} ${dy}, ${dx} ${dy}`;
                const midX = (sx + dx) / 2;
                const midY = (sy + dy) / 2;
                const targetMissing =
                  ch.target_type === 'scene'
                    ? !allScenes.some((s) => s.id === ch.target_id)
                    : !story.endings.some((e) => e.id === ch.target_id);

                return (
                  <g key={ch.id}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={targetMissing ? '#dc2626' : ch.condition ? '#d97706' : '#6366f1'}
                      strokeWidth={2}
                      strokeDasharray={ch.condition ? '6 4' : undefined}
                      markerEnd={targetMissing ? 'url(#scenario-arrow-broken)' : 'url(#scenario-arrow)'}
                    />
                    <g transform={`translate(${midX}, ${midY})`}>
                      <rect
                        x={-68}
                        y={-11}
                        width={136}
                        height={22}
                        rx={4}
                        fill="#16181D"
                        stroke={ch.condition ? '#d97706' : '#2B2E36'}
                      />
                      <text
                        x={0}
                        y={4}
                        textAnchor="middle"
                        fill="#e5e7eb"
                        fontSize={10}
                        fontFamily="Plus Jakarta Sans, sans-serif"
                      >
                        {(ch.condition ? '◆ ' : '') +
                          (ch.label.length > 14 ? ch.label.slice(0, 13) + '…' : ch.label)}
                      </text>
                    </g>
                  </g>
                );
              })}
            </svg>

            {/* Scene Nodes */}
            {visibleScenes.map((sc) => {
              const pos = nodePositions[sc.id] || { x: 100, y: 100 };
              const isEntry = story.entry_scene_id === sc.id;
              const isSelected = selectedNodeId === sc.id;
              const nodeIssues = issuesByNodeId.get(sc.id) ?? [];
              const hasError = nodeIssues.some((i) => i.severity === 'error');
              const hasWarn = nodeIssues.some((i) => i.severity === 'warning');
              const outCount = story.choices.filter((c) => c.scene_id === sc.id).length;

              return (
                <div
                  key={sc.id}
                  data-scenario-node={sc.id}
                  onPointerDown={(e) => {
                    handleNodePointerDown(e, sc.id);
                    setShowMobileInspector(true);
                  }}
                  onDoubleClick={() => onJumpToSceneEditor(sc.id)}
                  style={{
                    transform: `translate(${pos.x}px, ${pos.y}px)`,
                    width: NODE_WIDTH,
                    minHeight: NODE_HEIGHT,
                  }}
                  className={`absolute top-0 left-0 rounded-lg border p-3 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-indigo-500 bg-[#1B1F2A]'
                      : hasError
                      ? 'border-red-600/80 bg-[#1C1418]'
                      : isEntry
                      ? 'border-emerald-600/80 bg-[#141D1A]'
                      : 'border-[#2B2E36] bg-[#16181D] hover:border-[#434A5B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400">
                    <span className="truncate">
                      {isEntry ? 'START · ' : ''}第{sc.chapterIndex + 1}章
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {sc.blocks.length}BLK · {outCount}分岐
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white truncate">
                    {sc.title || '（無題のシーン）'}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                    {hasError ? (
                      <span className="flex items-center gap-1 text-red-400 truncate">
                        <AlertOctagon className="w-3 h-3 shrink-0" />
                        <span>{nodeIssues[0].title}</span>
                      </span>
                    ) : hasWarn ? (
                      <span className="flex items-center gap-1 text-amber-400 truncate">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>{nodeIssues[0].title}</span>
                      </span>
                    ) : (
                      <span className="text-gray-500 font-mono truncate">{sc.id}</span>
                    )}
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onJumpToSceneEditor(sc.id);
                      }}
                      className="text-indigo-300 hover:text-indigo-200 whitespace-nowrap shrink-0"
                      title="本文編集へ移動"
                    >
                      編集 →
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Ending Nodes */}
            {visibleEndings.map((end) => {
              const pos = nodePositions[end.id] || { x: 400, y: 300 };
              const isSelected = selectedNodeId === end.id;
              const nodeIssues = issuesByNodeId.get(end.id) ?? [];
              const hasWarn = nodeIssues.length > 0;

              return (
                <div
                  key={end.id}
                  data-scenario-node={end.id}
                  onPointerDown={(e) => {
                    handleNodePointerDown(e, end.id);
                    setShowMobileInspector(true);
                  }}
                  style={{
                    transform: `translate(${pos.x}px, ${pos.y}px)`,
                    width: NODE_WIDTH,
                    minHeight: NODE_HEIGHT,
                  }}
                  className={`absolute top-0 left-0 rounded-lg border p-3 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-emerald-400 bg-[#15241E]'
                      : 'border-emerald-700/60 bg-[#121A18] hover:border-emerald-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-300">
                    <span>ENDING</span>
                    <span className="font-mono tabular-nums">{end.route_id || end.id}</span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white truncate">{end.title}</div>
                  <div className="mt-1.5 text-[11px] text-gray-400 truncate">
                    {hasWarn ? (
                      <span className="text-amber-400 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>{nodeIssues[0].title}</span>
                      </span>
                    ) : (
                      end.summary || `${end.blocks.length} エピローグブロック`
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right / Bottom Scenario Inspector Panel */}
      <aside
        className={`${
          showMobileInspector ? 'flex' : 'hidden'
        } xl:flex w-full xl:w-96 max-h-[45dvh] xl:max-h-none border-t xl:border-t-0 xl:border-l border-[#2B2E36] bg-[#14161B] flex-col shrink-0 min-h-0`}
      >
        <div className="flex items-center border-b border-[#2B2E36] bg-[#16181D] p-1 shrink-0 gap-1">
          <button
            type="button"
            onClick={() => setInspectorTab('node')}
            className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors ${
              inspectorTab === 'node' ? 'bg-[#252934] text-white' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            選択ノード
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab('flags')}
            className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors tabular-nums ${
              inspectorTab === 'flags' ? 'bg-[#252934] text-white' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            フラグ ({story.flags.length})
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab('endings')}
            className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors tabular-nums ${
              inspectorTab === 'endings' ? 'bg-[#252934] text-white' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            結末 ({story.endings.length})
          </button>
          <button
            type="button"
            onClick={() => setShowMobileInspector(false)}
            className="xl:hidden p-1.5 rounded text-gray-400 hover:text-white hover:bg-[#252934] shrink-0"
            title="詳細パネルを閉じる"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
          {/* TAB 1: Selected Scene or Ending Inspector */}
          {inspectorTab === 'node' && selectedScene && (
            <div className="space-y-4">
              <div className="space-y-2 pb-3 border-b border-[#2B2E36]">
                <div className="text-[11px] text-gray-400 font-mono">
                  SCENE · {selectedScene.id}
                </div>
                <div className="text-sm font-bold text-white">{selectedScene.title}</div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onUpdateStory((s) => setEntryScene(s, selectedScene.id))}
                    className={`px-2.5 py-1 rounded border text-[11px] font-medium whitespace-nowrap ${
                      story.entry_scene_id === selectedScene.id
                        ? 'border-emerald-600 bg-emerald-950/60 text-emerald-200'
                        : 'border-[#343842] bg-[#1D2027] text-gray-200 hover:border-emerald-500'
                    }`}
                  >
                    {story.entry_scene_id === selectedScene.id ? '開始シーンに設定中' : '開始シーンに設定'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToSceneEditor(selectedScene.id)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded border border-[#343842] bg-[#1D2027] text-[11px] text-indigo-200 hover:border-indigo-500 whitespace-nowrap"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>本文編集</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlayFromScene(selectedScene.id)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500 whitespace-nowrap"
                  >
                    <Play className="w-3 h-3" />
                    <span>ここから再生</span>
                  </button>
                </div>
              </div>

              {/* Outgoing Choices */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-gray-200 flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5 text-indigo-400" />
                    <span>このシーンからの選択肢 ({selectedSceneChoices.length})</span>
                  </span>
                </div>

                {selectedSceneChoices.map((ch) => (
                  <ChoiceEditorCard
                    key={ch.id}
                    choice={ch}
                    scenes={allScenes}
                    endings={story.endings}
                    flags={story.flags}
                    onChange={(changes) =>
                      onUpdateStory((s) => updateChoice(s, ch.id, changes))
                    }
                    onDelete={() => onUpdateStory((s) => deleteChoice(s, ch.id))}
                  />
                ))}

                {/* Add Choice Form */}
                <div className="rounded-lg border border-dashed border-[#343842] bg-[#16181D] p-2.5 space-y-2">
                  <div className="text-[11px] font-semibold text-gray-300">新しい選択肢を追加</div>
                  <input
                    type="text"
                    value={newChoiceLabel}
                    onChange={(e) => setNewChoiceLabel(e.target.value)}
                    placeholder="選択肢のラベル（例: 扉を開ける）"
                    className="w-full rounded border border-[#343842] bg-[#111317] px-2 py-1 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                  <div className="grid grid-cols-3 gap-1.5">
                    <select
                      value={newChoiceTargetType}
                      onChange={(e) => {
                        setNewChoiceTargetType(e.target.value as 'scene' | 'ending');
                        setNewChoiceTargetId('');
                      }}
                      className="rounded border border-[#343842] bg-[#111317] px-1.5 py-1 text-xs text-gray-200"
                    >
                      <option value="scene">シーンへ</option>
                      <option value="ending">結末へ</option>
                    </select>
                    <select
                      value={newChoiceTargetId}
                      onChange={(e) => setNewChoiceTargetId(e.target.value)}
                      className="col-span-2 rounded border border-[#343842] bg-[#111317] px-1.5 py-1 text-xs text-gray-200"
                    >
                      <option value="">遷移先を選択...</option>
                      {newChoiceTargetType === 'scene'
                        ? allScenes.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.title}
                            </option>
                          ))
                        : story.endings.map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.title}
                            </option>
                          ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleCreateChoice}
                    className="w-full flex items-center justify-center gap-1 rounded bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>選択肢を追加</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {inspectorTab === 'node' && selectedEnding && (
            <EndingEditorCard
              ending={selectedEnding}
              onSave={(updated) => onUpdateStory((s) => upsertEnding(s, updated))}
              onDelete={() => {
                onUpdateStory((s) => deleteEnding(s, selectedEnding.id));
                setSelectedNodeId(allScenes[0]?.id ?? null);
              }}
            />
          )}

          {inspectorTab === 'node' && !selectedScene && !selectedEnding && (
            <div className="py-8 text-center text-gray-500">
              キャンバス上のシーンまたはエンディングをクリックして選択してください。
            </div>
          )}

          {/* TAB 2: Flags & Variables */}
          {inspectorTab === 'flags' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-[#2B2E36] bg-[#16181D] p-3 space-y-2">
                <div className="font-semibold text-white">新規フラグ・変数を定義</div>
                <input
                  type="text"
                  value={newFlagName}
                  onChange={(e) => setNewFlagName(e.target.value)}
                  placeholder="変数名（例: 信頼度 / 鍵の所持）"
                  className="w-full rounded border border-[#343842] bg-[#111317] px-2 py-1 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={newFlagType}
                    onChange={(e) => {
                      const t = e.target.value as StoryFlagType;
                      setNewFlagType(t);
                      setNewFlagInit(t === 'boolean' ? 'false' : t === 'number' ? '0' : '');
                    }}
                    className="rounded border border-[#343842] bg-[#111317] px-2 py-1 text-xs text-gray-200"
                  >
                    {FLAG_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  {newFlagType === 'boolean' ? (
                    <select
                      value={newFlagInit}
                      onChange={(e) => setNewFlagInit(e.target.value)}
                      className="rounded border border-[#343842] bg-[#111317] px-2 py-1 text-xs text-gray-200"
                    >
                      <option value="false">初期値: false</option>
                      <option value="true">初期値: true</option>
                    </select>
                  ) : newFlagType === 'string_list' ? (
                    <div className="px-2 py-1 text-[11px] text-gray-400">初期値: []</div>
                  ) : (
                    <input
                      type={newFlagType === 'number' ? 'number' : 'text'}
                      value={newFlagInit}
                      onChange={(e) => setNewFlagInit(e.target.value)}
                      placeholder="初期値"
                      className="rounded border border-[#343842] bg-[#111317] px-2 py-1 text-xs text-white font-mono"
                    />
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleCreateFlag}
                  className="w-full rounded bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  ＋ フラグを追加
                </button>
              </div>

              {story.flags.length === 0 ? (
                <div className="py-6 text-center text-gray-500">
                  まだフラグが定義されていません。
                </div>
              ) : (
                story.flags.map((flag) => (
                  <div
                    key={flag.id}
                    className="rounded-lg border border-[#2B2E36] bg-[#16181D] p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">{flag.name}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateStory((s) => deleteFlag(s, flag.id))}
                        className="p-1 text-gray-400 hover:text-red-400"
                        title="削除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] text-gray-400 font-mono tabular-nums">
                      {flag.id} · {flag.type} · 初期値: {JSON.stringify(flag.initial_value)}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: Endings List */}
          {inspectorTab === 'endings' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleCreateEnding}
                className="w-full flex items-center justify-center gap-1 rounded bg-emerald-700 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新しいエンディングを作成</span>
              </button>
              {story.endings.map((end) => (
                <div
                  key={end.id}
                  onClick={() => {
                    setSelectedNodeId(end.id);
                    setInspectorTab('node');
                  }}
                  className="rounded-lg border border-[#2B2E36] bg-[#16181D] p-2.5 cursor-pointer hover:border-emerald-500 space-y-1"
                >
                  <div className="font-semibold text-white">{end.title}</div>
                  <div className="text-[11px] text-gray-400 font-mono">
                    {end.route_id || end.id} · {end.blocks.length}ブロック
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

interface ChoiceEditorCardProps {
  choice: StoryChoice;
  scenes: Array<{ id: string; title: string }>;
  endings: StoryEnding[];
  flags: StoryFlag[];
  onChange: (changes: Partial<Omit<StoryChoice, 'id' | 'order'>>) => void;
  onDelete: () => void;
}

const ChoiceEditorCard: React.FC<ChoiceEditorCardProps> = ({
  choice,
  scenes,
  endings,
  flags,
  onChange,
  onDelete,
}) => {
  const [expanded, setExpanded] = useState(false);

  const singleCond: { op: ConditionComparisonOp; flag_id: string; value: FlagPrimitive } | null =
    choice.condition &&
    'flag_id' in choice.condition &&
    CONDITION_COMPARISON_OPS.includes(choice.condition.op as ConditionComparisonOp)
      ? (choice.condition as { op: ConditionComparisonOp; flag_id: string; value: FlagPrimitive })
      : null;

  const setSimpleCondition = (flagId: string, op: ConditionComparisonOp, rawVal: string) => {
    if (!flagId) {
      onChange({ condition: undefined });
      return;
    }
    const def = flags.find((f) => f.id === flagId);
    onChange({
      condition: {
        op,
        flag_id: flagId,
        value: parseLiteralForFlag(rawVal, def?.type),
      },
    });
  };

  return (
    <div className="rounded-lg border border-[#2B2E36] bg-[#16181D] p-2.5 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <input
          type="text"
          value={choice.label}
          onChange={(e) => onChange({ label: e.target.value })}
          className="flex-1 rounded border border-[#343842] bg-[#111317] px-2 py-1 text-xs font-medium text-white focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={onDelete}
          className="p-1 text-gray-400 hover:text-red-400 shrink-0"
          title="選択肢を削除"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <select
          value={choice.target_type}
          onChange={(e) => {
            const tt = e.target.value as 'scene' | 'ending';
            const fallback = tt === 'scene' ? scenes[0]?.id || '' : endings[0]?.id || '';
            onChange({ target_type: tt, target_id: fallback });
          }}
          className="rounded border border-[#343842] bg-[#111317] px-1.5 py-1 text-[11px] text-gray-200"
        >
          <option value="scene">シーン</option>
          <option value="ending">結末</option>
        </select>
        <select
          value={choice.target_id}
          onChange={(e) => onChange({ target_id: e.target.value })}
          className="col-span-2 rounded border border-[#343842] bg-[#111317] px-1.5 py-1 text-[11px] text-gray-200"
        >
          {choice.target_type === 'scene'
            ? scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))
            : endings.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
        </select>
      </div>

      <div className="flex items-center justify-between text-[11px] text-gray-400">
        <span>
          {choice.condition ? '条件あり' : '無条件'} · Effect {(choice.effects ?? []).length}件
        </span>
        <button
          type="button"
          onClick={() => setExpanded((p) => !p)}
          className="text-indigo-300 hover:text-indigo-200"
        >
          {expanded ? '条件/Effectを閉じる' : '条件・Effectを設定'}
        </button>
      </div>

      {expanded && (
        <div className="pt-2 border-t border-[#2B2E36] space-y-2.5">
          {/* Condition Builder */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-amber-300">表示条件</div>
            {flags.length === 0 ? (
              <div className="text-[11px] text-gray-500">先にフラグタブで変数を定義してください。</div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-1">
                  <select
                    value={singleCond?.flag_id ?? ''}
                    onChange={(e) => {
                      const fId = e.target.value;
                      if (!fId) {
                        onChange({ condition: undefined });
                      } else {
                        const def = flags.find((f) => f.id === fId);
                        const init = def?.type === 'boolean' ? 'true' : def?.type === 'number' ? '1' : '';
                        setSimpleCondition(fId, 'eq', init);
                      }
                    }}
                    className="rounded border border-[#343842] bg-[#111317] px-1.5 py-1 text-[11px] text-gray-200"
                  >
                    <option value="">無条件</option>
                    {flags.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  {singleCond && (
                    <>
                      <select
                        value={singleCond.op}
                        onChange={(e) =>
                          setSimpleCondition(
                            singleCond.flag_id,
                            e.target.value as ConditionComparisonOp,
                            String(singleCond.value)
                          )
                        }
                        className="rounded border border-[#343842] bg-[#111317] px-1.5 py-1 text-[11px] text-gray-200 font-mono"
                      >
                        {CONDITION_COMPARISON_OPS.map((op) => (
                          <option key={op} value={op}>
                            {op}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={String(singleCond.value)}
                        onChange={(e) =>
                          setSimpleCondition(singleCond.flag_id, singleCond.op, e.target.value)
                        }
                        className="rounded border border-[#343842] bg-[#111317] px-1.5 py-1 text-[11px] text-white font-mono"
                      />
                    </>
                  )}
                </div>
                {choice.condition && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={choice.disabled_behavior ?? 'hide'}
                      onChange={(e) =>
                        onChange({ disabled_behavior: e.target.value as 'hide' | 'disable' })
                      }
                      className="rounded border border-[#343842] bg-[#111317] px-1.5 py-1 text-[11px] text-gray-200"
                    >
                      <option value="hide">条件未達時は非表示</option>
                      <option value="disable">無効状態で表示</option>
                    </select>
                    <input
                      type="text"
                      value={choice.disabled_reason ?? ''}
                      onChange={(e) => onChange({ disabled_reason: e.target.value || undefined })}
                      placeholder="無効時の理由文"
                      className="rounded border border-[#343842] bg-[#111317] px-1.5 py-1 text-[11px] text-white"
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* Effects Builder */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-emerald-300">選択時のEffect</span>
              {flags.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const f = flags[0];
                    const nextEff: EffectOp =
                      f.type === 'number'
                        ? { op: 'increment', flag_id: f.id, amount: 1 }
                        : f.type === 'string_list'
                        ? { op: 'append', flag_id: f.id, value: 'item' }
                        : { op: 'set', flag_id: f.id, value: f.type === 'boolean' ? true : '' };
                    onChange({ effects: [...(choice.effects ?? []), nextEff] });
                  }}
                  className="text-[11px] text-emerald-300 hover:text-emerald-200"
                >
                  ＋ Effect追加
                </button>
              )}
            </div>

            {(choice.effects ?? []).map((eff, idx) => (
              <div key={idx} className="grid grid-cols-4 gap-1 items-center">
                <select
                  value={eff.flag_id}
                  onChange={(e) => {
                    const next = [...(choice.effects ?? [])];
                    next[idx] = { ...eff, flag_id: e.target.value } as EffectOp;
                    onChange({ effects: next });
                  }}
                  className="rounded border border-[#343842] bg-[#111317] px-1 py-1 text-[11px] text-gray-200"
                >
                  {flags.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <select
                  value={eff.op}
                  onChange={(e) => {
                    const op = e.target.value as EffectOp['op'];
                    const next = [...(choice.effects ?? [])];
                    if (op === 'increment') {
                      next[idx] = { op: 'increment', flag_id: eff.flag_id, amount: 1 };
                    } else if (op === 'append') {
                      next[idx] = { op: 'append', flag_id: eff.flag_id, value: '' };
                    } else if (op === 'clear') {
                      next[idx] = { op: 'clear', flag_id: eff.flag_id };
                    } else {
                      const def = flags.find((f) => f.id === eff.flag_id);
                      next[idx] = {
                        op: 'set',
                        flag_id: eff.flag_id,
                        value: def?.type === 'boolean' ? true : def?.type === 'number' ? 1 : '',
                      };
                    }
                    onChange({ effects: next });
                  }}
                  className="rounded border border-[#343842] bg-[#111317] px-1 py-1 text-[11px] text-gray-200 font-mono"
                >
                  <option value="set">set</option>
                  <option value="increment">inc</option>
                  <option value="append">append</option>
                  <option value="clear">clear</option>
                </select>
                {eff.op !== 'clear' ? (
                  <input
                    type="text"
                    value={String(eff.op === 'increment' ? eff.amount : eff.value)}
                    onChange={(e) => {
                      const next = [...(choice.effects ?? [])];
                      const def = flags.find((f) => f.id === eff.flag_id);
                      if (eff.op === 'increment') {
                        next[idx] = { op: 'increment', flag_id: eff.flag_id, amount: Number(e.target.value) || 0 };
                      } else if (eff.op === 'append') {
                        next[idx] = { op: 'append', flag_id: eff.flag_id, value: e.target.value };
                      } else {
                        next[idx] = {
                          op: 'set',
                          flag_id: eff.flag_id,
                          value: parseLiteralForFlag(e.target.value, def?.type),
                        };
                      }
                      onChange({ effects: next });
                    }}
                    className="rounded border border-[#343842] bg-[#111317] px-1 py-1 text-[11px] text-white font-mono"
                  />
                ) : (
                  <span className="text-[10px] text-gray-500 text-center">初期値へ</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = (choice.effects ?? []).filter((_, i) => i !== idx);
                    onChange({ effects: next.length ? next : undefined });
                  }}
                  className="p-1 text-gray-400 hover:text-red-400 justify-self-end"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface EndingEditorCardProps {
  ending: StoryEnding;
  onSave: (ending: StoryEnding) => void;
  onDelete: () => void;
}

const EndingEditorCard: React.FC<EndingEditorCardProps> = ({ ending, onSave, onDelete }) => {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between border-b border-[#2B2E36] pb-2">
        <span className="font-mono text-[11px] text-emerald-300">ENDING · {ending.id}</span>
        <button
          type="button"
          onClick={onDelete}
          className="text-red-400 hover:text-red-300 text-[11px] flex items-center gap-1"
        >
          <Trash2 className="w-3 h-3" />
          <span>削除</span>
        </button>
      </div>
      <div className="space-y-1.5">
        <label className="block text-[11px] text-gray-400">タイトル</label>
        <input
          type="text"
          value={ending.title}
          onChange={(e) => onSave({ ...ending, title: e.target.value })}
          className="w-full rounded border border-[#343842] bg-[#111317] px-2 py-1.5 text-xs text-white"
        />
      </div>
      <div className="space-y-1.5">
        <label className="block text-[11px] text-gray-400">ルート識別子 (route_id)</label>
        <input
          type="text"
          value={ending.route_id ?? ''}
          onChange={(e) => onSave({ ...ending, route_id: e.target.value || undefined })}
          className="w-full rounded border border-[#343842] bg-[#111317] px-2 py-1.5 text-xs text-white font-mono"
        />
      </div>
      <div className="space-y-1.5">
        <label className="block text-[11px] text-gray-400">サマリー</label>
        <textarea
          rows={2}
          value={ending.summary ?? ''}
          onChange={(e) => onSave({ ...ending, summary: e.target.value || undefined })}
          className="w-full rounded border border-[#343842] bg-[#111317] px-2 py-1.5 text-xs text-white"
        />
      </div>
      <div className="space-y-2 pt-2 border-t border-[#2B2E36]">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-gray-200">エピローグ本文 ({ending.blocks.length})</span>
          <button
            type="button"
            onClick={() =>
              onSave({
                ...ending,
                blocks: [
                  ...ending.blocks,
                  {
                    id: uid('endblk'),
                    type: 'narration',
                    order: ending.blocks.length,
                    text: '',
                  },
                ],
              })
            }
            className="text-emerald-300 hover:text-emerald-200 text-[11px]"
          >
            ＋ 本文追加
          </button>
        </div>
        {ending.blocks.map((blk, idx) => (
          <div key={blk.id} className="space-y-1">
            <textarea
              rows={3}
              value={blk.text}
              onChange={(e) => {
                const next = ending.blocks.map((b, i) =>
                  i === idx ? { ...b, text: e.target.value } : b
                );
                onSave({ ...ending, blocks: next });
              }}
              placeholder="エンディングのナレーション・台詞..."
              className="w-full rounded border border-[#343842] bg-[#111317] p-2 text-xs text-white"
            />
          </div>
        ))}
      </div>
    </div>
  );
};
