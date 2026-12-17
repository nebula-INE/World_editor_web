import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  GitBranch,
  AlertOctagon,
  AlertTriangle,
  Info,
  ArrowRight,
  Zap,
  CheckCircle2,
  BookOpen,
  Calendar,
  Network,
  Play,
  ShieldAlert,
} from 'lucide-react';
import type {
  ContradictionDiagnostic,
  ContradictionDomain,
  QuickFixAction,
} from '../core/contradiction-compiler';
import type { Event } from '../core/events';
import type { ForeshadowingItem } from '../core/foreshadowing';
import type { ParseResult } from '../core/parser';
import type { AnyAxralStory } from '../core/story-v2';
import {
  simulateWhatIfChange,
  type WhatIfScenario,
  type WhatIfSimulationResult,
} from '../core/impact-analysis';

interface ImpactMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  diagnostics: ContradictionDiagnostic[];
  initialDiagnosticId?: string | null;
  parseResult: ParseResult;
  events: Event[];
  story?: AnyAxralStory | null;
  foreshadowingItems?: ForeshadowingItem[];
  allLayers: string[];
  currentTimestamp: number;
  onJumpToLine?: (line: number) => void;
  onJumpToStoryScene?: (sceneId: string) => void;
  onApplyQuickFix?: (fix: QuickFixAction) => void;
  onApplyWhatIfScenario?: (scenario: WhatIfScenario) => void;
}

const DOMAIN_LABELS: Record<ContradictionDomain, string> = {
  logic_temporal: '論理・時系列',
  spatial_layer: '空間・レイヤー',
  prose_attribute: '本文・属性',
  epistemic_pov: '視点・秘密',
};

