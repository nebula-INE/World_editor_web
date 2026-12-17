import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
  Bug,
  ChevronRight,
  Flag,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Image as ImageIcon,
  Music,
  Clock,
  GitBranch,
  User,
  X,
} from 'lucide-react';
import type { AxralStoryV2, FlagValue, PortraitPosition, StoryAsset, StoryBlockV2 } from '../core/story-v2';
import {
  advanceStep,
  createRuntimeState,
  findEndingById,
  findSceneById,
  getAvailableChoices,
  getPlayerBlocks,
  selectChoice,
  stepBackToLastChoice,
  type RuntimeState,
} from '../core/story-runtime';
import { getAssetBlob } from '../core/story-assets';
import { renderRubyText } from '../core/story-formatters';

interface StoryPreviewPlayerProps {
  story: AxralStoryV2;
  initialSceneId?: string | null;
  onJumpToScene?: (sceneId: string) => void;
  onOpenGraph?: () => void;
}

const POSITION_CLASSES: Record<PortraitPosition, string> = {
  left: 'left-4 sm:left-10 justify-start',
  center: 'left-1/2 -translate-x-1/2 justify-center',
  right: 'right-4 sm:right-10 justify-end',
};

function describeCueBlock(block: StoryBlockV2, assetsById: Map<string, StoryAsset>): string {
  if (block.text.trim()) return block.text;
  if (block.type === 'visual_cue' && block.cue?.visual) {
    const v = block.cue.visual;
    const assetName = v.asset_id ? assetsById.get(v.asset_id)?.name ?? v.asset_id : '';
    if (v.action === 'show_bg') return `背景切替: ${assetName || '未設定'}`;
    if (v.action === 'clear_bg') return '背景クリア';
    if (v.action === 'show_portrait') {
      return `立ち絵表示 (${v.position ?? 'center'}): ${v.character_id || assetName || 'キャラクター'}`;
    }
    return `立ち絵非表示 (${v.position ?? 'center'})`;
  }
  if (block.type === 'audio_cue' && block.cue?.audio) {
    const a = block.cue.audio;
    const assetName = a.asset_id ? assetsById.get(a.asset_id)?.name ?? a.asset_id : '';
    if (a.action === 'play_bgm') return `BGM再生: ${assetName || '未設定'}`;
    if (a.action === 'stop_bgm') return 'BGM停止';
    if (a.action === 'play_se') return `効果音: ${assetName || '未設定'}`;
    return `ボイス再生: ${assetName || '未設定'}`;
  }
  if (block.type === 'transition' && block.cue?.transition) {
    return `トランジション (${block.cue.transition.style}, ${block.cue.transition.duration_ms ?? 350}ms)`;
  }
  if (block.type === 'wait' && block.cue?.wait) {
    return `待機 (${block.cue.wait.duration_ms}ms)`;
  }
  return '演出キュー';
}

