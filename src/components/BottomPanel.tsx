import React, { useEffect, useMemo, useState } from 'react';
import { Event, triggersSnapshot } from '../core/events';
import { LintIssue } from '../core/linter';
import type {
  ContradictionDiagnostic,
  ContradictionDomain,
  QuickFixAction,
} from '../core/contradiction-compiler';
import { LAYER_HIERARCHY } from '../core/models';
import { getLayerColor } from '../core/layers';
import { 
  Clock, 
  ShieldAlert, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  AlertTriangle, 
  AlertOctagon,
  Info,
  ChevronUp,
  ChevronDown,
  Layers,
  Network,
  EyeOff,
  Zap
} from 'lucide-react';

interface BottomPanelProps {
  // Timeline props
  timelineMode: boolean;
  onToggleTimelineMode: (enabled: boolean) => void;
  timestamp: number;
  onTimestampChange: (ts: number) => void;
  events: Event[];
  onAddEvent: () => void;
  onDeleteEvent: (eventId: string) => void;
  selectedEventId: string | null;
  onSelectEventId: (eventId: string | null) => void;
  changeSummary: string;
  visibleLayers: Set<string>;
  onToggleLayer: (layer: string) => void;
  allLayers?: string[];
  entityCountByLayer?: Record<string, number>;
  onAddCustomLayer?: (layer: string) => void;

  // Linter & Compiler props
  lintIssues: LintIssue[];
  diagnostics?: ContradictionDiagnostic[];
  countsByDomain?: Record<ContradictionDomain, number>;
  onJumpToLine: (line: number) => void;
  onJumpToStoryScene?: (sceneId: string) => void;
  onApplyQuickFix?: (fix: QuickFixAction) => void;
  onOpenImpactMap?: (diagnosticId?: string | null) => void;
  onOpenKnowledgeModal?: () => void;
  mobileFullHeight?: boolean;
}

const DOMAIN_TABS: { id: 'all' | ContradictionDomain; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'logic_temporal', label: '論理・時系列' },
  { id: 'spatial_layer', label: '空間・レイヤー' },
  { id: 'prose_attribute', label: '本文・属性' },
  { id: 'epistemic_pov', label: '視点・秘密' },
];

const DOMAIN_LABEL_MAP: Record<ContradictionDomain, string> = {
  logic_temporal: '論理・時系列',
  spatial_layer: '空間・レイヤー',
  prose_attribute: '本文・属性',
  epistemic_pov: '視点・秘密',
};

