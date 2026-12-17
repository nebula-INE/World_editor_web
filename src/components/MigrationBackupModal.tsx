import React, { useState } from 'react';
import {
  X,
  ShieldCheck,
  Download,
  RotateCcw,
  Trash2,
  ArrowUpRight,
  Archive,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import type { AxralStoryV1 } from '../core/story';
import { storyV1BackupFilename, STORY_FILE_SUFFIX, STORY_V2_FILE_SUFFIX } from '../core/story-file';
import type { StoryV1BackupRecord } from '../core/story-backup';

interface MigrationBackupModalProps {
  mode: 'confirm' | 'backups';
  storyV1?: AxralStoryV1 | null;
  pendingTargetView?: 'graph' | 'preview' | null;
  backups: StoryV1BackupRecord[];
  onSwitchMode: (mode: 'confirm' | 'backups') => void;
  onConfirmMigrate: (options: { autoDownloadBackup: boolean }) => void;
  onDownloadBackup: (record: StoryV1BackupRecord) => void;
  onRestoreBackup: (record: StoryV1BackupRecord) => void;
  onDeleteBackup: (backupId: string) => void;
  onClose: () => void;
}

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('ja-JP', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const MigrationBackupModal: React.FC<MigrationBackupModalProps> = ({
  mode,
  storyV1,
  pendingTargetView,
  backups,
  onSwitchMode,
  onConfirmMigrate,
  onDownloadBackup,
  onRestoreBackup,
  onDeleteBackup,
  onClose,
}) => {
  const [autoDownloadBackup, setAutoDownloadBackup] = useState(true);

  const chapterCount = storyV1 ? storyV1.chapters.length : 0;
  const sceneCount = storyV1
    ? storyV1.chapters.reduce((sum, ch) => sum + ch.scenes.length, 0)
    : 0;
  const blockCount = storyV1
    ? storyV1.chapters.reduce(
        (sum, ch) => sum + ch.scenes.reduce((sSum, sc) => sSum + sc.blocks.length, 0),
        0
      )
    : 0;
  const backupFilename = storyV1 ? storyV1BackupFilename(storyV1.title) : `backup${STORY_FILE_SUFFIX}`;

  return (
    <div
      data-testid={mode === 'confirm' ? 'migration-confirm-modal' : 'v1-backup-vault-modal'}
      className="fixed inset-0 z-[125] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2.5 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[92dvh] rounded-xl border border-[#383d4c] bg-[#181a22] shadow-2xl overflow-hidden flex flex-col">
        {/* Header: non-wrapping single row */}
        <div className="flex items-center justify-between gap-2 border-b border-[#2b2e38] px-4 sm:px-5 py-3 bg-[#1c1f28] shrink-0">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <span className="truncate">
                {mode === 'confirm'
                  ? 'Interactive Story v2 への移行と v1 バックアップ保護'
                  : 'v1 バックアップ履歴（再保存・復元）'}
              </span>
            </h3>
            <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5 truncate">
              {mode === 'confirm'
                ? '原本の v1 データを安全に退避・ファイル保存したうえで v2 形式へ変換します。'
                : '移行時に自動退避された Story v1 原本をダウンロードまたはワークスペースへ復元できます。'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-gray-400 hover:text-white hover:bg-[#2a2e3a] shrink-0"
            title="閉じる"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-navigation bar when storyV1 is available */}
        {storyV1 && (
          <div className="flex items-center gap-1 border-b border-[#262a35] bg-[#14161c] px-4 sm:px-5 py-2 shrink-0">
            <button
              type="button"
              onClick={() => onSwitchMode('confirm')}
              className={`px-3 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                mode === 'confirm'
                  ? 'bg-purple-600 text-white'
                  : 'text-gray-300 hover:bg-[#222633]'
              }`}
            >
              移行確認・保護設定
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('backups')}
              className={`px-3 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors tabular-nums ${
                mode === 'backups'
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-300 hover:bg-[#222633]'
              }`}
            >
              保存済み v1 バックアップ ({backups.length})
            </button>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {mode === 'confirm' && storyV1 ? (
            <>
              {/* Current v1 summary */}
              <div className="rounded-lg border border-[#2d3240] bg-[#14161c] p-3.5 space-y-2">
                <div className="text-xs font-semibold text-white truncate">
                  対象作品: {storyV1.title}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-400 tabular-nums">
                  <span>{chapterCount} 章</span>
                  <span aria-hidden="true">·</span>
                  <span>{sceneCount} シーン</span>
                  <span aria-hidden="true">·</span>
                  <span>{blockCount} ブロック</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-gray-300">Work ID: {storyV1.work_id}</span>
                </div>
                {pendingTargetView && (
                  <div className="text-[11px] text-purple-300 pt-1 border-t border-[#232733]">
                    移行完了後、そのまま「
                    {pendingTargetView === 'graph' ? 'シナリオグラフ' : 'プレビュー再生'}
                    」画面を開きます。
                  </div>
                )}
              </div>

              {/* Backup protection controls */}
              <div className="rounded-lg border border-emerald-800/50 bg-emerald-950/20 p-3.5 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-emerald-200">
                      二段階の v1 原本保護を実行します
                    </div>
                    <p className="text-[11px] text-gray-300 leading-relaxed">
                      1) 検証済み v1 データをアプリ内のバックアップ履歴へ自動保存し、いつでも復元・再保存できる状態を維持します。
                      2) 保存時には別ファイル（<span className="font-mono text-gray-100">{STORY_V2_FILE_SUFFIX}</span>）として扱われ、元の v1 ファイルは上書きされません。
                    </p>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 rounded border border-emerald-800/40 bg-[#12161d] p-3 cursor-pointer hover:border-emerald-600/60 transition-colors">
                  <input
                    type="checkbox"
                    data-testid="migration-confirm-download-checkbox"
                    checked={autoDownloadBackup}
                    onChange={(e) => setAutoDownloadBackup(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-gray-600 bg-[#1b1f2a] text-emerald-500 focus:ring-emerald-500 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="font-semibold text-white">
                      移行と同時に v1 バックアップファイルを端末へダウンロード保存する（推奨）
                    </div>
                    <div className="text-[11px] font-mono text-emerald-300 truncate">
                      {backupFilename}
                    </div>
                  </div>
                </label>

                {!autoDownloadBackup && (
                  <div className="flex items-center gap-2 text-[11px] text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      自動ダウンロードはオフです（アプリ内バックアップ履歴への退避のみ行います）。
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-[#2b2f3a] bg-[#14161c] p-3 text-[11px] text-gray-400 leading-relaxed">
                v2 形式ではシーン分岐・条件フラグ・エンディング・立ち絵／背景／音声アセット管理と
                <span className="font-mono text-gray-200"> .axral-story.zip </span>
                パッケージ書き出しが利用可能になります。
              </div>
            </>
          ) : (
            <>
              {backups.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#2f3442] bg-[#14161c] py-10 px-4 text-center space-y-2">
                  <Archive className="w-7 h-7 text-gray-500 mx-auto" />
                  <div className="text-sm font-semibold text-gray-300">
                    保存済みの v1 バックアップはありません
                  </div>
                  <p className="text-[11px] text-gray-500 max-w-md mx-auto leading-relaxed">
                    Story v1 から Interactive Story v2 へ移行すると、移行直前の検証済み v1
                    データが自動的にここへ退避されます。
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {backups.map((rec) => (
                    <div
                      key={rec.id}
                      data-testid={`v1-backup-item-${rec.id}`}
                      className="rounded-lg border border-[#2d3240] bg-[#14161c] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-sm font-bold text-white truncate">{rec.title}</div>
                          <div className="text-[11px] font-mono text-indigo-300 truncate">
                            {rec.filename}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-400 tabular-nums">
                            <span>{formatDateTime(rec.created_at)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.chapter_count}章 / {rec.scene_count}シーン / {rec.block_count}ブロック</span>
                            <span aria-hidden="true">·</span>
                            <span className={rec.downloaded ? 'text-emerald-400' : 'text-amber-300'}>
                              {rec.downloaded ? 'ファイル保存済み' : 'ブラウザ退避のみ'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            data-testid={`v1-backup-download-${rec.id}`}
                            onClick={() => onDownloadBackup(rec)}
                            className="inline-flex items-center gap-1.5 rounded border border-emerald-700/60 bg-emerald-950/50 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-900/60 whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>v1保存</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`v1-backup-restore-${rec.id}`}
                            onClick={() => onRestoreBackup(rec)}
                            className="inline-flex items-center gap-1.5 rounded border border-indigo-700/60 bg-indigo-950/50 px-2.5 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-900/60 whitespace-nowrap"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>復元</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteBackup(rec.id)}
                            className="inline-flex items-center rounded border border-rose-900/60 bg-rose-950/30 p-1.5 text-rose-300 hover:bg-rose-900/50"
                            title="このバックアップを履歴から削除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[#2b2e38] px-4 sm:px-5 py-3 bg-[#161820] flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[#373c49] bg-[#22252f] px-4 py-1.5 text-xs text-gray-300 hover:bg-[#2b303d] whitespace-nowrap"
          >
            {mode === 'confirm' ? 'キャンセル' : '閉じる'}
          </button>

          {mode === 'confirm' && storyV1 && (
            <button
              type="button"
              data-testid="migration-confirm-submit-btn"
              onClick={() => onConfirmMigrate({ autoDownloadBackup })}
              className="inline-flex items-center gap-1.5 rounded bg-purple-600 hover:bg-purple-500 px-4 py-1.5 text-xs font-semibold text-white shadow whitespace-nowrap"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>
                {autoDownloadBackup
                  ? 'v1バックアップを保存して v2 へ移行'
                  : '履歴へ退避して v2 へ移行'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default MigrationBackupModal;