export const StoryPreviewPlayer: React.FC<StoryPreviewPlayerProps> = ({
  story,
  initialSceneId,
  onJumpToScene,
  onOpenGraph,
}) => {
  const [startSceneId, setStartSceneId] = useState<string>(
    initialSceneId || story.entry_scene_id || story.chapters[0]?.scenes[0]?.id || ''
  );
  const [runtimeState, setRuntimeState] = useState<RuntimeState>(() =>
    createRuntimeState(story, { startSceneId: initialSceneId || story.entry_scene_id })
  );
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [showDebugger, setShowDebugger] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [transitionEffect, setTransitionEffect] = useState<'fade' | 'flash' | null>(null);
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});

  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const sfxAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const prevBgmIdRef = useRef<string | null>(null);

  const assetsById = useMemo(() => {
    const map = new Map<string, StoryAsset>();
    story.assets.forEach((a) => map.set(a.id, a));
    return map;
  }, [story.assets]);

  const allScenes = useMemo(
    () =>
      story.chapters.flatMap((ch) =>
        ch.scenes.map((sc) => ({ id: sc.id, title: sc.title, chapterTitle: ch.title }))
      ),
    [story.chapters]
  );

  // Sync startSceneId if entry_scene_id updates and current startSceneId doesn't exist
  useEffect(() => {
    const exists = allScenes.some((s) => s.id === startSceneId);
    if (!exists) {
      const nextStart = story.entry_scene_id || allScenes[0]?.id || '';
      setStartSceneId(nextStart);
      setRuntimeState(createRuntimeState(story, { startSceneId: nextStart || null }));
    }
  }, [allScenes, startSceneId, story]);

  // Load IndexedDB asset object URLs for live media preview
  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    (async () => {
      const entries: Record<string, string> = {};
      for (const asset of story.assets) {
        const blob = await getAssetBlob(story.work_id, asset.id);
        if (blob && active) {
          const url = URL.createObjectURL(blob);
          createdUrls.push(url);
          entries[asset.id] = url;
        }
      }
      if (active) {
        setAssetUrls(entries);
      } else {
        createdUrls.forEach((u) => URL.revokeObjectURL(u));
      }
    })();

    return () => {
      active = false;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [story.work_id, story.assets]);

  // Audio playback synchronization
  useEffect(() => {
    const bgmId = runtimeState.stage.bgm_asset_id;
    const bgmEl = bgmAudioRef.current;
    if (bgmEl) {
      if (!bgmId || isMuted || !assetUrls[bgmId]) {
        bgmEl.pause();
        if (!bgmId) {
          bgmEl.removeAttribute('src');
          prevBgmIdRef.current = null;
        }
      } else if (prevBgmIdRef.current !== bgmId || bgmEl.paused) {
        if (prevBgmIdRef.current !== bgmId) {
          bgmEl.src = assetUrls[bgmId];
          prevBgmIdRef.current = bgmId;
        }
        bgmEl.loop = runtimeState.stage.bgm_loop;
        bgmEl.play().catch(() => {});
      }
    }
  }, [runtimeState.stage.bgm_asset_id, runtimeState.stage.bgm_loop, isMuted, assetUrls]);

  useEffect(() => {
    const seId = runtimeState.stage.last_se_asset_id;
    if (seId && !isMuted && assetUrls[seId] && sfxAudioRef.current) {
      sfxAudioRef.current.src = assetUrls[seId];
      sfxAudioRef.current.currentTime = 0;
      sfxAudioRef.current.play().catch(() => {});
    }
  }, [runtimeState.stage.last_se_asset_id, runtimeState.current_block_index, runtimeState.current_node_id, isMuted, assetUrls]);

  useEffect(() => {
    const voiceId = runtimeState.stage.last_voice_asset_id;
    if (voiceId && !isMuted && assetUrls[voiceId] && voiceAudioRef.current) {
      voiceAudioRef.current.src = assetUrls[voiceId];
      voiceAudioRef.current.currentTime = 0;
      voiceAudioRef.current.play().catch(() => {});
    }
  }, [runtimeState.stage.last_voice_asset_id, runtimeState.current_block_index, runtimeState.current_node_id, isMuted, assetUrls]);

  // Transition animation trigger
  useEffect(() => {
    const tr = runtimeState.stage.transition;
    if (!tr || tr.style === 'cut') {
      setTransitionEffect(null);
      return;
    }
    setTransitionEffect(tr.style);
    const timer = window.setTimeout(() => setTransitionEffect(null), Math.min(1200, Math.max(180, tr.duration_ms)));
    return () => window.clearTimeout(timer);
  }, [runtimeState.stage.transition, runtimeState.current_block_index, runtimeState.current_node_id]);

  const currentScene =
    runtimeState.current_node_type === 'scene'
      ? findSceneById(story, runtimeState.current_node_id)
      : null;
  const currentEnding =
    runtimeState.current_node_type === 'ending'
      ? findEndingById(story, runtimeState.current_node_id)
      : null;

  const activeBlocks = useMemo(() => {
    if (currentScene) return getPlayerBlocks(currentScene.blocks);
    if (currentEnding) return getPlayerBlocks(currentEnding.blocks);
    return [];
  }, [currentScene, currentEnding]);

  const currentBlock: StoryBlockV2 | null = activeBlocks[runtimeState.current_block_index] ?? null;

  const evaluatedChoices = useMemo(
    () => getAvailableChoices(story, runtimeState),
    [story, runtimeState]
  );
  const visibleChoices = useMemo(
    () => evaluatedChoices.filter((c) => c.visible),
    [evaluatedChoices]
  );

  const handleRestart = (overrideSceneId?: string, flagOverrides?: Record<string, FlagValue>) => {
    const target = overrideSceneId ?? (startSceneId || story.entry_scene_id || null);
    prevBgmIdRef.current = null;
    setRuntimeState(
      createRuntimeState(story, {
        startSceneId: target,
        initialFlagOverrides: flagOverrides ?? runtimeState.flag_values,
      })
    );
  };

  const handleResetAll = (overrideSceneId?: string) => {
    const target = overrideSceneId ?? (startSceneId || story.entry_scene_id || null);
    prevBgmIdRef.current = null;
    setRuntimeState(createRuntimeState(story, { startSceneId: target }));
  };

  const handleAdvance = () => {
    setRuntimeState((prev) => advanceStep(story, prev));
  };

  const handleSelectChoice = (choiceId: string) => {
    setRuntimeState((prev) => selectChoice(story, prev, choiceId));
  };

  const handleStepBack = () => {
    setRuntimeState((prev) => stepBackToLastChoice(prev));
  };

  const handleOverrideFlag = (flagId: string, nextVal: FlagValue) => {
    setRuntimeState((prev) => ({
      ...prev,
      flag_values: { ...prev.flag_values, [flagId]: nextVal },
    }));
  };

  const bgAssetId = runtimeState.stage.background_asset_id;
  const bgUrl = bgAssetId ? assetUrls[bgAssetId] : undefined;
  const bgMeta = bgAssetId ? assetsById.get(bgAssetId) : undefined;
  const bgmMeta = runtimeState.stage.bgm_asset_id
    ? assetsById.get(runtimeState.stage.bgm_asset_id)
    : undefined;

  const isCueOnlyBlock =
    currentBlock &&
    (currentBlock.type === 'visual_cue' ||
      currentBlock.type === 'audio_cue' ||
      currentBlock.type === 'transition' ||
      currentBlock.type === 'wait');

  return (
    <div
      data-testid="story-preview-player"
      className="flex-1 flex flex-col xl:flex-row min-h-0 bg-[#0d1016] text-gray-100 overflow-hidden"
    >
      {/* Hidden native audio elements */}
      <audio ref={bgmAudioRef} className="hidden" />
      <audio ref={sfxAudioRef} className="hidden" />
      <audio ref={voiceAudioRef} className="hidden" />

      {/* Left/Center: Stage & Controls */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Player Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-[#2B2E36] bg-[#16181E] shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="preview-restart-btn"
              onClick={() => handleResetAll()}
              className="flex items-center gap-1.5 rounded border border-indigo-700/60 bg-indigo-950/60 px-2.5 py-1 text-xs font-semibold text-indigo-200 hover:bg-indigo-900/60 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-indigo-400" />
              <span>最初から</span>
            </button>

            <button
              type="button"
              data-testid="preview-back-btn"
              disabled={runtimeState.checkpoints.length === 0}
              onClick={handleStepBack}
              className="flex items-center gap-1.5 rounded border border-[#343946] bg-[#20242d] px-2.5 py-1 text-xs text-gray-200 hover:bg-[#2a2f3b] disabled:opacity-35 whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5 text-amber-400" />
              <span>前の選択へ戻る</span>
            </button>

            <label className="flex items-center gap-1.5 text-xs text-gray-400">
              <span className="hidden sm:inline whitespace-nowrap">開始シーン:</span>
              <select
                aria-label="開始シーンを選択"
                value={startSceneId}
                onChange={(e) => {
                  const id = e.target.value;
                  setStartSceneId(id);
                  handleResetAll(id);
                }}
                className="rounded border border-[#343946] bg-[#1d2028] px-2 py-1 text-xs text-gray-200 max-w-[140px] sm:max-w-[200px] focus:border-indigo-500 focus:outline-none"
              >
                {allScenes.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.chapterTitle} / {sc.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden 2xl:inline text-[11px] text-emerald-300/80 whitespace-nowrap">
              プレビュー中（編集データは変更されません）
            </span>

            {bgmMeta && (
              <span className="hidden lg:flex items-center gap-1 text-[11px] text-emerald-300 bg-[#1c222a] border border-emerald-800/50 rounded px-2 py-0.5 max-w-[150px] truncate">
                <Music className="w-3 h-3 shrink-0" />
                <span className="truncate">{bgmMeta.name}</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              className={`flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                isMuted
                  ? 'border-[#3a3f4d] bg-[#1d2028] text-gray-400'
                  : 'border-emerald-700/60 bg-emerald-950/40 text-emerald-200'
              }`}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span>{isMuted ? '音声OFF' : '音声ON'}</span>
            </button>

            <button
              type="button"
              data-testid="preview-debug-toggle"
              onClick={() => setShowDebugger((v) => !v)}
              className={`flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                showDebugger
                  ? 'border-cyan-600/70 bg-cyan-950/60 text-cyan-200'
                  : 'border-[#343946] bg-[#20242d] text-gray-300'
              }`}
            >
              <Bug className="w-3.5 h-3.5" />
              <span>デバッグ</span>
            </button>
          </div>
        </div>

        {/* Stage Viewport */}
        <div className="flex-1 p-2 sm:p-4 flex flex-col items-center justify-center min-h-0 overflow-y-auto">
          <div className="relative w-full max-w-4xl flex-1 max-h-[580px] min-h-[220px] sm:min-h-[260px] rounded-xl border border-[#2f3441] bg-[#0b0e15] overflow-hidden shadow-2xl flex flex-col justify-end">
            {/* Background Image or Atmospheric Fallback */}
            {bgUrl ? (
              <img
                src={bgUrl}
                alt={bgMeta?.name ?? '背景'}
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 25%, rgba(56, 74, 128, 0.28), rgba(11, 14, 21, 0.96) 72%)',
                }}
              />
            )}

            {/* Missing Background Asset Warning Badge */}
            {bgAssetId && !bgUrl && (
              <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 rounded bg-amber-950/90 border border-amber-700/70 px-2.5 py-1 text-[11px] text-amber-200">
                <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                <span>背景未読込: {bgMeta?.name ?? bgAssetId}</span>
              </div>
            )}

            {/* Top Stage Status Chip */}
            <div className="absolute top-3 right-3 z-20 flex items-center gap-2 text-[11px] text-gray-200 bg-black/70 border border-white/10 rounded px-2.5 py-1 backdrop-blur-sm">
              <span className="font-semibold truncate max-w-[200px]">
                {currentEnding ? `ENDING: ${currentEnding.title}` : currentScene?.title || '未設定'}
              </span>
              {activeBlocks.length > 0 && (
                <span className="font-mono text-gray-400 tabular-nums">
                  {runtimeState.current_block_index + 1}/{activeBlocks.length}
                </span>
              )}
            </div>

            {/* Portraits Layer (Left / Center / Right) */}
            <div className="absolute inset-x-0 bottom-20 sm:bottom-28 top-10 pointer-events-none z-10">
              {(['left', 'center', 'right'] as PortraitPosition[]).map((pos) => {
                const slot = runtimeState.stage.portraits[pos];
                if (!slot) return null;
                const url = assetUrls[slot.asset_id];
                const meta = assetsById.get(slot.asset_id);
                return (
                  <div
                    key={pos}
                    className={`absolute bottom-0 h-full flex flex-col items-center justify-end transition-opacity duration-300 motion-reduce:transition-none ${POSITION_CLASSES[pos]}`}
                  >
                    {url ? (
                      <img
                        src={url}
                        alt={slot.character_id || meta?.name || '立ち絵'}
                        className="max-h-full w-auto object-contain drop-shadow-2xl"
                      />
                    ) : (
                      <div className="w-28 sm:w-40 h-40 sm:h-52 max-h-full rounded-t-xl border border-indigo-500/40 bg-[#151a28]/85 backdrop-blur-sm flex flex-col items-center justify-center p-3 text-center">
                        <User className="w-10 h-10 text-indigo-400/80 mb-2" />
                        <span className="text-xs font-semibold text-white">
                          {slot.character_id || meta?.name || slot.asset_id}
                        </span>
                        {slot.expression && (
                          <span className="text-[10px] text-indigo-300 mt-1">
                            ({slot.expression})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Transition Overlay */}
            {transitionEffect && (
              <div
                className={`absolute inset-0 z-30 pointer-events-none transition-opacity duration-300 motion-reduce:hidden ${
                  transitionEffect === 'flash' ? 'bg-white/60' : 'bg-black/80'
                }`}
              />
            )}

            {/* Choice Overlay */}
            {runtimeState.status === 'awaiting_choice' && (
              <div
                data-testid="preview-choices-panel"
                className="relative z-20 mx-auto w-full max-w-xl max-h-[75%] overflow-y-auto px-3 sm:px-4 pb-3 sm:pb-4 space-y-2"
              >
                <div className="text-center text-[11px] font-semibold uppercase tracking-wider text-indigo-200 drop-shadow">
                  選択肢を選んでください
                </div>
                <div className="space-y-2">
                  {visibleChoices.map((item) => (
                    <button
                      key={item.choice.id}
                      type="button"
                      disabled={!item.enabled}
                      data-testid={`preview-choice-${item.choice.id}`}
                      onClick={() => handleSelectChoice(item.choice.id)}
                      className={`w-full text-left rounded-lg border px-4 py-2.5 transition-all flex items-center justify-between gap-3 backdrop-blur-md ${
                        item.enabled
                          ? 'border-indigo-400/60 bg-[#121726]/90 hover:bg-indigo-600/80 hover:border-indigo-300 text-white shadow-lg cursor-pointer'
                          : 'border-gray-700/70 bg-[#111319]/85 text-gray-400 cursor-not-allowed'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold">{item.choice.label}</div>
                        {!item.enabled && (
                          <div className="text-[11px] text-amber-300/90 mt-0.5 flex items-center gap-1">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>{item.reason}</span>
                          </div>
                        )}
                      </div>
                      {item.enabled && <ChevronRight className="w-4 h-4 text-indigo-300 shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Error or Blocked State */}
            {(runtimeState.status === 'error' || runtimeState.status === 'blocked') && (
              <div className="relative z-20 m-auto max-w-md rounded-xl border border-rose-700/70 bg-[#161116]/95 p-5 text-center space-y-3 shadow-2xl">
                <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                <h4 className="text-sm font-bold text-white">
                  {runtimeState.status === 'error' ? 'シナリオ実行エラー' : '進行できない終端'}
                </h4>
                <p className="text-xs text-gray-300 leading-relaxed">
                  {runtimeState.error_message || 'この先へ進む選択肢が見つかりません。'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {runtimeState.checkpoints.length > 0 && (
                    <button
                      type="button"
                      onClick={handleStepBack}
                      className="rounded bg-[#252936] hover:bg-[#313646] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      前の選択へ戻る
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleResetAll()}
                    className="rounded bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    最初からやり直す
                  </button>
                  {onOpenGraph && (
                    <button
                      type="button"
                      onClick={onOpenGraph}
                      className="rounded border border-cyan-600/70 bg-cyan-950/50 hover:bg-cyan-900/50 px-3 py-1.5 text-xs font-semibold text-cyan-200"
                    >
                      グラフで接続を確認
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Ending Card */}
            {runtimeState.status === 'ended' && currentEnding && (
              <div
                data-testid="preview-ending-card"
                className="relative z-20 mx-auto mb-3 sm:mb-4 w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] max-w-xl max-h-[82%] overflow-y-auto rounded-xl border border-emerald-600/60 bg-[#0f1715]/92 p-4 sm:p-5 text-center space-y-2.5 backdrop-blur-md shadow-2xl"
              >
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>ENDING REACHED</span>
                  {currentEnding.route_id && <span className="font-mono">· {currentEnding.route_id}</span>}
                </div>
                <h3 className="text-lg font-bold text-white">{currentEnding.title}</h3>
                {currentEnding.summary && (
                  <p className="text-xs text-gray-300 leading-relaxed">{currentEnding.summary}</p>
                )}
                {currentBlock && currentBlock.text.trim() && (
                  <div className="rounded border border-emerald-800/50 bg-black/40 p-3 text-xs text-gray-100 text-left leading-relaxed">
                    {renderRubyText(currentBlock.text)}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {runtimeState.checkpoints.length > 0 && (
                    <button
                      type="button"
                      onClick={handleStepBack}
                      className="rounded border border-[#3a4152] bg-[#1f2430] hover:bg-[#2a3040] px-3 py-1.5 text-xs font-semibold text-gray-200"
                    >
                      前の選択へ戻る
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleResetAll()}
                    className="rounded bg-emerald-600 hover:bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    最初からプレイ
                  </button>
                </div>
              </div>
            )}

            {/* Bottom Scrim-Backed Dialogue / Narration Box */}
            {runtimeState.status === 'playing' && (
              <div
                data-testid="preview-dialogue-box"
                onClick={handleAdvance}
                className="relative z-20 bg-gradient-to-t from-black/95 via-black/85 to-black/35 px-4 sm:px-6 pt-6 pb-4 sm:pb-5 cursor-pointer select-text border-t border-white/10"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    {currentBlock?.type === 'dialogue' && (currentBlock.speaker_name || currentBlock.character_id) && (
                      <span className="rounded bg-indigo-600/90 px-2.5 py-0.5 text-xs font-bold text-white shadow">
                        {currentBlock.speaker_name || currentBlock.character_id}
                      </span>
                    )}
                    {currentBlock?.expression && (
                      <span className="text-[11px] text-indigo-200/90">
                        [{currentBlock.expression}]
                      </span>
                    )}
                    {currentBlock?.type === 'narration' && (
                      <span className="text-[11px] font-semibold text-cyan-300">ナレーション</span>
                    )}
                    {currentBlock?.type === 'direction' && (
                      <span className="text-[11px] font-semibold text-emerald-300">ト書き / 演出</span>
                    )}
                    {isCueOnlyBlock && (
                      <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>演出キュー</span>
                      </span>
                    )}
                  </div>

                  {runtimeState.stage.wait_ms && (
                    <span className="text-[11px] font-mono text-amber-300 tabular-nums">
                      WAIT {runtimeState.stage.wait_ms}ms
                    </span>
                  )}
                </div>

                <div className="min-h-[60px] text-sm sm:text-base leading-relaxed text-gray-100 whitespace-pre-wrap">
                  {currentBlock
                    ? isCueOnlyBlock
                      ? describeCueBlock(currentBlock, assetsById)
                      : renderRubyText(currentBlock.text)
                    : '（本文ブロックがありません）'}
                </div>

                <div className="flex items-center justify-between pt-2 text-[11px] text-gray-400">
                  {currentScene && onJumpToScene ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onJumpToScene(currentScene.id);
                      }}
                      className="text-indigo-300 hover:text-indigo-200 hover:underline"
                    >
                      このシーンをエディタで開く
                    </button>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    data-testid="preview-next-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAdvance();
                    }}
                    className="inline-flex items-center gap-1 rounded bg-indigo-600/90 hover:bg-indigo-500 px-3 py-1 text-xs font-semibold text-white shadow"
                  >
                    <Play className="w-3 h-3" />
                    <span>次へ</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Runtime Debugger */}
      {showDebugger && (
        <aside
          data-testid="preview-debugger-panel"
          className="w-full xl:w-96 border-t xl:border-t-0 xl:border-l border-[#2B2E36] bg-[#14161D] flex flex-col shrink-0 max-h-[42dvh] xl:max-h-none overflow-hidden"
        >
          <div className="px-3 sm:px-4 py-2 border-b border-[#2B2E36] bg-[#181B22] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-200 min-w-0">
              <Bug className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">ランタイム・デバッガ</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] font-mono text-gray-400 uppercase">{runtimeState.status}</span>
              <button
                type="button"
                onClick={() => setShowDebugger(false)}
                className="xl:hidden p-1 rounded text-gray-400 hover:text-white hover:bg-[#252934]"
                title="デバッガを閉じる"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
            {/* Execution Position */}
            <div className="rounded border border-[#2a2e39] bg-[#181b23] p-2.5 space-y-1">
              <div className="text-[11px] font-semibold text-gray-400">現在位置</div>
              <div className="font-mono text-gray-100">
                {runtimeState.current_node_type ?? 'none'}: {runtimeState.current_node_id ?? '—'}
              </div>
              <div className="text-[11px] text-gray-400 font-mono tabular-nums">
                Block #{runtimeState.current_block_index + 1} / {activeBlocks.length} · 戻れる分岐点:{' '}
                {runtimeState.checkpoints.length}
              </div>
            </div>

            {/* Live Flags & Test Overrides */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-semibold text-gray-200">
                  <Flag className="w-3.5 h-3.5 text-indigo-400" />
                  <span>フラグ状態（テスト上書き可）</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRestart(runtimeState.current_node_id ?? undefined, runtimeState.flag_values)}
                  className="text-[10px] text-indigo-300 hover:underline"
                >
                  現フラグで再評価
                </button>
              </div>

              {story.flags.length === 0 ? (
                <div className="text-[11px] text-gray-500 border border-dashed border-[#2b2f3a] rounded p-2.5">
                  フラグが未定義です。シナリオグラフで定義できます。
                </div>
              ) : (
                <div className="space-y-1.5">
                  {story.flags.map((flag) => {
                    const val = runtimeState.flag_values[flag.id];
                    return (
                      <div
                        key={flag.id}
                        className="rounded border border-[#2b2f3b] bg-[#181b23] px-2.5 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-gray-200 truncate">{flag.name}</div>
                          <div className="text-[10px] font-mono text-gray-500">
                            {flag.id} ({flag.type})
                          </div>
                        </div>

                        {flag.type === 'boolean' ? (
                          <button
                            type="button"
                            onClick={() => handleOverrideFlag(flag.id, !Boolean(val))}
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                              val
                                ? 'bg-emerald-900/70 text-emerald-200 border border-emerald-700/60'
                                : 'bg-[#232732] text-gray-300 border border-[#363c4b]'
                            }`}
                          >
                            {String(Boolean(val))}
                          </button>
                        ) : flag.type === 'number' ? (
                          <input
                            type="number"
                            value={typeof val === 'number' ? val : 0}
                            onChange={(e) => handleOverrideFlag(flag.id, Number(e.target.value || 0))}
                            className="w-20 rounded border border-[#343946] bg-[#111319] px-2 py-0.5 text-right font-mono text-xs text-white tabular-nums"
                          />
                        ) : flag.type === 'string_list' ? (
                          <input
                            type="text"
                            value={Array.isArray(val) ? val.join(', ') : ''}
                            onChange={(e) =>
                              handleOverrideFlag(
                                flag.id,
                                e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean)
                              )
                            }
                            className="w-28 rounded border border-[#343946] bg-[#111319] px-2 py-0.5 font-mono text-[11px] text-white"
                          />
                        ) : (
                          <input
                            type="text"
                            value={typeof val === 'string' ? val : ''}
                            onChange={(e) => handleOverrideFlag(flag.id, e.target.value)}
                            className="w-28 rounded border border-[#343946] bg-[#111319] px-2 py-0.5 font-mono text-[11px] text-white"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Choice Evaluation Breakdown */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-gray-200">
                <GitBranch className="w-3.5 h-3.5 text-purple-400" />
                <span>現在シーンの選択肢評価 ({evaluatedChoices.length})</span>
              </div>
              {evaluatedChoices.length === 0 ? (
                <div className="text-[11px] text-gray-500">このノードに出力選択肢はありません。</div>
              ) : (
                <div className="space-y-1.5">
                  {evaluatedChoices.map((item) => (
                    <div
                      key={item.choice.id}
                      className="rounded border border-[#2b2f3b] bg-[#181b23] p-2 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-gray-200 truncate">{item.choice.label}</span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                            item.enabled
                              ? 'bg-emerald-950/80 text-emerald-300'
                              : item.visible
                              ? 'bg-amber-950/80 text-amber-300'
                              : 'bg-gray-800 text-gray-400'
                          }`}
                        >
                          {item.enabled ? '選択可' : item.visible ? '無効表示' : '非表示'}
                        </span>
                      </div>
                      <div className="text-[10px] text-gray-400 flex items-center gap-1">
                        {item.enabled ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                        ) : (
                          <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                        )}
                        <span className="truncate">{item.reason}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Execution History */}
            <div className="space-y-2">
              <div className="font-semibold text-gray-200">遷移・効果ログ ({runtimeState.history.length})</div>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                {[...runtimeState.history].reverse().map((h, i) => (
                  <div
                    key={`${h.step}-${i}`}
                    className="rounded border border-[#252934] bg-[#161920] px-2 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-200 truncate">{h.title}</span>
                      <span className="font-mono text-[10px] text-gray-500 tabular-nums">#{h.step}</span>
                    </div>
                    <div className="text-[10px] text-gray-400 truncate">{h.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
export default StoryPreviewPlayer;