export const ImpactMapModal: React.FC<ImpactMapModalProps> = ({
  isOpen,
  onClose,
  diagnostics,
  initialDiagnosticId,
  parseResult,
  events,
  story,
  foreshadowingItems,
  allLayers,
  currentTimestamp,
  onJumpToLine,
  onJumpToStoryScene,
  onApplyQuickFix,
  onApplyWhatIfScenario,
}) => {
  const [activeTab, setActiveTab] = useState<'diagnostic' | 'whatif'>('diagnostic');
  const [selectedDiagId, setSelectedDiagId] = useState<string | null>(initialDiagnosticId || null);
  const [mobileDiagPane, setMobileDiagPane] = useState<'list' | 'detail'>(initialDiagnosticId ? 'detail' : 'list');

  // What-If builder state
  const entities = useMemo(() => Object.values(parseResult.model.entities), [parseResult.model.entities]);
  const relations = useMemo(() => Object.values(parseResult.model.relations), [parseResult.model.relations]);

  const [scenarioKind, setScenarioKind] = useState<WhatIfScenario['kind']>('kill_entity');
  const [targetEntityId, setTargetEntityId] = useState<string>(() => entities[0]?.id || '');
  const [targetRelationId, setTargetRelationId] = useState<string>(() => relations[0]?.id || '');
  const [targetEventId, setTargetEventId] = useState<string>(() => events[0]?.id || '');
  const [simTimestamp, setSimTimestamp] = useState<number>(currentTimestamp);
  const [simLayer, setSimLayer] = useState<string>(allLayers[1] || allLayers[0] || 'Kan-ken');
  const [simLocation, setSimLocation] = useState<string>('異界・境界都市');
  const [simSecretTitle, setSimSecretTitle] = useState<string>('隠し関係');
  const [simResult, setSimResult] = useState<WhatIfSimulationResult | null>(null);

  useEffect(() => {
    if (initialDiagnosticId) {
      setSelectedDiagId(initialDiagnosticId);
      setActiveTab('diagnostic');
      setMobileDiagPane('detail');
    } else if (!selectedDiagId && diagnostics.length > 0) {
      setSelectedDiagId(diagnostics[0].id);
    }
  }, [initialDiagnosticId, diagnostics, selectedDiagId]);

  useEffect(() => {
    if (!targetEntityId && entities.length > 0) setTargetEntityId(entities[0].id);
  }, [entities, targetEntityId]);

  useEffect(() => {
    if (!targetRelationId && relations.length > 0) setTargetRelationId(relations[0].id);
  }, [relations, targetRelationId]);

  useEffect(() => {
    if (!targetEventId && events.length > 0) setTargetEventId(events[0].id);
  }, [events, targetEventId]);

  if (!isOpen) return null;

  const selectedDiag = diagnostics.find(d => d.id === selectedDiagId) || diagnostics[0] || null;

  const buildCurrentScenario = (): WhatIfScenario | null => {
    if (scenarioKind === 'kill_entity' && targetEntityId) {
      return { kind: 'kill_entity', entityId: targetEntityId, timestamp: simTimestamp };
    }
    if (scenarioKind === 'change_layer' && targetEntityId) {
      return { kind: 'change_layer', entityId: targetEntityId, newLayer: simLayer };
    }
    if (scenarioKind === 'move_location' && targetEntityId && simLocation.trim()) {
      return { kind: 'move_location', entityId: targetEntityId, location: simLocation.trim(), timestamp: simTimestamp };
    }
    if (scenarioKind === 'shift_event' && targetEventId) {
      return { kind: 'shift_event', eventId: targetEventId, newTimestamp: simTimestamp };
    }
    if (scenarioKind === 'make_relation_secret' && targetRelationId) {
      return { kind: 'make_relation_secret', relationId: targetRelationId, secretTitle: simSecretTitle.trim() };
    }
    return null;
  };

  const handleRunSimulation = () => {
    const scenario = buildCurrentScenario();
    if (!scenario) return;
    const result = simulateWhatIfChange(scenario, parseResult, events, story, foreshadowingItems);
    setSimResult(result);
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-6xl h-[92dvh] sm:h-[86vh] bg-[#16181D] border border-[#2B2E36] rounded-xl shadow-2xl flex flex-col overflow-hidden text-gray-200">
        {/* Header */}
        <div className="bg-[#181B20] border-b border-[#2B2E36] shrink-0">
          <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2.5 min-w-0 flex-1">
              <Network className="w-4 h-4 text-cyan-400 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-semibold text-white truncate">
                  影響範囲マップ・What-If
                </h2>
                <span className="text-[11px] text-gray-400 font-mono tabular-nums block truncate">
                  矛盾 {diagnostics.length}件 · Entities {entities.length} · Events {events.length}
                </span>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded text-gray-400 hover:text-white hover:bg-[#252A36] transition-colors shrink-0"
              title="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-3.5 sm:px-5 pb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center bg-[#121418] border border-[#2B2E36] rounded-lg p-0.5 text-xs overflow-x-auto no-scrollbar">
              <button
                onClick={() => setActiveTab('diagnostic')}
                className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'diagnostic'
                    ? 'bg-[#252A36] text-white'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                波及マップ ({diagnostics.length})
              </button>
              <button
                onClick={() => setActiveTab('whatif')}
                className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'whatif'
                    ? 'bg-[#252A36] text-cyan-300'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                What-If シミュレータ
              </button>
            </div>
          </div>
        </div>

        {/* Body */}
        {activeTab === 'diagnostic' ? (
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Left Sidebar: Contradiction Selector */}
            <aside className={`${mobileDiagPane === 'list' ? 'flex w-full' : 'hidden'} lg:flex lg:w-80 lg:border-r border-[#2B2E36] bg-[#14161B] flex-col min-h-0 shrink-0`}>
              <div className="px-3.5 py-2.5 border-b border-[#2B2E36] text-xs font-medium text-gray-400">
                検証対象リスト ({diagnostics.length})
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-[#23262F]">
                {diagnostics.length === 0 ? (
                  <div className="p-6 text-center text-xs text-emerald-400 space-y-2">
                    <CheckCircle2 className="w-6 h-6 mx-auto" />
                    <p className="font-medium">矛盾は検出されていません</p>
                    <p className="text-gray-400">
                      「What-If」タブで、設定変更時の破壊的影響を事前に検証できます。
                    </p>
                  </div>
                ) : (
                  diagnostics.map(d => {
                    const isSelected = selectedDiag?.id === d.id;
                    return (
                      <button
                        key={d.id}
                        onClick={() => {
                          setSelectedDiagId(d.id);
                          setMobileDiagPane('detail');
                        }}
                        className={`w-full text-left px-3.5 py-3 lg:py-2.5 transition-colors ${
                          isSelected ? 'bg-[#1F2430]' : 'hover:bg-[#191C24]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400 font-mono tabular-nums mb-1">
                          <span className="flex items-center space-x-1.5">
                            {d.severity === 'error' ? (
                              <AlertOctagon className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            ) : d.severity === 'warning' ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            ) : (
                              <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            )}
                            <span className={d.severity === 'error' ? 'text-rose-300 font-semibold' : d.severity === 'warning' ? 'text-amber-300 font-semibold' : 'text-sky-300'}>
                              {DOMAIN_LABELS[d.domain]}
                            </span>
                          </span>
                          <span>影響 {d.blastRadius.totalImpactedCount}</span>
                        </div>
                        <div className="text-xs font-medium text-gray-100 truncate">{d.title}</div>
                        <div className="text-[11px] text-gray-400 line-clamp-2 mt-0.5">{d.message}</div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Right Canvas: 4-Column Blast-Radius Cascade */}
            <div className={`${mobileDiagPane === 'detail' ? 'flex' : 'hidden'} lg:flex flex-1 flex-col overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-6 bg-[#121418] min-w-0`}>
              <button
                type="button"
                onClick={() => setMobileDiagPane('list')}
                className="lg:hidden self-start px-2.5 py-1.5 rounded bg-[#1D212B] border border-[#2F3545] text-xs text-cyan-300 font-medium"
              >
                ← 検証リストに戻る ({diagnostics.length})
              </button>
              {!selectedDiag ? (
                <div className="h-full flex flex-col items-center justify-center text-gray-400 text-xs space-y-2">
                  <ShieldAlert className="w-8 h-8 text-emerald-400 opacity-70" />
                  <p>現在検証すべき矛盾はありません。</p>
                </div>
              ) : (
                <>
                  {/* Root Contradiction Header */}
                  <div className="border border-[#2B2E36] bg-[#181B20] rounded-lg p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center space-x-2 text-xs text-gray-400 font-mono tabular-nums">
                        <span className={selectedDiag.severity === 'error' ? 'text-rose-400 font-semibold' : 'text-amber-400 font-semibold'}>
                          {selectedDiag.severity === 'error' ? '重大矛盾' : selectedDiag.severity === 'warning' ? '警告' : '確認'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{DOMAIN_LABELS[selectedDiag.domain]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedDiag.code}</span>
                        {selectedDiag.timestamp !== null && selectedDiag.timestamp !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>t = {selectedDiag.timestamp}</span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center space-x-2">
                        {selectedDiag.line && onJumpToLine && (
                          <button
                            onClick={() => {
                              onJumpToLine(selectedDiag.line!);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded border border-[#323744] bg-[#20242E] hover:bg-[#2A2F3D] text-xs text-gray-200 whitespace-nowrap"
                          >
                            Codex {selectedDiag.line}行目へ移動
                          </button>
                        )}
                        {selectedDiag.sceneId && onJumpToStoryScene && (
                          <button
                            onClick={() => {
                              onJumpToStoryScene(selectedDiag.sceneId!);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded border border-indigo-700/60 bg-indigo-950/60 hover:bg-indigo-900/70 text-xs text-indigo-200 whitespace-nowrap"
                          >
                            物語シーンを開く
                          </button>
                        )}
                      </div>
                    </div>

                    <h3 className="text-base font-semibold text-white">{selectedDiag.title}</h3>
                    <p className="text-xs text-gray-300 leading-relaxed">{selectedDiag.message}</p>
                  </div>

                  {/* 4-Column Dependency Cascade */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    {/* Col 1: Root Entities */}
                    <div className="border border-[#2B2E36] bg-[#16181E] rounded-lg p-3 space-y-2">
                      <div className="text-xs font-semibold text-gray-300 flex items-center justify-between border-b border-[#252832] pb-2">
                        <span>起点エンティティ</span>
                        <span className="font-mono text-gray-400 tabular-nums">
                          {selectedDiag.blastRadius.entityNames.length}
                        </span>
                      </div>
                      {selectedDiag.blastRadius.entityNames.length === 0 ? (
                        <p className="text-[11px] text-gray-500">直接エンティティ指定なし</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs">
                          {selectedDiag.blastRadius.entityNames.map((name, i) => (
                            <li key={i} className="px-2.5 py-1.5 rounded bg-[#121418] border border-[#262A34] text-cyan-300 font-medium">
                              {name}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Col 2: Affected Relations */}
                    <div className="border border-[#2B2E36] bg-[#16181E] rounded-lg p-3 space-y-2">
                      <div className="text-xs font-semibold text-gray-300 flex items-center justify-between border-b border-[#252832] pb-2">
                        <span className="flex items-center space-x-1">
                          <ArrowRight className="w-3 h-3 text-gray-500" />
                          <span>波及する関係</span>
                        </span>
                        <span className="font-mono text-gray-400 tabular-nums">
                          {selectedDiag.blastRadius.relationLabels.length}
                        </span>
                      </div>
                      {selectedDiag.blastRadius.relationLabels.length === 0 ? (
                        <p className="text-[11px] text-gray-500">関連する関係定義なし</p>
                      ) : (
                        <ul className="space-y-1.5 text-[11px] font-mono">
                          {selectedDiag.blastRadius.relationLabels.map((lbl, i) => (
                            <li key={i} className="px-2 py-1.5 rounded bg-[#121418] border border-[#262A34] text-gray-200">
                              {lbl}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Col 3: Affected Timeline Events */}
                    <div className="border border-[#2B2E36] bg-[#16181E] rounded-lg p-3 space-y-2">
                      <div className="text-xs font-semibold text-gray-300 flex items-center justify-between border-b border-[#252832] pb-2">
                        <span className="flex items-center space-x-1">
                          <Calendar className="w-3 h-3 text-sky-400" />
                          <span>関連イベント</span>
                        </span>
                        <span className="font-mono text-gray-400 tabular-nums">
                          {selectedDiag.blastRadius.eventLabels.length}
                        </span>
                      </div>
                      {selectedDiag.blastRadius.eventLabels.length === 0 ? (
                        <p className="text-[11px] text-gray-500">関連タイムラインEventなし</p>
                      ) : (
                        <ul className="space-y-1.5 text-[11px] font-mono">
                          {selectedDiag.blastRadius.eventLabels.map((lbl, i) => (
                            <li key={i} className="px-2 py-1.5 rounded bg-[#121418] border border-[#262A34] text-sky-300">
                              {lbl}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Col 4: Impacted Story Scenes */}
                    <div className="border border-[#2B2E36] bg-[#16181E] rounded-lg p-3 space-y-2">
                      <div className="text-xs font-semibold text-gray-300 flex items-center justify-between border-b border-[#252832] pb-2">
                        <span className="flex items-center space-x-1">
                          <BookOpen className="w-3 h-3 text-indigo-400" />
                          <span>影響する物語シーン</span>
                        </span>
                        <span className="font-mono text-gray-400 tabular-nums">
                          {selectedDiag.blastRadius.storyTargets.length}
                        </span>
                      </div>
                      {selectedDiag.blastRadius.storyTargets.length === 0 ? (
                        <p className="text-[11px] text-gray-500">影響シーンなし</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs">
                          {selectedDiag.blastRadius.storyTargets.map((st, i) => (
                            <li
                              key={i}
                              className="p-2 rounded bg-[#121418] border border-[#262A34] space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-indigo-300 truncate">{st.sceneTitle}</span>
                                {onJumpToStoryScene && (
                                  <button
                                    onClick={() => {
                                      onJumpToStoryScene(st.sceneId);
                                      onClose();
                                    }}
                                    className="text-[10px] text-gray-300 hover:text-white underline shrink-0"
                                  >
                                    開く
                                  </button>
                                )}
                              </div>
                              <div className="text-[10px] text-gray-400 truncate">
                                {st.chapterTitle} · {st.reason}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {/* Quick-Fix Proposals */}
                  <div className="border border-[#2B2E36] bg-[#181B20] rounded-lg p-4 space-y-3">
                    <div className="text-xs font-semibold text-gray-200 flex items-center space-x-2">
                      <Zap className="w-3.5 h-3.5 text-emerald-400" />
                      <span>ワンクリック修正提案 (Undo可能)</span>
                    </div>

                    {selectedDiag.quickFixes.length === 0 ? (
                      <p className="text-xs text-gray-500">
                        この項目は構造確認が必要です。上のジャンプボタンから該当行・シーンを直接編集してください。
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {selectedDiag.quickFixes.map(fix => (
                          <div
                            key={fix.id}
                            className="border border-[#2B303C] bg-[#121418] rounded-lg p-3 flex flex-col justify-between gap-2.5"
                          >
                            <div className="space-y-1">
                              <div className="text-xs font-semibold text-white">{fix.label}</div>
                              <p className="text-[11px] text-gray-400">{fix.description}</p>
                              <div className="pt-1 font-mono text-[10.5px] space-y-0.5">
                                <div className="text-rose-300/90">- {fix.previewBefore}</div>
                                <div className="text-emerald-300/90">+ {fix.previewAfter}</div>
                              </div>
                            </div>

                            {onApplyQuickFix && (
                              <button
                                onClick={() => onApplyQuickFix(fix)}
                                className="self-start px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium transition-colors whitespace-nowrap"
                              >
                                この修正を適用
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          /* What-If Simulator Tab */
          <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5 bg-[#121418]">
            <div className="border border-[#2B2E36] bg-[#181B20] rounded-lg p-4 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-white">仮説変更による破壊的影響シミュレータ (What-If)</h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  データを書き換える前に「もしキャラを死亡させたら」「もしレイヤーを移動したら」の波及矛盾を事前検証します。
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-gray-400 mb-1">シミュレーション種別</label>
                  <select
                    value={scenarioKind}
                    onChange={e => setScenarioKind(e.target.value as WhatIfScenario['kind'])}
                    className="w-full bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 outline-none focus:border-cyan-500"
                  >
                    <option value="kill_entity">キャラクターの死亡・退場</option>
                    <option value="change_layer">所属レイヤー変更</option>
                    <option value="move_location">ロケーション移動</option>
                    <option value="make_relation_secret">関係を秘密 ([secret]) 化</option>
                    <option value="shift_event">Eventの時点変更</option>
                  </select>
                </div>

                {(scenarioKind === 'kill_entity' ||
                  scenarioKind === 'change_layer' ||
                  scenarioKind === 'move_location') && (
                  <div>
                    <label className="block text-gray-400 mb-1">対象エンティティ</label>
                    <select
                      value={targetEntityId}
                      onChange={e => setTargetEntityId(e.target.value)}
                      className="w-full bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 outline-none focus:border-cyan-500"
                    >
                      {entities.map(ent => (
                        <option key={ent.id} value={ent.id}>
                          {ent.name} ({ent.layer || '未設定'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {scenarioKind === 'make_relation_secret' && (
                  <div>
                    <label className="block text-gray-400 mb-1">対象関係</label>
                    <select
                      value={targetRelationId}
                      onChange={e => setTargetRelationId(e.target.value)}
                      className="w-full bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 outline-none focus:border-cyan-500"
                    >
                      {relations.map(rel => (
                        <option key={rel.id} value={rel.id}>
                          {parseResult.model.entities[rel.source]?.name || rel.source} →{' '}
                          {parseResult.model.entities[rel.target]?.name || rel.target} ({rel.type})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {scenarioKind === 'shift_event' && (
                  <div>
                    <label className="block text-gray-400 mb-1">対象Event</label>
                    <select
                      value={targetEventId}
                      onChange={e => setTargetEventId(e.target.value)}
                      className="w-full bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 outline-none focus:border-cyan-500"
                    >
                      {events.map(ev => (
                        <option key={ev.id} value={ev.id}>
                          t={ev.timestamp} [{ev.type}]
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {(scenarioKind === 'kill_entity' ||
                  scenarioKind === 'move_location' ||
                  scenarioKind === 'shift_event') && (
                  <div>
                    <label className="block text-gray-400 mb-1">時点 t</label>
                    <input
                      type="number"
                      value={simTimestamp}
                      onChange={e => setSimTimestamp(parseInt(e.target.value, 10) || 0)}
                      className="w-full bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 font-mono tabular-nums outline-none focus:border-cyan-500"
                    />
                  </div>
                )}

                {scenarioKind === 'change_layer' && (
                  <div>
                    <label className="block text-gray-400 mb-1">変更先レイヤー</label>
                    <select
                      value={simLayer}
                      onChange={e => setSimLayer(e.target.value)}
                      className="w-full bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 outline-none focus:border-cyan-500"
                    >
                      {allLayers.map(l => (
                        <option key={l} value={l}>{l}</option>
                      ))}
                    </select>
                  </div>
                )}

                {scenarioKind === 'move_location' && (
                  <div>
                    <label className="block text-gray-400 mb-1">移動先の場所</label>
                    <input
                      type="text"
                      value={simLocation}
                      onChange={e => setSimLocation(e.target.value)}
                      className="w-full bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 outline-none focus:border-cyan-500"
                    />
                  </div>
                )}

                {scenarioKind === 'make_relation_secret' && (
                  <div>
                    <label className="block text-gray-400 mb-1">秘密キー名</label>
                    <input
                      type="text"
                      value={simSecretTitle}
                      onChange={e => setSimSecretTitle(e.target.value)}
                      className="w-full bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 outline-none focus:border-cyan-500"
                    />
                  </div>
                )}

                <div className="flex items-end">
                  <button
                    onClick={handleRunSimulation}
                    className="w-full px-4 py-2 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold flex items-center justify-center space-x-1.5 transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>影響をシミュレート</span>
                  </button>
                </div>
              </div>
            </div>

            {simResult && (
              <div className="space-y-4">
                <div className="border border-[#2B2E36] bg-[#181B20] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-white">{simResult.scenarioLabel}</div>
                    <div className="text-xs text-gray-400 font-mono tabular-nums">
                      変更前 {simResult.baselineCount}件 → 変更後 {simResult.simulatedCount}件 (
                      <span className={simResult.deltaCount > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
                        {simResult.deltaCount >= 0 ? `+${simResult.deltaCount}` : simResult.deltaCount}件
                      </span>
                      ) · 影響シーン {simResult.blastRadius.storyTargets.length}件
                    </div>
                  </div>

                  {onApplyWhatIfScenario && (
                    <button
                      onClick={() => {
                        const sc = buildCurrentScenario();
                        if (sc) onApplyWhatIfScenario(sc);
                      }}
                      className="px-3.5 py-1.5 rounded border border-cyan-600/70 bg-cyan-950/60 hover:bg-cyan-900/70 text-xs text-cyan-200 font-medium whitespace-nowrap"
                    >
                      この変更を実際に適用する
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="border border-[#2B2E36] bg-[#16181E] rounded-lg p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-rose-300 border-b border-[#252832] pb-2">
                      新たに発生する矛盾 ({simResult.newDiagnostics.length})
                    </div>
                    {simResult.newDiagnostics.length === 0 ? (
                      <p className="text-xs text-emerald-400">この変更によって新たに発生する矛盾はありません。</p>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto">
                        {simResult.newDiagnostics.map(nd => (
                          <div key={nd.id} className="p-2.5 rounded border border-rose-900/60 bg-rose-950/20 text-xs space-y-1">
                            <div className="font-semibold text-rose-200">{nd.title}</div>
                            <p className="text-[11px] text-gray-300">{nd.message}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="border border-[#2B2E36] bg-[#16181E] rounded-lg p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-indigo-300 border-b border-[#252832] pb-2">
                      確認が必要な関連シーン・設定 ({simResult.blastRadius.storyTargets.length} シーン / {simResult.blastRadius.relationLabels.length} 関係)
                    </div>
                    {simResult.blastRadius.storyTargets.length === 0 && simResult.blastRadius.relationLabels.length === 0 ? (
                      <p className="text-xs text-gray-400">影響を受ける下流シーン・関係はありません。</p>
                    ) : (
                      <div className="space-y-1.5 max-h-72 overflow-y-auto text-xs">
                        {simResult.blastRadius.storyTargets.map((st, idx) => (
                          <div key={idx} className="p-2 rounded bg-[#121418] border border-[#262A34] flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-indigo-300 font-medium truncate">{st.sceneTitle}</div>
                              <div className="text-[10.5px] text-gray-400 truncate">{st.chapterTitle} · {st.reason}</div>
                            </div>
                            {onJumpToStoryScene && (
                              <button
                                onClick={() => {
                                  onJumpToStoryScene(st.sceneId);
                                  onClose();
                                }}
                                className="text-[11px] text-cyan-300 hover:underline shrink-0"
                              >
                                開く
                              </button>
                            )}
                          </div>
                        ))}
                        {simResult.blastRadius.relationLabels.map((rl, idx) => (
                          <div key={idx} className="p-2 rounded bg-[#121418] border border-[#262A34] font-mono text-[11px] text-gray-300">
                            {rl}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
