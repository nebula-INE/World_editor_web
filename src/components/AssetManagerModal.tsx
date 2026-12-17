import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Upload,
  Image as ImageIcon,
  Music,
  Volume2,
  Mic,
  Trash2,
  AlertTriangle,
  Plus,
  Play,
  Square,
  RefreshCw,
  Package,
} from 'lucide-react';
import {
  ASSET_KINDS,
  type AxralStoryV2,
  type StoryAsset,
  type StoryAssetKind,
} from '../core/story-v2';
import {
  buildAssetRelativePath,
  deleteAssetBlob,
  getAssetBlob,
  inferAssetKindFromMime,
  isSupportedMediaFile,
  listAssetBlobIds,
  saveAssetBlob,
} from '../core/story-assets';

interface AssetManagerModalProps {
  story: AxralStoryV2;
  knownCharacters: string[];
  hasActiveScene: boolean;
  onUpsertAsset: (asset: StoryAsset) => void;
  onDeleteAsset: (assetId: string) => void;
  onInsertCueForAsset?: (asset: StoryAsset) => void;
  onExportProjectPackage?: () => void;
  onClose: () => void;
}

const uid = () =>
  globalThis.crypto?.randomUUID?.() ??
  `asset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const KIND_LABELS: Record<StoryAssetKind, string> = {
  background: '背景画像',
  portrait: '立ち絵',
  audio_bgm: 'BGM',
  audio_se: '効果音 (SE)',
  audio_voice: 'ボイス',
  other: 'その他',
};

export const AssetManagerModal: React.FC<AssetManagerModalProps> = ({
  story,
  knownCharacters,
  hasActiveScene,
  onUpsertAsset,
  onDeleteAsset,
  onInsertCueForAsset,
  onExportProjectPackage,
  onClose,
}) => {
  const [storedIds, setStoredIds] = useState<Set<string>>(new Set());
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [filterKind, setFilterKind] = useState<StoryAssetKind | 'all'>('all');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdRef = useRef<string | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const refreshBlobs = async () => {
    const ids = await listAssetBlobIds(story.work_id);
    setStoredIds(ids);

    const urls: Record<string, string> = {};
    for (const asset of story.assets) {
      const blob = await getAssetBlob(story.work_id, asset.id);
      if (blob) {
        urls[asset.id] = URL.createObjectURL(blob);
      }
    }
    setPreviewUrls((prev) => {
      Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
      return urls;
    });
  };

  useEffect(() => {
    refreshBlobs();
    return () => {
      setPreviewUrls((prev) => {
        Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
        return {};
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story.work_id, story.assets.length]);

  const handleFilesAdded = async (files: FileList | File[]) => {
    setUploadError(null);
    const arr = Array.from(files);
    const rejected: string[] = [];

    for (const file of arr) {
      if (!isSupportedMediaFile(file)) {
        rejected.push(file.name);
        continue;
      }
      const kind = inferAssetKindFromMime(file.type, file.name);
      const id = uid();
      const baseName = file.name.replace(/\.[^.]+$/, '');
      const asset: StoryAsset = {
        id,
        name: baseName || file.name,
        kind,
        relative_path: buildAssetRelativePath(kind, file.name),
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
      };
      await saveAssetBlob(story.work_id, id, file);
      onUpsertAsset(asset);
    }

    if (rejected.length > 0) {
      setUploadError(
        `未対応ファイル形式のためスキップしました: ${rejected.join(', ')}（画像・音声のみ対応）`
      );
    }
    await refreshBlobs();
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replaceTargetIdRef.current;
    e.target.value = '';
    replaceTargetIdRef.current = null;
    if (!file || !targetId) return;
    if (!isSupportedMediaFile(file)) {
      setUploadError(`未対応のファイル形式です: ${file.name}`);
      return;
    }
    const existing = story.assets.find((a) => a.id === targetId);
    if (!existing) return;
    await saveAssetBlob(story.work_id, targetId, file);
    onUpsertAsset({
      ...existing,
      relative_path: buildAssetRelativePath(existing.kind, file.name),
      mime_type: file.type || existing.mime_type,
      size_bytes: file.size,
    });
    await refreshBlobs();
  };

  const togglePlayAudio = (assetId: string) => {
    const url = previewUrls[assetId];
    const audio = audioPlayerRef.current;
    if (!url || !audio) return;
    if (playingAudioId === assetId) {
      audio.pause();
      setPlayingAudioId(null);
    } else {
      audio.src = url;
      audio.play().catch(() => {});
      setPlayingAudioId(assetId);
    }
  };

  const filteredAssets =
    filterKind === 'all' ? story.assets : story.assets.filter((a) => a.kind === filterKind);

  return (
    <div
      data-testid="asset-manager-modal"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2.5 sm:p-4"
    >
      <audio ref={audioPlayerRef} onEnded={() => setPlayingAudioId(null)} className="hidden" />
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept="image/*,audio/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleFilesAdded(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*,audio/*"
        className="hidden"
        onChange={handleReplaceFile}
      />

      <div className="w-full max-w-4xl max-h-[92dvh] rounded-xl border border-[#383d4c] bg-[#181a22] shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#2b2e38] px-3.5 sm:px-5 py-3 bg-[#1c1f28] shrink-0">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 min-w-0">
              <ImageIcon className="h-4 w-4 text-cyan-400 shrink-0" />
              <span className="truncate">メディア素材マネージャ（立ち絵・背景・音声）</span>
            </h3>
            <p className="text-[11px] text-gray-400 mt-0.5 truncate">
              実ファイルはIndexedDBへ保存され、JSONは軽量な参照メタデータのみ保持します。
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

        {/* Scrollable Body: Upload Dropzone, Filter Bar & Asset Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="p-3.5 sm:p-4 border-b border-[#262a35] bg-[#14161c] space-y-2.5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                handleFilesAdded(e.dataTransfer.files);
              }
            }}
            onClick={() => uploadInputRef.current?.click()}
            className={`rounded-lg border-2 border-dashed p-4 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-cyan-400 bg-cyan-950/30'
                : 'border-[#343a49] bg-[#181b23] hover:border-indigo-500/70 hover:bg-[#1d212b]'
            }`}
          >
            <Upload className="w-6 h-6 text-indigo-400 mx-auto mb-1.5" />
            <div className="text-xs font-semibold text-gray-200">
              クリックして画像・音声ファイルを選択、またはここにドラッグ＆ドロップ
            </div>
            <div className="text-[11px] text-gray-400 mt-0.5">
              対応形式: PNG / JPG / WEBP / SVG / MP3 / WAV / OGG / M4A
            </div>
          </div>

          {uploadError && (
            <div className="rounded border border-rose-700/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              {uploadError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setFilterKind('all')}
                className={`px-2.5 py-1 rounded text-xs font-medium ${
                  filterKind === 'all'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[#20242f] text-gray-300 hover:bg-[#2a2f3d]'
                }`}
              >
                すべて ({story.assets.length})
              </button>
              {ASSET_KINDS.map((k) => {
                const count = story.assets.filter((a) => a.kind === k).length;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilterKind(k)}
                    className={`px-2.5 py-1 rounded text-xs font-medium ${
                      filterKind === k
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[#20242f] text-gray-300 hover:bg-[#2a2f3d]'
                    }`}
                  >
                    {KIND_LABELS[k]} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Asset Grid */}
        <div className="p-3.5 sm:p-4 space-y-2.5">
          {filteredAssets.length === 0 ? (
            <div className="text-center py-12 text-xs text-gray-500 border border-dashed border-[#2b2f3b] rounded-lg">
              登録されている素材はありません。上のエリアから画像・音声をアップロードしてください。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredAssets.map((asset) => {
                const isImage = asset.kind === 'background' || asset.kind === 'portrait' || asset.mime_type.startsWith('image/');
                const isAudio = asset.kind.startsWith('audio_') || asset.mime_type.startsWith('audio/');
                const blobUrl = previewUrls[asset.id];
                const hasBlob = storedIds.has(asset.id);

                return (
                  <div
                    key={asset.id}
                    data-testid={`asset-card-${asset.id}`}
                    className="rounded-lg border border-[#2d3240] bg-[#14171f] p-3 flex flex-col gap-2.5"
                  >
                    <div className="flex items-start gap-3">
                      {/* Preview Thumbnail */}
                      <div className="w-20 h-20 rounded border border-[#2a2e3a] bg-[#0e1016] flex items-center justify-center shrink-0 overflow-hidden">
                        {isImage && blobUrl ? (
                          <img
                            src={blobUrl}
                            alt={asset.name}
                            className="w-full h-full object-cover"
                          />
                        ) : isAudio ? (
                          <button
                            type="button"
                            disabled={!blobUrl}
                            onClick={() => togglePlayAudio(asset.id)}
                            className="w-full h-full flex flex-col items-center justify-center gap-1 text-emerald-300 hover:bg-[#1a222c] disabled:opacity-40"
                            title={blobUrl ? '試聴再生/停止' : '実体ファイル未読込'}
                          >
                            {playingAudioId === asset.id ? (
                              <Square className="w-5 h-5 text-amber-400" />
                            ) : asset.kind === 'audio_bgm' ? (
                              <Music className="w-5 h-5" />
                            ) : asset.kind === 'audio_voice' ? (
                              <Mic className="w-5 h-5" />
                            ) : (
                              <Volume2 className="w-5 h-5" />
                            )}
                            <span className="text-[10px]">
                              {playingAudioId === asset.id ? '停止' : '試聴'}
                            </span>
                          </button>
                        ) : (
                          <ImageIcon className="w-6 h-6 text-gray-600" />
                        )}
                      </div>

                      {/* Metadata Fields */}
                      <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={asset.name}
                            onChange={(e) =>
                              onUpsertAsset({ ...asset, name: e.target.value })
                            }
                            className="flex-1 min-w-0 rounded border border-[#343946] bg-[#1d2028] px-2 py-1 text-xs font-semibold text-white focus:border-indigo-500 focus:outline-none"
                          />
                          <select
                            value={asset.kind}
                            onChange={(e) => {
                              const nextKind = e.target.value as StoryAssetKind;
                              const origFilename = asset.relative_path.split('/').pop() || `${asset.name}.bin`;
                              onUpsertAsset({
                                ...asset,
                                kind: nextKind,
                                relative_path: buildAssetRelativePath(nextKind, origFilename),
                              });
                            }}
                            className="rounded border border-[#343946] bg-[#1d2028] px-1.5 py-1 text-[11px] text-indigo-300"
                          >
                            {ASSET_KINDS.map((k) => (
                              <option key={k} value={k}>
                                {KIND_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="text-[10px] font-mono text-gray-400 truncate">
                          {asset.relative_path}
                          {typeof asset.size_bytes === 'number' &&
                            ` · ${(asset.size_bytes / 1024).toFixed(1)} KB`}
                        </div>

                        {(asset.kind === 'portrait' || asset.kind === 'audio_voice') && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              value={asset.character_id ?? ''}
                              list="asset-character-list"
                              onChange={(e) =>
                                onUpsertAsset({
                                  ...asset,
                                  character_id: e.target.value || undefined,
                                })
                              }
                              placeholder="キャラ名 (例: Alice)"
                              className="rounded border border-[#343946] bg-[#1d2028] px-2 py-0.5 text-[11px] text-gray-200"
                            />
                            <input
                              type="text"
                              value={asset.expression ?? ''}
                              onChange={(e) =>
                                onUpsertAsset({
                                  ...asset,
                                  expression: e.target.value || undefined,
                                })
                              }
                              placeholder="表情 (例: 笑顔)"
                              className="rounded border border-[#343946] bg-[#1d2028] px-2 py-0.5 text-[11px] text-gray-200"
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Footer Status & Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#232733] text-[11px]">
                      <div className="flex items-center gap-1.5">
                        {!hasBlob ? (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                            <span>ローカル実体なし（再読込が必要）</span>
                          </span>
                        ) : (
                          <span className="text-emerald-300/90">ブラウザに保存済み</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            replaceTargetIdRef.current = asset.id;
                            replaceInputRef.current?.click();
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#353a47] bg-[#20242f] px-2 py-1 text-gray-200 hover:bg-[#2a2f3d]"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>差替</span>
                        </button>

                        {onInsertCueForAsset && hasActiveScene && asset.kind !== 'other' && (
                          <button
                            type="button"
                            onClick={() => {
                              onInsertCueForAsset(asset);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 rounded border border-indigo-600/70 bg-indigo-950/60 px-2 py-1 text-indigo-200 hover:bg-indigo-900/60"
                          >
                            <Plus className="w-3 h-3" />
                            <span>シーンへ挿入</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={async () => {
                            await deleteAssetBlob(story.work_id, asset.id);
                            onDeleteAsset(asset.id);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-rose-900/60 bg-rose-950/30 px-2 py-1 text-rose-300 hover:bg-rose-900/50"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <datalist id="asset-character-list">
            {knownCharacters.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        </div>

        {/* Footer */}
        <div className="border-t border-[#2b2e38] px-3.5 sm:px-5 py-3 bg-[#161820] flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <span className="text-gray-400 min-w-0 text-[11px] sm:text-xs">
            別PC・Desktopへ素材ごと持ち運ぶ場合は編集用パッケージ (.axral-story.zip) を保存してください。
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {onExportProjectPackage && (
              <button
                type="button"
                data-testid="asset-export-package-btn"
                onClick={onExportProjectPackage}
                className="inline-flex items-center gap-1.5 rounded border border-cyan-700/60 bg-cyan-950/60 px-3 py-1.5 text-cyan-200 hover:bg-cyan-900/60 font-medium whitespace-nowrap"
              >
                <Package className="h-3.5 w-3.5 text-cyan-400" />
                <span>パッケージ保存 (.zip)</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#373c49] bg-[#22252f] px-4 py-1.5 text-gray-200 hover:bg-[#2b303d] shrink-0 whitespace-nowrap"
            >
              閉じる
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
export default AssetManagerModal;
