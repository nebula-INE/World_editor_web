import React, { useState } from 'react';
import {
  Sparkles,
  X,
  User,
  Users,
  Check,
  CheckCheck,
  ArrowRight,
  Layers,
  AlertCircle
} from 'lucide-react';
import type {
  ExtractedEntityCandidate,
  ExtractedRelationCandidate,
  StoryExtractionReport
} from '../core/story-world-extractor';
import { getLayerColor } from '../core/layers';

interface StoryExtractorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  report: StoryExtractionReport;
  allLayers: string[];
  onCommitEntity: (candidate: ExtractedEntityCandidate, selectedLayer: string) => void;
  onCommitRelation: (candidate: ExtractedRelationCandidate) => void;
  onCommitAll: (entities: ExtractedEntityCandidate[], relations: ExtractedRelationCandidate[]) => void;
  onJumpToBlock?: (sceneId: string, blockId: string) => void;
}

export const StoryExtractorDrawer: React.FC<StoryExtractorDrawerProps> = ({
  isOpen,
  onClose,
  report,
  allLayers,
  onCommitEntity,
  onCommitRelation,
  onCommitAll,
  onJumpToBlock
}) => {
  const [activeTab, setActiveTab] = useState<'entities' | 'relations'>('entities');
  const [entityLayerOverrides, setEntityLayerOverrides] = useState<Record<string, string>>({});
  const [committedIds, setCommittedIds] = useState<Set<string>>(new Set());

  if (!isOpen) return null;

  const handleEntityCommit = (cand: ExtractedEntityCandidate) => {
    const layer = entityLayerOverrides[cand.id] || cand.suggestedLayer;
    onCommitEntity(cand, layer);
    setCommittedIds(prev => new Set(prev).add(cand.id));
  };

  const handleRelationCommit = (cand: ExtractedRelationCandidate) => {
    onCommitRelation(cand);
    setCommittedIds(prev => new Set(prev).add(cand.id));
  };

  const uncommittedEntities = report.entityCandidates.filter(c => !committedIds.has(c.id));
  const uncommittedRelations = report.relationCandidates.filter(c => !committedIds.has(c.id));

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end animate-in fade-in duration-150">
      <div className="w-full max-w-xl bg-neutral-900 border-l border-neutral-800 h-full flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3 sm:py-4 border-b border-neutral-800 bg-neutral-950/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm sm:text-base font-semibold text-neutral-100 flex items-center gap-1.5 min-w-0">
                <span className="truncate">本文から世界設定を自動抽出</span>
                <span className="text-xs font-normal text-emerald-400 font-mono tabular-nums whitespace-nowrap shrink-0">
                  ({uncommittedEntities.length + uncommittedRelations.length}件)
                </span>
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                本文内の未登録登場人物や関係性を検知し、ワンクリックで世界線へ注入
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 sm:p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-md transition-colors shrink-0"
            title="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action strip */}
        <div className="px-4 sm:px-6 py-2.5 sm:py-3 bg-neutral-950/40 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-neutral-950 rounded-lg text-xs overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setActiveTab('entities')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                activeTab === 'entities'
                  ? 'bg-neutral-800 text-white shadow-xs'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>新登場人物 ({uncommittedEntities.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('relations')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                activeTab === 'relations'
                  ? 'bg-neutral-800 text-white shadow-xs'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>関係性示唆 ({uncommittedRelations.length})</span>
            </button>
          </div>

          {(uncommittedEntities.length > 0 || uncommittedRelations.length > 0) && (
            <button
              type="button"
              onClick={() => {
                onCommitAll(uncommittedEntities, uncommittedRelations);
                setCommittedIds(new Set([...report.entityCandidates.map(e => e.id), ...report.relationCandidates.map(r => r.id)]));
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md text-xs font-semibold transition-colors shadow-sm whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>すべて一括反映</span>
            </button>
          )}
        </div>

        {/* Content list */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-3">
          {activeTab === 'entities' && (
            <>
              {uncommittedEntities.length === 0 ? (
                <div className="text-center py-12 text-neutral-500 text-xs">
                  本文内の登場人物はすべて世界設定（WorldCode）に登録済みです。
                </div>
              ) : (
                uncommittedEntities.map(cand => {
                  const selectedLayer = entityLayerOverrides[cand.id] || cand.suggestedLayer;
                  const layerStyle = getLayerColor(selectedLayer);

                  return (
                    <div
                      key={cand.id}
                      className="p-4 bg-neutral-950/70 border border-neutral-800 rounded-lg space-y-2.5 transition-colors hover:border-neutral-700"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-neutral-100">{cand.name}</span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-neutral-800 text-neutral-400">
                              種別: {cand.type}
                            </span>
                            <span className="text-[10px] text-emerald-400 font-mono tabular-nums">
                              確度: {Math.round(cand.confidence * 100)}%
                            </span>
                          </div>
                          <p className="text-xs text-neutral-400 mt-1 line-clamp-2">
                            {cand.contextText}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleEntityCommit(cand)}
                          className="flex items-center justify-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold transition-colors shrink-0 shadow-sm whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>世界線に反映</span>
                        </button>
                      </div>

                      {/* Layer selection & origin scene */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-900 text-xs text-neutral-400">
                        <div className="flex items-center gap-1.5">
                          <span>所属レイヤー:</span>
                          <select
                            value={selectedLayer}
                            onChange={(e) => setEntityLayerOverrides(prev => ({ ...prev, [cand.id]: e.target.value }))}
                            className="bg-neutral-900 border border-neutral-700 rounded px-2 py-0.5 text-xs font-mono outline-none"
                            style={{ color: layerStyle.textHex }}
                          >
                            {allLayers.map(l => (
                              <option key={l} value={l} className="bg-neutral-900 text-neutral-300">
                                {l}
                              </option>
                            ))}
                          </select>
                        </div>

                        <span className="text-[11px] text-neutral-500 truncate max-w-[200px]">
                          検出シーン: {cand.sourceSceneTitle}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {activeTab === 'relations' && (
            <>
              {uncommittedRelations.length === 0 ? (
                <div className="text-center py-12 text-neutral-500 text-xs">
                  未登録の関係性示唆は検出されませんでした。
                </div>
              ) : (
                uncommittedRelations.map(cand => (
                  <div
                    key={cand.id}
                    className="p-4 bg-neutral-950/70 border border-neutral-800 rounded-lg space-y-2.5 transition-colors hover:border-neutral-700"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-neutral-100">{cand.sourceName}</span>
                          <span className="text-cyan-400 font-semibold text-xs">→ [{cand.relType}] →</span>
                          <span className="font-bold text-sm text-neutral-100">{cand.targetName}</span>
                        </div>
                        <p className="text-xs text-neutral-400 mt-1">
                          文脈: 「{cand.contextText}」
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRelationCommit(cand)}
                        className="flex items-center justify-center gap-1 px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded text-xs font-semibold transition-colors shrink-0 shadow-sm whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>関係性を追加</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-neutral-900 text-[11px] text-neutral-500">
                      <span>検出元: {cand.sourceSceneTitle}</span>
                      <span className="font-mono text-cyan-400">確度: {Math.round(cand.confidence * 100)}%</span>
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-2.5 border-t border-neutral-800 bg-neutral-950/80 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-xs font-medium text-neutral-200 transition-colors"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