export const BottomPanel: React.FC<BottomPanelProps> = ({
  timelineMode,
  onToggleTimelineMode,
  timestamp,
  onTimestampChange,
  events,
  onAddEvent,
  onDeleteEvent,
  selectedEventId,
  onSelectEventId,
  changeSummary,
  visibleLayers,
  onToggleLayer,
  allLayers,
  entityCountByLayer,
  lintIssues,
  diagnostics,
  countsByDomain,
  onJumpToLine,
  onJumpToStoryScene,
  onApplyQuickFix,
  onOpenImpactMap,
  onOpenKnowledgeModal,
  mobileFullHeight = false,
}) => {
  const [activeTab, setActiveTab] = useState<'layers' | 'timeline' | 'linter'>('layers');
  const [domainFilter, setDomainFilter] = useState<'all' | ContradictionDomain>('all');
  const [isCollapsed, setIsCollapsed] = useState(false);

  const effectiveCollapsed = mobileFullHeight ? false : isCollapsed;

  // Expand the Timeline slider around all registered Event timestamps.
  const timelineRange = useMemo(() => {
    const timestamps = events
      .map((event) => event.timestamp)
      .filter((value) => Number.isFinite(value));

    if (timestamps.length === 0) {
      return { min: -50, max: 50 };
    }

    const minTimestamp = Math.min(...timestamps);
    const maxTimestamp = Math.max(...timestamps);
    const margin = Math.max(10, Math.floor((maxTimestamp - minTimestamp) / 4) || 10);
    return { min: minTimestamp - margin, max: maxTimestamp + margin };
  }, [events]);

  const boundedTimestamp = Math.min(
    timelineRange.max,
    Math.max(timelineRange.min, timestamp)
  );

  useEffect(() => {
    if (timestamp !== boundedTimestamp) onTimestampChange(boundedTimestamp);
  }, [timestamp, boundedTimestamp, onTimestampChange]);

  const effectiveDiagnostics: ContradictionDiagnostic[] = diagnostics ?? lintIssues.map((li, idx) =>
    li.diagnostic ?? {
      id: `legacy_${idx}`,
      code: li.code,
      domain: 'logic_temporal',
      severity: li.severity === 'warning' ? 'warning' : 'info',
      title: li.code,
      message: li.message,
      line: li.line ?? null,
      sourceKind: 'codex',
      involvedEntityIds: [],
      involvedEntityNames: [],
      blastRadius: {
        entityIds: [],
        entityNames: [],
        relationIds: [],
        relationLabels: [],
        eventIds: [],
        eventLabels: [],
        storyTargets: [],
        totalImpactedCount: 0,
      },
      quickFixes: [],
    }
  );

  const filteredDiagnostics = domainFilter === 'all'
    ? effectiveDiagnostics
    : effectiveDiagnostics.filter(d => d.domain === domainFilter);

  const issueCount = effectiveDiagnostics.length;
  const criticalCount = effectiveDiagnostics.filter(d => d.severity === 'error' || d.severity === 'warning').length;

  return (
    <div className={`bg-[#181B20] border-t border-[#2B2E36] flex flex-col z-20 ${mobileFullHeight ? 'h-full border-t-0' : ''}`}>
      {/* Tab Bar / Header */}
      <div className="min-h-[38px] px-2 lg:px-3 bg-[#15171C] border-b border-[#2B2E36] flex items-center justify-between gap-2 text-xs select-none shrink-0">
        <div className="flex items-center space-x-1 overflow-x-auto no-scrollbar min-w-0 flex-1">
          {/* Layer Tab Button */}
          <button
            id={mobileFullHeight ? 'mobile-tab-layers' : 'tab-layers'}
            onClick={() => { setActiveTab('layers'); setIsCollapsed(false); }}
            className={`px-2.5 lg:px-3 py-2 lg:py-1.5 rounded-t font-medium flex items-center space-x-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'layers' && !effectiveCollapsed
                ? 'bg-[#181B20] text-emerald-400 border-t-2 border-emerald-500'
                : 'text-gray-400 hover:text-gray-200 hover:bg-[#1E222A]'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            <span className="xl:hidden">レイヤー</span>
            <span className="hidden xl:inline">所属レイヤー (Phase 1, §13)</span>
          </button>

          {/* Timeline Tab Button */}
          <button
            id={mobileFullHeight ? 'mobile-tab-timeline' : 'tab-timeline'}
            onClick={() => { setActiveTab('timeline'); setIsCollapsed(false); }}
            className={`px-2.5 lg:px-3 py-2 lg:py-1.5 rounded-t font-medium flex items-center space-x-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'timeline' && !effectiveCollapsed
                ? 'bg-[#181B20] text-sky-400 border-t-2 border-sky-500'
                : 'text-gray-400 hover:text-gray-200 hover:bg-[#1E222A]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span className="xl:hidden">年表</span>
            <span className="hidden xl:inline">Timeline Lens (Phase 3, §14)</span>
            {timelineMode && (
              <span className="text-[10px] font-mono text-sky-300 tabular-nums">· t={timestamp}</span>
            )}
          </button>

          {/* Linter Tab Button */}
          <button
            id={mobileFullHeight ? 'mobile-tab-linter' : 'tab-linter'}
            onClick={() => { setActiveTab('linter'); setIsCollapsed(false); }}
            className={`px-2.5 lg:px-3 py-2 lg:py-1.5 rounded-t font-medium flex items-center space-x-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'linter' && !effectiveCollapsed
                ? 'bg-[#181B20] text-amber-400 border-t-2 border-amber-500'
                : 'text-gray-400 hover:text-gray-200 hover:bg-[#1E222A]'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span className="xl:hidden">矛盾検証</span>
            <span className="hidden xl:inline">Worldbuilding Linter (Phase 4, §15)</span>
            {issueCount > 0 && (
              <span className={`font-mono tabular-nums text-[11px] font-semibold ${
                criticalCount > 0 ? 'text-amber-300' : 'text-sky-300'
              }`}>
                · {issueCount}
              </span>
            )}
          </button>
        </div>

        {/* Right Toolbar Actions & Collapse toggle (Desktop lg+ inline) */}
        <div className="hidden lg:flex items-center space-x-2 shrink-0">
          {onOpenKnowledgeModal && (
            <button
              id="btn-open-knowledge-matrix"
              onClick={onOpenKnowledgeModal}
              className="px-2.5 py-1 rounded border border-[#2F3440] bg-[#1C2028] hover:bg-[#252A36] text-[11px] text-amber-300 flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition-colors"
              title="キャラクターごとの知識・秘密の習得状態を確認"
            >
              <EyeOff className="w-3 h-3" />
              <span>知識・秘密マトリクス</span>
            </button>
          )}
          {onOpenImpactMap && (
            <button
              id="btn-open-impact-map"
              onClick={() => onOpenImpactMap(null)}
              className="px-2.5 py-1 rounded border border-[#2F3440] bg-[#1C2028] hover:bg-[#252A36] text-[11px] text-cyan-300 flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition-colors"
              title="影響範囲マップとWhat-Ifシミュレータを開く"
            >
              <Network className="w-3 h-3" />
              <span>影響範囲マップ / What-If</span>
            </button>
          )}
          {!mobileFullHeight && (
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="p-1 text-gray-400 hover:text-gray-200 hover:bg-[#21252D] rounded transition-colors"
              title={isCollapsed ? "展開する" : "折りたたむ"}
            >
              {isCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Compact Quick Action Bar for Knowledge Matrix & Impact Map (< lg) */}
      {(onOpenKnowledgeModal || onOpenImpactMap) && (
        <div className="lg:hidden px-2.5 py-1.5 bg-[#14171D] border-b border-[#252932] flex items-center gap-2 shrink-0">
          {onOpenKnowledgeModal && (
            <button
              onClick={onOpenKnowledgeModal}
              className="flex-1 min-h-[36px] px-2.5 py-1 rounded border border-[#2F3440] bg-[#1C2028] text-[11px] text-amber-300 flex items-center justify-center space-x-1.5 whitespace-nowrap"
            >
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">知識・秘密マトリクス</span>
            </button>
          )}
          {onOpenImpactMap && (
            <button
              onClick={() => onOpenImpactMap(null)}
              className="flex-1 min-h-[36px] px-2.5 py-1 rounded border border-[#2F3440] bg-[#1C2028] text-[11px] text-cyan-300 flex items-center justify-center space-x-1.5 whitespace-nowrap"
            >
              <Network className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">影響マップ / What-If</span>
            </button>
          )}
        </div>
      )}

      {/* Tab Contents */}
      {!effectiveCollapsed && (
        <div className={`${mobileFullHeight ? 'flex-1 min-h-0' : 'h-52 xl:h-60'} p-3 overflow-y-auto`}>
          {activeTab === 'layers' && (
            <div className="h-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-gray-200">
              {(allLayers || LAYER_HIERARCHY).map(layer => {
                const checked = visibleLayers.has(layer);
                const color = getLayerColor(layer);
                const count = entityCountByLayer?.[layer] ?? 0;

                return (
                  <div
                    key={layer}
                    className={`rounded-lg border p-3 flex flex-col justify-between transition-colors ${
                      checked
                        ? 'border-opacity-80 bg-opacity-20'
                        : 'border-[#2A2E38] bg-[#14161B] opacity-60'
                    }`}
                    style={{
                      borderColor: checked ? color.hex : undefined,
                      backgroundColor: checked ? color.bgRgba : undefined
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center space-x-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: color.hex }}
                          />
                          <span className="font-bold text-sm text-white">{layer}</span>
                        </div>
                        <span className="font-mono tabular-nums text-xs text-gray-300">
                          {count} entities
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-400">
                        {checked ? 'グラフ・エディタに表示中' : '非表示フィルター適用中'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 mt-2 border-t border-[#2A2E38]">
                      <label className="flex items-center space-x-1.5 cursor-pointer text-[11px]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleLayer(layer)}
                          className="rounded bg-[#111317] border-gray-600 text-emerald-500 focus:ring-0"
                        />
                        <span>表示トグル</span>
                      </label>
                      <button
                        onClick={() => {
                          (allLayers || LAYER_HIERARCHY).forEach(l => {
                            if (l === layer && !visibleLayers.has(l)) onToggleLayer(l);
                            if (l !== layer && visibleLayers.has(l)) onToggleLayer(l);
                          });
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-[#232732] hover:bg-[#2e3444] text-gray-300"
                        title="このレイヤーのみ単独表示"
                      >
                        単独表示
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'timeline' && (
            <div className="h-full grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs text-gray-200">
              {/* Left Column: Timeline Scrubber & Summary */}
              <div className="space-y-2.5 bg-[#1C2028] p-3 rounded-lg border border-[#2F3440] flex flex-col">
                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 font-medium cursor-pointer">
                    <input
                      id="timeline-mode-checkbox"
                      type="checkbox"
                      checked={timelineMode}
                      onChange={(e) => onToggleTimelineMode(e.target.checked)}
                      className="rounded bg-[#14161B] border-gray-600 text-sky-500 focus:ring-0"
                    />
                    <span className={timelineMode ? 'text-sky-300' : 'text-gray-300'}>
                      Timeline State を表示する (Phase 3)
                    </span>
                  </label>
                  <span className="font-mono tabular-nums text-xs bg-[#14161B] px-2 py-0.5 rounded border border-[#2F3440] text-sky-400 font-bold">
                    t = {timestamp}
                  </span>
                </div>

                {/* Scrubber Slider */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-gray-400 font-mono tabular-nums">
                    <span>{timelineRange.min}</span>
                    <span>{Math.round((timelineRange.min + timelineRange.max) / 2)}</span>
                    <span>{timelineRange.max > 0 ? '+' + timelineRange.max : timelineRange.max}</span>
                  </div>
                  <input
                    id="timeline-scrubber-slider"
                    type="range"
                    min={timelineRange.min}
                    max={timelineRange.max}
                    step="1"
                    value={boundedTimestamp}
                    disabled={!timelineMode}
                    onChange={(e) => onTimestampChange(parseInt(e.target.value, 10))}
                    className="w-full accent-sky-500 bg-[#14161B] h-1.5 rounded-lg appearance-none cursor-pointer disabled:opacity-40"
                  />
                </div>

                {/* Change Summary */}
                <div className="flex-1 flex flex-col space-y-1 min-h-0">
                  <span className="text-[11px] text-gray-400 font-medium">Change Summary (Before → After, §14):</span>
                  <div className="flex-1 bg-[#14161B] border border-[#282C35] p-2 rounded text-[11px] font-mono text-gray-300 overflow-y-auto whitespace-pre-wrap">
                    {changeSummary || "この時点で発生するEventの変化がここに表示されます"}
                  </div>
                </div>
              </div>

              {/* Middle Column: Layer Slider */}
              <div className="bg-[#1C2028] p-3 rounded-lg border border-[#2F3440] flex flex-col space-y-2">
                <div className="flex items-center space-x-1.5 text-xs font-semibold text-gray-200">
                  <Layers className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Layer Slider (§13)</span>
                </div>
                <p className="text-[11px] text-gray-400">
                  グラフに表示する世界観レイヤーをフィルタリングします:
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {(allLayers || LAYER_HIERARCHY).map(layer => {
                    const checked = visibleLayers.has(layer);
                    return (
                      <label
                        key={layer}
                        className={`flex items-center space-x-2 p-2 rounded border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#181B22] border-emerald-800/60 text-emerald-300'
                            : 'bg-[#14161B] border-[#2A2E38] text-gray-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleLayer(layer)}
                          className="rounded bg-[#111317] border-gray-600 text-emerald-500 focus:ring-0"
                        />
                        <span className="font-mono text-xs">{layer}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Events List & Management */}
              <div className="bg-[#1C2028] p-3 rounded-lg border border-[#2F3440] flex flex-col space-y-2 min-h-0">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-gray-200">Registered Events</span>
                  <div className="flex items-center space-x-1.5">
                    <button
                      id="btn-add-event"
                      onClick={onAddEvent}
                      className="px-2 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded text-[11px] flex items-center space-x-1 transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Event...</span>
                    </button>
                    <button
                      id="btn-delete-event"
                      onClick={() => selectedEventId && onDeleteEvent(selectedEventId)}
                      disabled={!selectedEventId}
                      className="px-2 py-1 bg-[#2C303A] hover:bg-red-900/60 text-gray-300 hover:text-red-200 disabled:opacity-40 rounded text-[11px] flex items-center space-x-1 transition-colors whitespace-nowrap"
                      title="選択したEventを削除"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {/* Events scroll list */}
                <div className="flex-1 bg-[#14161B] border border-[#282C35] rounded overflow-y-auto p-1 space-y-1">
                  {events.length === 0 ? (
                    <div className="p-3 text-center text-gray-500 text-[11px]">
                      Eventが登録されていません
                    </div>
                  ) : (
                    events
                      .slice()
                      .sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id))
                      .map(ev => {
                        const isSelected = selectedEventId === ev.id;
                        return (
                          <div
                            key={ev.id}
                            onClick={() => onSelectEventId(isSelected ? null : ev.id)}
                            className={`p-1.5 rounded cursor-pointer text-[11px] font-mono tabular-nums flex items-center justify-between transition-colors ${
                              isSelected
                                ? 'bg-sky-950 border border-sky-700 text-sky-200'
                                : 'hover:bg-[#1E222A] text-gray-300'
                            }`}
                          >
                            <span className="truncate">t={ev.timestamp} [{ev.type}]</span>
                            {triggersSnapshot(ev) && (
                              <span className="text-amber-400 text-[10px] font-bold shrink-0">snapshot</span>
                            )}
                          </div>
                        );
                      })
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'linter' && (
            /* Upgraded 4-Domain Contradiction Compiler & Quick-Fix Console */
            <div className="h-full flex flex-col space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                {/* Domain Segmented Filter */}
                <div className="flex items-center space-x-1 bg-[#121418] border border-[#2B2E36] rounded-lg p-0.5 max-w-full overflow-x-auto no-scrollbar">
                  {DOMAIN_TABS.map(tab => {
                    const count = tab.id === 'all'
                      ? effectiveDiagnostics.length
                      : (countsByDomain?.[tab.id] ?? effectiveDiagnostics.filter(d => d.domain === tab.id).length);
                    const isActive = domainFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        onClick={() => setDomainFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition-colors ${
                          isActive
                            ? 'bg-[#252A36] text-white'
                            : 'text-gray-400 hover:text-gray-200'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className="font-mono tabular-nums text-[10px] text-gray-400">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="text-[11px] text-gray-400 hidden sm:block">
                  決定論4領域検証 · 行/シーンジャンプとワンクリック修正に対応
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#222630] bg-[#14161B] rounded-lg border border-[#282C35] min-h-[160px]">
                {filteredDiagnostics.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-emerald-400 space-x-2 text-xs font-medium p-6 text-center">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>この領域で矛盾は見つかりませんでした</span>
                  </div>
                ) : (
                  filteredDiagnostics.map(diag => {
                    const isError = diag.severity === 'error';
                    const isWarning = diag.severity === 'warning';
                    return (
                      <div
                        key={diag.id}
                        className="p-2.5 hover:bg-[#191C24] transition-colors flex flex-col gap-2 text-xs"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-3">
                          <div className="flex items-start space-x-2 min-w-0">
                            {isError ? (
                              <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                            ) : isWarning ? (
                              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                            ) : (
                              <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-400 font-mono tabular-nums">
                                <span className={isError ? 'text-rose-300 font-semibold' : isWarning ? 'text-amber-300 font-semibold' : 'text-sky-300 font-semibold'}>
                                  {diag.title}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{DOMAIN_LABEL_MAP[diag.domain]}</span>
                                <span aria-hidden="true">·</span>
                                <span>{diag.code}</span>
                                {diag.timestamp !== null && diag.timestamp !== undefined && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>t={diag.timestamp}</span>
                                  </>
                                )}
                                {diag.blastRadius.totalImpactedCount > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-cyan-300">
                                      波及 {diag.blastRadius.totalImpactedCount}箇所
                                    </span>
                                  </>
                                )}
                              </div>
                              <p className="text-xs text-gray-200 leading-relaxed break-words">{diag.message}</p>
                            </div>
                          </div>

                          {/* Navigation & Impact Buttons */}
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                            {diag.line && (
                              <button
                                onClick={() => onJumpToLine(diag.line!)}
                                className="px-2 py-1 rounded border border-[#2F3440] bg-[#1C2028] hover:bg-[#262B36] text-[10.5px] font-mono text-gray-300 whitespace-nowrap"
                              >
                                line {diag.line}
                              </button>
                            )}
                            {diag.sceneId && onJumpToStoryScene && (
                              <button
                                onClick={() => onJumpToStoryScene(diag.sceneId!)}
                                className="px-2 py-1 rounded border border-indigo-800/60 bg-indigo-950/50 hover:bg-indigo-900/70 text-[10.5px] text-indigo-200 whitespace-nowrap"
                              >
                                シーンへ
                              </button>
                            )}
                            {onOpenImpactMap && (
                              <button
                                onClick={() => onOpenImpactMap(diag.id)}
                                className="px-2 py-1 rounded border border-cyan-800/60 bg-cyan-950/40 hover:bg-cyan-900/60 text-[10.5px] text-cyan-200 flex items-center space-x-1 whitespace-nowrap"
                                title="この矛盾の影響範囲マップを開く"
                              >
                                <Network className="w-3 h-3" />
                                <span>波及図</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* One-Click Quick Fix Strip */}
                        {diag.quickFixes.length > 0 && onApplyQuickFix && (
                          <div className="pl-6 flex flex-wrap items-center gap-2">
                            {diag.quickFixes.map(fix => (
                              <button
                                key={fix.id}
                                onClick={() => onApplyQuickFix(fix)}
                                className="px-2.5 py-1 rounded border border-emerald-700/60 bg-emerald-950/40 hover:bg-emerald-900/60 text-[11px] text-emerald-200 flex items-center space-x-1.5 transition-colors whitespace-nowrap"
                                title={`${fix.description} (${fix.previewBefore} → ${fix.previewAfter})`}
                              >
                                <Zap className="w-3 h-3 text-emerald-400" />
                                <span>{fix.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
