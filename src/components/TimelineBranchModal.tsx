import React, { useState, useMemo } from 'react';
import {
  GitBranch,
  X,
  Plus,
  Clock,
  ArrowRight,
  Check,
  AlertTriangle,
  Layers,
  Sparkles,
  GitFork,
  Split,
  Eye
} from 'lucide-react';
import type { TimelineBranch, BranchDiffReport } from '../core/timeline-branching';
import { compareBranchStates } from '../core/timeline-branching';
import type { Event as WorldEvent } from '../core/events';
import type { WorldStateEngine } from '../core/world_state';
import { getLayerColor } from '../core/layers';

interface TimelineBranchModalProps {
  isOpen: boolean;
  onClose: () => void;
  branches: TimelineBranch[];
  activeBranchId: string;
  onSelectBranch: (branchId: string) => void;
  onAddBranch: (branch: TimelineBranch) => void;
  onUpdateBranch?: (branch: TimelineBranch) => void;
  onDeleteBranch?: (branchId: string) => void;
  events: WorldEvent[];
  engine?: WorldStateEngine | null;
  currentTimestamp: number;
}

export const TimelineBranchModal: React.FC<TimelineBranchModalProps> = ({
  isOpen,
  onClose,
  branches,
  activeBranchId,
  onSelectBranch,
  onAddBranch,
  onUpdateBranch,
  onDeleteBranch,
  events,
  engine,
  currentTimestamp
}) => {
  const [activeTab, setActiveTab] = useState<'tree' | 'diff'>('tree');
  const [isAdding, setIsAdding] = useState(false);

  // Form for creating new branch
  const [newBranchName, setNewBranchName] = useState('');
  const [newForkTime, setNewForkTime] = useState(currentTimestamp);
  const [newParentBranchId, setNewParentBranchId] = useState(activeBranchId);
  const [newDescription, setNewDescription] = useState('');
  const [newColor, setNewColor] = useState('#ec4899'); // pink-500

  // For Diff comparison
  const [diffBranchAId, setDiffBranchAId] = useState<string>(activeBranchId);
  const [diffBranchBId, setDiffBranchBId] = useState<string>(
    branches.find(b => b.id !== activeBranchId)?.id || branches[0]?.id || ''
  );

  const activeBranch = branches.find(b => b.id === activeBranchId) || branches[0];
  const branchA = branches.find(b => b.id === diffBranchAId) || branches[0];
  const branchB = branches.find(b => b.id === diffBranchBId) || branches[1] || branches[0];

  // Compute diff report
  const diffReport = useMemo<BranchDiffReport | null>(() => {
    if (!engine || !branchA || !branchB) return null;
    return compareBranchStates(engine, events, branchA, branchB, currentTimestamp, branches);
  }, [engine, events, branchA, branchB, currentTimestamp, branches]);

  const handleCreateBranch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim()) return;

    const newBranch: TimelineBranch = {
      id: `branch_${Date.now()}`,
      name: newBranchName.trim(),
      forkTimestamp: newForkTime,
      parentBranchId: newParentBranchId,
      color: newColor,
      description: newDescription.trim() || undefined,
      isMain: false
    };

    onAddBranch(newBranch);
    setNewBranchName('');
    setNewDescription('');
    setIsAdding(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 md:p-6 animate-in fade-in duration-150">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-5xl h-[92dvh] sm:h-[85vh] flex flex-col shadow-2xl overflow-hidden text-neutral-100">
        {/* Top Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 sm:px-6 py-2.5 sm:py-3.5 border-b border-neutral-800 bg-neutral-950/70 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="p-1.5 sm:p-2 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shrink-0">
              <GitFork className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-neutral-100 flex items-center gap-x-2 min-w-0">
                <span className="truncate">タイムライン分岐＆IFルート</span>
                <span className="hidden sm:inline text-xs font-normal text-cyan-400 font-mono truncate">
                  · 【{activeBranch?.name}】
                </span>
              </h2>
              <p className="hidden md:block text-xs text-neutral-400 truncate">
                ゲーム・マダミス・ループものの世界線分岐と、ルートごとの生死・所属レイヤー差分比較
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-md transition-colors shrink-0"
            title="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 px-3 sm:px-6 py-1 sm:py-0 bg-neutral-950/40 shrink-0">
          <div className="flex overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('tree')}
              className={`px-3 sm:px-4 py-2.5 text-xs font-semibold border-b-2 flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === 'tree'
                  ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>分岐ツリー ({branches.length}本)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('diff')}
              className={`px-3 sm:px-4 py-2.5 text-xs font-semibold border-b-2 flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === 'diff'
                  ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Split className="w-3.5 h-3.5" />
              <span>状態差分比較 (Diff)</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5 text-xs text-neutral-400 py-1">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>時点: <strong className="font-mono text-white tabular-nums">t={currentTimestamp}</strong></span>
            </span>
            <button
              type="button"
              onClick={() => setIsAdding(!isAdding)}
              className="flex items-center gap-1 px-2.5 py-1 bg-cyan-600 hover:bg-cyan-500 text-white rounded-md text-xs font-semibold transition-colors shadow-sm whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新しいIF分岐</span>
            </button>
          </div>
        </div>

        {/* Add Branch Inline Form */}
        {isAdding && (
          <form
            onSubmit={handleCreateBranch}
            className="p-3.5 sm:p-4 mx-3 sm:mx-6 my-2.5 sm:my-3 bg-neutral-950 border border-neutral-800 rounded-lg space-y-3 animate-in slide-in-from-top-2 duration-150 shrink-0 overflow-y-auto max-h-[50dvh]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-200">新しい分岐世界線の作成</span>
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-neutral-300 mb-1">ルート名 *</label>
                <input
                  type="text"
                  required
                  placeholder="例: IF分岐: ギルド救出ルート"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded px-2.5 py-1.5 text-xs text-neutral-100 outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-[11px] text-neutral-300 mb-1">分岐元親ルート</label>
                <select
                  value={newParentBranchId}
                  onChange={(e) => setNewParentBranchId(e.target.value)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded px-2.5 py-1.5 text-xs text-neutral-200 outline-none"
                >
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-neutral-300 mb-1">分岐時刻 (t) *</label>
                <input
                  type="number"
                  min={0}
                  value={newForkTime}
                  onChange={(e) => setNewForkTime(Number(e.target.value))}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded px-2.5 py-1.5 text-xs text-neutral-100 font-mono outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-neutral-300 mb-1">分岐の前提・条件説明</label>
              <input
                type="text"
                placeholder="例: プレイヤーが第2章で鍵を渡さなかった場合のIF"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className="w-full bg-neutral-900 border border-neutral-700 rounded px-2.5 py-1.5 text-xs text-neutral-100 outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="px-3 py-1 text-xs text-neutral-400 hover:text-white"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded text-xs font-semibold"
              >
                分岐を追加
              </button>
            </div>
          </form>
        )}

        {/* Tab 1: Visual Tree Graph & Branch Cards */}
        {activeTab === 'tree' && (
          <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {branches.map((branch, index) => {
                const isActive = branch.id === activeBranchId;
                const parent = branches.find(b => b.id === branch.parentBranchId);
                const branchEvents = events.filter(e => (e.metadata?.branch_id || 'branch_main') === branch.id);

                return (
                  <div
                    key={branch.id}
                    onClick={() => onSelectBranch(branch.id)}
                    className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isActive
                        ? 'bg-neutral-900/90 border-cyan-500 ring-2 ring-cyan-500/30 shadow-lg'
                        : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700'
                    }`}
                    style={{
                      borderLeft: `4px solid ${branch.color}`
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="font-bold text-sm text-neutral-100 flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: branch.color }}
                          />
                          <span className="truncate">{branch.name}</span>
                        </span>
                        {isActive && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-cyan-950 text-cyan-300 border border-cyan-700">
                            現在選択中
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-neutral-400 mb-2">
                        <span>分岐点: <strong className="font-mono text-neutral-200">t={branch.forkTimestamp}</strong></span>
                        {parent && <span>(元: {parent.name.slice(0, 8)})</span>}
                      </div>

                      {branch.description && (
                        <p className="text-xs text-neutral-400 line-clamp-2 leading-relaxed mb-3">
                          {branch.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-neutral-800/80 flex items-center justify-between text-xs">
                      <span className="text-neutral-500 font-mono text-[11px]">
                        固有事象: {branchEvents.length}件
                      </span>

                      {!isActive ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectBranch(branch.id);
                          }}
                          className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium transition-colors"
                        >
                          この世界線に切替
                        </button>
                      ) : (
                        <span className="text-cyan-400 text-xs font-semibold flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          アクティブ
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Route Diff comparison */}
        {activeTab === 'diff' && (
          <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4">
            {/* Branch Selector Bar */}
            <div className="bg-neutral-950 border border-neutral-800 p-3.5 sm:p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <span className="text-xs font-bold text-neutral-300 whitespace-nowrap">比較ルートA:</span>
                <select
                  value={diffBranchAId}
                  onChange={(e) => setDiffBranchAId(e.target.value)}
                  className="flex-1 sm:flex-initial bg-neutral-900 border border-neutral-700 rounded px-2.5 py-1.5 text-xs text-neutral-100 font-medium outline-none"
                >
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>

              <div className="text-cyan-400 font-bold text-xs sm:text-sm">VS</div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <span className="text-xs font-bold text-neutral-300 whitespace-nowrap">比較ルートB:</span>
                <select
                  value={diffBranchBId}
                  onChange={(e) => setDiffBranchBId(e.target.value)}
                  className="flex-1 sm:flex-initial bg-neutral-900 border border-neutral-700 rounded px-2.5 py-1.5 text-xs text-neutral-100 font-medium outline-none"
                >
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Differences Table */}
            {diffReport && (
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-neutral-200">
                    時間軸 t={currentTimestamp} における世界状態の差分 ({diffReport.differences.length}件)
                  </span>
                  <span className="text-neutral-500">
                    {diffReport.branchA.name} / {diffReport.branchB.name}
                  </span>
                </div>

                {diffReport.differences.length === 0 ? (
                  <div className="py-12 text-center text-xs text-neutral-500">
                    指定された時間軸（t={currentTimestamp}）では、2つのルート間に状態差分はありません。
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-800/80">
                    {diffReport.differences.map(d => (
                      <div key={d.entityId} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-neutral-900/50">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-neutral-200 text-sm">{d.entityName}</span>
                          {d.hasConflict && (
                            <span className="px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-800 font-mono text-[10px]">
                              生存状態変化
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:gap-6 font-mono text-xs">
                          <div className="flex items-center gap-1.5 text-cyan-300">
                            <span className="text-[10px] text-neutral-500">A:</span>
                            <span>{d.stateInA.existence} ({d.stateInA.layer})</span>
                          </div>

                          <ArrowRight className="w-3.5 h-3.5 text-neutral-600" />

                          <div className="flex items-center gap-1.5 text-rose-300">
                            <span className="text-[10px] text-neutral-500">B:</span>
                            <span>{d.stateInB.existence} ({d.stateInB.layer})</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
