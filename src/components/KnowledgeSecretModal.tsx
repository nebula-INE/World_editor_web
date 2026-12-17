import React, { useState, useMemo } from 'react';
import { X, EyeOff, Eye, Plus, Check, Lock } from 'lucide-react';
import type { SecretDeclaration } from '../core/parser';
import type { WorldModel } from '../core/models';
import type { WorldStateEngine } from '../core/world_state';

interface KnowledgeSecretModalProps {
  isOpen: boolean;
  onClose: () => void;
  secrets: SecretDeclaration[];
  model: WorldModel;
  engine: WorldStateEngine;
  currentTimestamp: number;
  onAddSecretDirective: (secretKey: string, keywords: string) => void;
  onGrantKnowledgeAtTimestamp: (entityId: string, entityName: string, secretId: string, secretTitle: string, ts: number) => void;
  onAddInitialKnowledgeDirective: (entityName: string, secretId: string) => void;
}

export const KnowledgeSecretModal: React.FC<KnowledgeSecretModalProps> = ({
  isOpen,
  onClose,
  secrets,
  model,
  engine,
  currentTimestamp,
  onAddSecretDirective,
  onGrantKnowledgeAtTimestamp,
  onAddInitialKnowledgeDirective,
}) => {
  const [inspectTs, setInspectTs] = useState<number>(currentTimestamp);
  const [newKey, setNewKey] = useState('');
  const [newKeywords, setNewKeywords] = useState('');

  const stateAtTs = useMemo(() => {
    try {
      return engine.stateAt(inspectTs);
    } catch {
      return null;
    }
  }, [engine, inspectTs]);

  const characters = useMemo(() => {
    return Object.values(model.entities).filter(e => e.type === 'Character' || e.type === 'Unknown');
  }, [model.entities]);

  if (!isOpen) return null;

  const handleCreateSecret = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim()) return;
    onAddSecretDirective(newKey.trim(), newKeywords.trim() || newKey.trim());
    setNewKey('');
    setNewKeywords('');
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92dvh] sm:max-h-[84vh] bg-[#16181D] border border-[#2B2E36] rounded-xl shadow-2xl flex flex-col overflow-hidden text-gray-200">
        {/* Header */}
        <div className="px-3.5 sm:px-5 py-3 bg-[#181B20] border-b border-[#2B2E36] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center space-x-2 min-w-0 flex-1">
            <EyeOff className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="text-xs sm:text-sm font-semibold text-white truncate">知識・秘密マトリクス</h2>
          </div>

          <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
            <div className="flex items-center space-x-1.5 text-xs bg-[#121418] border border-[#2B2E36] rounded px-2 py-1">
              <span className="text-gray-400 whitespace-nowrap">t =</span>
              <input
                type="number"
                value={inspectTs}
                onChange={e => setInspectTs(parseInt(e.target.value, 10) || 0)}
                className="w-10 sm:w-12 bg-transparent text-cyan-300 font-mono tabular-nums outline-none"
              />
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded text-gray-400 hover:text-white hover:bg-[#252A36] shrink-0"
              title="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 sm:space-y-5 min-h-0">
          {/* Add Secret Form */}
          <form onSubmit={handleCreateSecret} className="border border-[#2B2E36] bg-[#181B20] rounded-lg p-3.5 space-y-2.5 text-xs">
            <div className="font-medium text-gray-200 flex items-center space-x-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>新しい秘密・真相を登録 (@secret)</span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={newKey}
                onChange={e => setNewKey(e.target.value)}
                placeholder="秘密キー（例: 王家の血筋）"
                className="bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={newKeywords}
                onChange={e => setNewKeywords(e.target.value)}
                placeholder="検知キーワード（カンマ区切り: 真の黒幕, 兄妹）"
                className="bg-[#121418] border border-[#2F3440] rounded px-2.5 py-1.5 text-gray-100 outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={!newKey.trim()}
                className="px-3 py-1.5 rounded bg-amber-700 hover:bg-amber-600 disabled:opacity-40 text-white font-medium flex items-center justify-center space-x-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>秘密を追加</span>
              </button>
            </div>
            <p className="text-[11px] text-gray-400">
              ※ 関係行の末尾に <code className="text-amber-300">[secret]</code> を付けるだけでも自動登録されます（例: <code className="text-gray-300">Alice -&gt; Bob : 親子 [secret]</code>）。
            </p>
          </form>

          {/* Matrix Table */}
          {secrets.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-[#2B2E36] rounded-lg text-xs text-gray-400">
              まだ秘密が定義されていません。上のフォームから秘密を追加するか、関係に [secret] タグを付けてください。
            </div>
          ) : (
            <div className="border border-[#2B2E36] rounded-lg overflow-x-auto bg-[#14161B]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#2B2E36] bg-[#181B20] text-gray-300">
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">キャラクター</th>
                    {secrets.map(sec => (
                      <th key={sec.id} className="py-2.5 px-3 font-semibold min-w-[160px]">
                        <div className="text-amber-300 truncate">{sec.title}</div>
                        <div className="text-[10px] font-mono text-gray-500 truncate">
                          検知語: {sec.keywords.join(' / ')}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23262F]">
                  {characters.map(ch => {
                    const knownList = stateAtTs?.knowledgeByEntity[ch.id] || [];
                    return (
                      <tr key={ch.id} className="hover:bg-[#191C23]">
                        <td className="py-2.5 px-3 font-medium text-white whitespace-nowrap">
                          {ch.name}
                        </td>
                        {secrets.map(sec => {
                          const knows = knownList.includes(sec.id);
                          return (
                            <td key={sec.id} className="py-2.5 px-3">
                              {knows ? (
                                <span className="inline-flex items-center space-x-1 text-emerald-400 font-medium">
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>t={inspectTs} で習得済み</span>
                                </span>
                              ) : (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-gray-500">未習得</span>
                                  <button
                                    onClick={() => onGrantKnowledgeAtTimestamp(ch.id, ch.name, sec.id, sec.title, inspectTs)}
                                    className="px-2 py-0.5 rounded bg-[#232732] hover:bg-emerald-900/60 border border-[#343A48] text-[10.5px] text-gray-200 whitespace-nowrap"
                                    title={`t=${inspectTs} に知識習得イベントを追加`}
                                  >
                                    t={inspectTs}で知る
                                  </button>
                                  <button
                                    onClick={() => onAddInitialKnowledgeDirective(ch.name, sec.id)}
                                    className="px-2 py-0.5 rounded bg-[#1E222B] hover:bg-[#2C313E] border border-[#2F3440] text-[10.5px] text-gray-300 whitespace-nowrap"
                                    title="初期知識 (@know) として設定"
                                  >
                                    最初から知る
                                  </button>
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-3.5 sm:px-5 py-2.5 bg-[#181B20] border-t border-[#2B2E36] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#252A36] hover:bg-[#313847] text-xs font-medium text-gray-200 transition-colors"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
