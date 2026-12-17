import React, { useRef, useState, useMemo, useEffect } from 'react';
import {
  X,
  FilePlus2,
  FolderOpen,
  Save,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Sparkles,
  BookOpen,
  Film,
  Mic,
  Copy,
  Check,
  Download,
  AlertCircle,
  User,
  Volume2,
  Music,
  Split,
  FileText,
  Eye,
  CheckCircle2,
  Layers,
  ArrowRight,
  Maximize2,
  Minimize2,
  Printer,
  Clock,
  BarChart2,
  AlertTriangle,
  AlertOctagon,
  Info,
  ShieldAlert,
  LayoutGrid,
  Share2,
  Undo2,
  Redo2,
  Search,
  MapPin,
  Network,
  Zap,
  Menu,
  Image as ImageIcon,
  GitBranch,
  Play,
  ArrowUpRight,
  Package,
  Globe,
  Archive,
  ShieldCheck
} from 'lucide-react';
import { getLayerColor } from '../core/layers';
import { getPovColor } from '../core/pov';
import { SceneCorkboard } from './SceneCorkboard';
import { ScenarioGraphView } from './ScenarioGraphView';
import { StoryPreviewPlayer } from './StoryPreviewPlayer';
import { AssetManagerModal } from './AssetManagerModal';
import { MigrationBackupModal } from './MigrationBackupModal';
import { RelationshipGraphModal } from './RelationshipGraphModal';
import { ForeshadowingDrawer } from './ForeshadowingDrawer';
import { EntityHoverCard } from './EntityHoverCard';
import { SemanticSearchModal } from './SemanticSearchModal';
import { StoryExtractorDrawer } from './StoryExtractorDrawer';
import {
  extractWorldCandidatesFromStory,
  formatCandidatesToCodex,
} from '../core/story-world-extractor';
import {
  DEFAULT_FORESHADOWING_ITEMS,
  type ForeshadowingItem
} from '../core/foreshadowing';
import {
  WORK_KINDS,
  STORY_BLOCK_TYPES,
  type AxralStoryV1,
  type WorkKind,
} from '../core/story';
import {
  STORY_V2_BLOCK_TYPES,
  isStoryV2,
  migrateStoryV1ToV2,
  parseAnyStory,
  type AnyAxralStory,
  type AxralStoryV2,
  type AudioCuePayload,
  type PortraitPosition,
  type StoryAsset,
  type StoryBlockTypeV2,
  type StoryBlockV2,
  type TransitionCuePayload,
  type VisualCuePayload,
} from '../core/story-v2';
import {
  addAnyChapter,
  renameAnyChapter,
  reorderAnyChapter,
  deleteAnyChapter,
  addAnyScene,
  renameAnyScene,
  reorderAnyScene,
  deleteAnyScene,
  addAnyBlock,
  updateAnyBlock,
  reorderAnyBlock,
  deleteAnyBlock,
  upsertAsset,
  deleteAsset,
} from '../core/story-v2-editing';
import {
  isAnyStoryFilename,
  isStoryPackageFilename,
  parseAnyStoryFileText,
  serializeAnyStoryFile,
  storyFilenameForVersion,
  STORY_FILE_SUFFIX,
  STORY_PACKAGE_SUFFIX,
  STORY_V2_FILE_SUFFIX,
} from '../core/story-file';
import {
  STORY_TEMPLATES,
  STORY_V2_TEMPLATES,
  type StoryTemplateOption,
  type StoryV2TemplateOption,
} from '../core/story-templates';
import {
  renderRubyText,
  calculateStoryStats,
  inspectStoryCharacterConsistency
} from '../core/story-formatters';
import {
  formatAsStandardScreenplay,
  formatAsNovelText,
  exportStoryAsCsv,
  triggerFileDownload
} from '../core/story-export';
import { lintScriptConsistency, type ScriptLintIssue } from '../core/script-linter';
import { validateScenario, type ScenarioIssue } from '../core/scenario-validator';
import {
  blobToDataUrl,
  listAssetBlobIds,
  loadAllAssetBlobs,
  restoreAssetBlobs,
} from '../core/story-assets';
import { buildOfflineZipBundle, generateStandalonePlayerHtml } from '../core/story-bundle-export';
import {
  createV1BackupRecord,
  deleteV1BackupRecord,
  listV1Backups,
  markV1BackupDownloaded,
  restoreStoryFromV1Backup,
  saveV1BackupRecord,
  type StoryV1BackupRecord,
} from '../core/story-backup';
import {
  buildProjectPackageZip,
  parseProjectPackageZip,
  type ParsedProjectPackage,
} from '../core/story-package';
import type { AxralProjectV1 } from '../core/project';
import type { ContradictionDomain, QuickFixAction } from '../core/contradiction-compiler';
import { executeQuickFix } from '../core/quick-fixes';
import { ScriptAnalyticsModal } from './ScriptAnalyticsModal';
import { WorldBibleModal } from './WorldBibleModal';
import type { WorldModel } from '../core/models';
import type { ParseResult } from '../core/parser';
import type { WorldState, WorldStateEngine } from '../core/world_state';
import type { Event as WorldEvent } from '../core/events';

const STORY_DOMAIN_LABELS: Record<ContradictionDomain, string> = {
  logic_temporal: '論理・時系列',
  spatial_layer: '空間・レイヤー',
  prose_attribute: '本文・属性',
  epistemic_pov: '視点・秘密',
};

interface StoryAuthoringProps {
  onClose: () => void;
  worldModel?: WorldModel | WorldState;
  parseResult?: ParseResult;
  engine?: WorldStateEngine | null;
  events?: WorldEvent[];
  allLayers?: string[];
  externalStory?: AnyAxralStory | null;
  initialSelectedSceneId?: string | null;
  onStoryChange?: (story: AnyAxralStory) => void;
  onApplyQuickFix?: (fix: QuickFixAction) => void;
  onOpenImpactMap?: (diagnosticId?: string | null) => void;
  onAddEntityToWorld?: (entityName: string, layer?: string) => void;
  onAddRelationToWorld?: (source: string, target: string, relType: string) => void;
  onAddBatchCodex?: (codexText: string) => void;
  getWorldProjectSnapshot?: () => AxralProjectV1;
  onRestoreWorldProject?: (project: AxralProjectV1) => void;
  onRestoreForeshadowing?: (items: ForeshadowingItem[]) => void;
}

const uid = () => globalThis.crypto?.randomUUID?.() ?? `axral-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const WORK_KIND_LABELS: Record<WorkKind, { label: string; desc: string }> = {
  screenplay: { label: '映画・アニメ脚本', desc: '柱・ト書き・台詞で構成する映像用フォーマット' },
  audio_drama: { label: '舞台劇・音声ドラマ台本', desc: '役名、台詞、効果音(SE)、劇伴(BGM)に特化した台本' },
  novel: { label: '小説・ライトノベル', desc: '地の文、会話文、ルビ記法、縦書き表示に対応' },
  game_scenario: { label: 'マダミス・分岐ゲーム', desc: '手がかり調査、全体議論、選択肢分岐を含む構成' },
  trpg_scenario: { label: 'TRPGシナリオ', desc: 'ハンドアウト、マップシーン、判定指示を含む構成' },
  storyboard: { label: '絵コンテ・プロット', desc: '各カットの構図や演出メモを並べたプロット' }
};

const BLOCK_TYPE_CONFIG: Record<StoryBlockTypeV2, { label: string; color: string; badge: string }> = {
  direction: { label: 'ト書き・柱・演出', color: 'border-emerald-600/50 bg-emerald-950/20 text-emerald-200', badge: 'ト書き' },
  dialogue: { label: '台詞（セリフ）', color: 'border-indigo-600/50 bg-indigo-950/25 text-indigo-200', badge: '台詞' },
  prose: { label: '地の文', color: 'border-slate-600/50 bg-slate-900/30 text-slate-200', badge: '地の文' },
  narration: { label: 'ナレーション', color: 'border-cyan-600/50 bg-cyan-950/20 text-cyan-200', badge: 'ナレーション' },
  note: { label: '制作メモ・配役', color: 'border-amber-600/50 bg-amber-950/20 text-amber-200', badge: 'メモ' },
  visual_cue: { label: '視覚演出キュー (背景/立ち絵)', color: 'border-teal-600/50 bg-teal-950/20 text-teal-200', badge: '視覚キュー' },
  audio_cue: { label: '音響演出キュー (BGM/SE/音声)', color: 'border-emerald-600/50 bg-emerald-950/20 text-emerald-200', badge: '音響キュー' },
  transition: { label: '画面トランジション', color: 'border-purple-600/50 bg-purple-950/20 text-purple-200', badge: '遷移演出' },
  wait: { label: 'ウェイト (間・待機)', color: 'border-amber-600/50 bg-amber-950/20 text-amber-200', badge: '待機' },
};

export const StoryAuthoring: React.FC<StoryAuthoringProps> = ({
  onClose,
  worldModel,
  parseResult,
  engine,
  events = [],
  allLayers = ['Su-ken', 'Kan-ken', 'An-ken', 'Ki-ken'],
  externalStory,
  initialSelectedSceneId,
  onStoryChange,
  onApplyQuickFix,
  onOpenImpactMap,
  onAddEntityToWorld,
  onAddRelationToWorld,
  onAddBatchCodex,
  getWorldProjectSnapshot,
  onRestoreWorldProject,
  onRestoreForeshadowing
}) => {
  // Story State: Default with externalStory, localStorage, or 3-act template
  const [story, setStory] = useState<AnyAxralStory>(() => {
    if (externalStory) return externalStory;
    try {
      const saved = localStorage.getItem('axral_active_story');
      if (saved) return parseAnyStory(JSON.parse(saved));
    } catch {}
    return STORY_TEMPLATES[0].create('新しいシナリオ作品');
  });

  const isV2 = isStoryV2(story);

  // Ensure parent App stays aware of initial story when StoryAuthoring opens
  useEffect(() => {
    onStoryChange?.(story);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external story updates (e.g. from QuickFixes applied in BottomPanel or ImpactMapModal)
  useEffect(() => {
    if (externalStory && externalStory !== story) {
      setStory(externalStory);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalStory]);

  const savedSnapshot = useRef<string>(serializeAnyStoryFile(story));
  const isDirty = () => {
    try {
      return serializeAnyStoryFile(story) !== savedSnapshot.current;
    } catch {
      return true;
    }
  };

  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(story.chapters[0]?.id ?? null);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(initialSelectedSceneId || story.chapters[0]?.scenes[0]?.id || null);

  useEffect(() => {
    if (!initialSelectedSceneId) return;
    for (const ch of story.chapters) {
      if (ch.scenes.some(s => s.id === initialSelectedSceneId)) {
        setSelectedChapterId(ch.id);
        setSelectedSceneId(initialSelectedSceneId);
        break;
      }
    }
  }, [initialSelectedSceneId, story.chapters]);

  // Active view tab in right pane: 'screenplay' | 'vertical' | 'consistency'
  const [previewTab, setPreviewTab] = useState<'screenplay' | 'vertical' | 'consistency'>('screenplay');

  // Mobile/Tablet (< lg) Studio column switcher, drawer & collapsible scene metadata
  const [mobileStudioTab, setMobileStudioTab] = useState<'outline' | 'editor' | 'preview'>('editor');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showSceneMeta, setShowSceneMeta] = useState(false);

  // View Mode: 'editor' | 'corkboard' | 'graph' | 'preview'
  const [viewMode, setViewMode] = useState<'editor' | 'corkboard' | 'graph' | 'preview'>('editor');
  const [previewStartSceneId, setPreviewStartSceneId] = useState<string | null>(null);

  // Zen Mode (Focus Mode) state
  const [isZenMode, setIsZenMode] = useState(false);

  // Modals & Drawers state
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isAssetManagerOpen, setIsAssetManagerOpen] = useState(false);
  const [isBundlingExport, setIsBundlingExport] = useState(false);
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [isWorldBibleOpen, setIsWorldBibleOpen] = useState(false);
  const [isRelationshipModalOpen, setIsRelationshipModalOpen] = useState(false);
  const [isForeshadowingDrawerOpen, setIsForeshadowingDrawerOpen] = useState(false);
  const [initialFocusedEntity, setInitialFocusedEntity] = useState<string | null>(null);
  const [selectedIssueBlockId, setSelectedIssueBlockId] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<string | null>(null);

  // Foreshadowing items state (persisted)
  const [foreshadowingItems, setForeshadowingItems] = useState<ForeshadowingItem[]>(() => {
    try {
      const saved = localStorage.getItem('axral_foreshadowing_items');
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_FORESHADOWING_ITEMS.map((item, idx) => ({
      ...item,
      setupSceneId: story.chapters[0]?.scenes[idx % (story.chapters[0]?.scenes.length || 1)]?.id || ''
    }));
  });

  const handleUpdateForeshadowingItems = (items: ForeshadowingItem[]) => {
    setForeshadowingItems(items);
    localStorage.setItem('axral_foreshadowing_items', JSON.stringify(items));
  };

  // File input ref
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusMessage, setStatusMessage] = useState<string>('台本エディタが準備完了しました。');

  // Story Undo / Redo History Stack
  const [storyHistory, setStoryHistory] = useState<AnyAxralStory[]>([story]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [isSemanticSearchOpen, setIsSemanticSearchOpen] = useState(false);
  const [isExtractorOpen, setIsExtractorOpen] = useState(false);
  const [storedAssetIds, setStoredAssetIds] = useState<Set<string>>(new Set());

  // v1 -> v2 Migration Backup Vault & Package Export/Import state
  const [migrationModalMode, setMigrationModalMode] = useState<'confirm' | 'backups' | null>(null);
  const [pendingMigrationView, setPendingMigrationView] = useState<'graph' | 'preview' | null>(null);
  const [v1Backups, setV1Backups] = useState<StoryV1BackupRecord[]>(() => listV1Backups());
  const [includeWorldInPackage, setIncludeWorldInPackage] = useState<boolean>(true);
  const [pendingWorldPackageRestore, setPendingWorldPackageRestore] = useState<ParsedProjectPackage | null>(null);

  useEffect(() => {
    let active = true;
    if (!isV2) {
      setStoredAssetIds(new Set());
      return;
    }
    listAssetBlobIds(story.work_id).then((ids) => {
      if (active) setStoredAssetIds(ids);
    });
    return () => {
      active = false;
    };
  }, [isV2, story.work_id, isAssetManagerOpen, isExportModalOpen]);

  // Auto-extracted candidates from current story prose/dialogue vs world model
  const extractionReport = useMemo(() => {
    return extractWorldCandidatesFromStory(story, worldModel as any);
  }, [story, worldModel]);

  const handleStoryUndo = () => {
    if (historyIndex > 0) {
      const prev = storyHistory[historyIndex - 1];
      setHistoryIndex(historyIndex - 1);
      setStory(prev);
      localStorage.setItem('axral_active_story', JSON.stringify(prev));
      onStoryChange?.(prev);
      setStatusMessage('操作を元に戻しました。');
    }
  };

  const handleStoryRedo = () => {
    if (historyIndex < storyHistory.length - 1) {
      const next = storyHistory[historyIndex + 1];
      setHistoryIndex(historyIndex + 1);
      setStory(next);
      localStorage.setItem('axral_active_story', JSON.stringify(next));
      onStoryChange?.(next);
      setStatusMessage('操作をやり直しました。');
    }
  };

  // Keyboard shortcut listener (Escape, Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (e.key === 'Escape') {
        if (isMobileMenuOpen) setIsMobileMenuOpen(false);
        if (isZenMode) setIsZenMode(false);
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSemanticSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isZenMode, isMobileMenuOpen, historyIndex, storyHistory]);

  // Save to localStorage and push to history
  const mutateStory = (fn: (current: AnyAxralStory) => AnyAxralStory) => {
    try {
      const next = fn(story);
      setStory(next);
      localStorage.setItem('axral_active_story', JSON.stringify(next));
      onStoryChange?.(next);
      setStoryHistory(prev => {
        const sliced = prev.slice(0, historyIndex + 1);
        if (sliced.length >= 40) sliced.shift();
        return [...sliced, next];
      });
      setHistoryIndex(prev => Math.min(39, prev + 1));
      setStatusMessage('変更を反映しました。');
    } catch (e) {
      setStatusMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const mutateV2 = (fn: (current: AxralStoryV2) => AxralStoryV2) => {
    mutateStory((current) => {
      if (!isStoryV2(current)) return current;
      return fn(current);
    });
  };

  const handleQuickFixClick = (fix: QuickFixAction) => {
    if (onApplyQuickFix) {
      onApplyQuickFix(fix);
      setStatusMessage(`修正を適用しました: ${fix.label}`);
      return;
    }
    const res = executeQuickFix(fix, { editorText: '', events, story });
    if (res.nextStory) {
      mutateStory(() => res.nextStory!);
    }
    setStatusMessage(res.summary);
  };

  // Active Chapter and Scene
  const currentChapter = story.chapters.find(c => c.id === selectedChapterId) ?? story.chapters[0];
  const currentScene = currentChapter?.scenes.find(s => s.id === selectedSceneId) ?? currentChapter?.scenes[0];

  // Story Metrics
  const stats = useMemo(() => calculateStoryStats(story), [story]);

  const [authoringLayerFilter, setAuthoringLayerFilter] = useState<string>('all');

  // World Characters list with layer information
  const charactersWithLayer = useMemo(() => {
    const list: { name: string; layer: string; id: string }[] = [];
    if (worldModel?.entities) {
      for (const ent of Object.values(worldModel.entities)) {
        if (ent.type === 'Character' || ent.name) {
          list.push({
            name: ent.name,
            layer: ent.layer || '未分類',
            id: ent.id
          });
        }
      }
    }
    return list;
  }, [worldModel]);

  const authoringLayers = useMemo(() => {
    const s = new Set<string>();
    charactersWithLayer.forEach(c => s.add(c.layer));
    return Array.from(s);
  }, [charactersWithLayer]);

  const filteredCharacters = useMemo(() => {
    if (authoringLayerFilter === 'all') return charactersWithLayer;
    return charactersWithLayer.filter(c => c.layer === authoringLayerFilter);
  }, [charactersWithLayer, authoringLayerFilter]);

  const knownCharacters = useMemo(() => {
    return Array.from(new Set(charactersWithLayer.map(c => c.name)));
  }, [charactersWithLayer]);

  // Lore Consistency findings
  const consistencyReport = useMemo(() => {
    return inspectStoryCharacterConsistency(story, worldModel);
  }, [story, worldModel]);

  // Real-time Script Inconsistency Linter (4-domain deterministic compiler)
  const scriptIssues = useMemo(() => {
    return lintScriptConsistency({
      story,
      worldModel: worldModel || { entities: {}, relations: {} } as any,
      engine: engine ?? null,
      parseResult: parseResult ?? null,
      events,
      allLayers
    });
  }, [story, worldModel, engine, parseResult, events, allLayers]);

  const issuesByBlockId = useMemo(() => {
    const map = new Map<string, ScriptLintIssue[]>();
    scriptIssues.forEach(iss => {
      const list = map.get(iss.blockId) || [];
      list.push(iss);
      map.set(iss.blockId, list);
    });
    return map;
  }, [scriptIssues]);

  const scenarioIssues: ScenarioIssue[] = useMemo(() => {
    if (!isStoryV2(story)) return [];
    return validateScenario(story, {
      worldModel: worldModel || ({ entities: {}, relations: {} } as WorldModel),
      availableAssetBlobIds: storedAssetIds,
    });
  }, [story, worldModel, storedAssetIds]);

  const totalWarningCount = scriptIssues.length + scenarioIssues.filter(i => i.severity !== 'suggestion').length;

  // File Operations
  const handleConfirmDiscard = (actionName: string) => {
    if (!isDirty()) return true;
    return window.confirm(`保存されていない変更があります。${actionName}を実行すると現在の変更は失われます。続行しますか？`);
  };

  const applyLoadedStory = (nextDoc: AnyAxralStory, msg: string, markSaved = true) => {
    setStory(nextDoc);
    if (markSaved) {
      savedSnapshot.current = serializeAnyStoryFile(nextDoc);
    }
    localStorage.setItem('axral_active_story', JSON.stringify(nextDoc));
    onStoryChange?.(nextDoc);
    setStoryHistory([nextDoc]);
    setHistoryIndex(0);
    setSelectedChapterId(nextDoc.chapters[0]?.id ?? null);
    setSelectedSceneId(nextDoc.chapters[0]?.scenes[0]?.id ?? null);
    if (!isStoryV2(nextDoc) && (viewMode === 'graph' || viewMode === 'preview')) {
      setViewMode('editor');
    }
    setStatusMessage(msg);
  };

  const handleOpenNewFromTemplate = (tpl: StoryTemplateOption | StoryV2TemplateOption) => {
    if (!handleConfirmDiscard(`テンプレート「${tpl.name}」の適用`)) return;
    const newDoc = tpl.create();
    applyLoadedStory(newDoc, `テンプレート「${tpl.name}」を適用しました。`, true);
    setIsTemplateModalOpen(false);
  };

  const handleMigrateToV2 = (openMode?: 'graph' | 'preview') => {
    if (isStoryV2(story)) {
      if (openMode) setViewMode(openMode);
      return;
    }
    setPendingMigrationView(openMode ?? null);
    setMigrationModalMode('confirm');
  };

  const handleExecuteVerifiedMigration = ({ autoDownloadBackup }: { autoDownloadBackup: boolean }) => {
    if (isStoryV2(story)) {
      setMigrationModalMode(null);
      return;
    }
    const res = migrateStoryV1ToV2(story);
    if (!res.ok) {
      setStatusMessage(res.error);
      setMigrationModalMode(null);
      return;
    }

    const backupRecord = createV1BackupRecord(res.backupV1Json, {
      downloaded: autoDownloadBackup,
    });
    const nextBackups = saveV1BackupRecord(backupRecord);
    setV1Backups(nextBackups);

    if (autoDownloadBackup) {
      triggerFileDownload(
        backupRecord.filename,
        res.backupV1Json,
        'application/json;charset=utf-8'
      );
    }

    setStory(res.storyV2);
    localStorage.setItem('axral_active_story', JSON.stringify(res.storyV2));
    onStoryChange?.(res.storyV2);
    setStoryHistory(prev => [...prev.slice(0, historyIndex + 1), res.storyV2]);
    setHistoryIndex(prev => prev + 1);

    const targetView = pendingMigrationView;
    setMigrationModalMode(null);
    setPendingMigrationView(null);
    if (targetView) setViewMode(targetView);

    setStatusMessage(
      autoDownloadBackup
        ? `v1バックアップ（${backupRecord.filename}）を保存・履歴退避し、Interactive Story v2 へ移行しました。`
        : `v1バックアップをアプリ内履歴へ退避し、Interactive Story v2 へ移行しました（元のファイルは ${STORY_V2_FILE_SUFFIX} と分離されます）。`
    );
  };

  const handleDownloadV1Backup = (record: StoryV1BackupRecord) => {
    triggerFileDownload(
      record.filename,
      record.story_v1_json,
      'application/json;charset=utf-8'
    );
    setV1Backups(markV1BackupDownloaded(record.id));
    setStatusMessage(`v1 バックアップファイル（${record.filename}）を書き出しました。`);
  };

  const handleRestoreV1Backup = (record: StoryV1BackupRecord) => {
    if (!handleConfirmDiscard(`v1バックアップ「${record.title}」の復元`)) return;
    try {
      const restored = restoreStoryFromV1Backup(record);
      applyLoadedStory(
        restored,
        `v1 バックアップ「${record.title}」を復元しました。`,
        true
      );
      setMigrationModalMode(null);
    } catch (e) {
      setStatusMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDeleteV1Backup = (backupId: string) => {
    setV1Backups(deleteV1BackupRecord(backupId));
  };

  const handleOpenFile = () => {
    if (handleConfirmDiscard('別の物語ファイルまたはパッケージを開く')) {
      fileInputRef.current?.click();
    }
  };

  const handleFileInputChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      if (isStoryPackageFilename(file.name)) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const pkg = await parseProjectPackageZip(bytes);
        let restoredAssets = 0;
        if (pkg.assetBlobs.length > 0) {
          restoredAssets = await restoreAssetBlobs(
            pkg.story.work_id,
            pkg.assetBlobs.map((item) => ({
              assetId: item.asset.id,
              bytes: item.bytes,
              mimeType: item.asset.mime_type,
            }))
          );
        }

        if (pkg.foreshadowingItems) {
          handleUpdateForeshadowingItems(pkg.foreshadowingItems);
          onRestoreForeshadowing?.(pkg.foreshadowingItems);
        }

        const assetNote =
          restoredAssets > 0 ? `（素材 ${restoredAssets}件をIndexedDBへ復元）` : '';
        const warningNote =
          pkg.warnings.length > 0 ? ` ※${pkg.warnings.join(' / ')}` : '';
        applyLoadedStory(
          pkg.story,
          `パッケージを読み込みました: ${file.name}${assetNote}${warningNote}`,
          true
        );

        if (isStoryV2(pkg.story)) {
          const ids = await listAssetBlobIds(pkg.story.work_id);
          setStoredAssetIds(ids);
        }

        if (pkg.worldProject && onRestoreWorldProject) {
          setPendingWorldPackageRestore(pkg);
        }
        return;
      }

      if (!isAnyStoryFilename(file.name)) {
        throw new Error(
          `対応ファイルは ${STORY_FILE_SUFFIX}、${STORY_V2_FILE_SUFFIX}、または ${STORY_PACKAGE_SUFFIX} です。`
        );
      }
      const text = await file.text();
      const parsed = parseAnyStoryFileText(text);
      applyLoadedStory(parsed, `読み込みました: ${file.name}`, true);
    } catch (e) {
      setStatusMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveFile = () => {
    try {
      const serialized = serializeAnyStoryFile(story);
      const filename = storyFilenameForVersion(story);
      triggerFileDownload(filename, serialized, 'application/json;charset=utf-8');
      savedSnapshot.current = serialized;
      setStatusMessage(`物語ファイル（${isStoryV2(story) ? STORY_V2_FILE_SUFFIX : STORY_FILE_SUFFIX}）を書き出しました。`);
    } catch (e) {
      setStatusMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const handleCopyText = async (text: string, typeKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(typeKey);
      setTimeout(() => setCopiedType(null), 2000);
      setStatusMessage('クリップボードにコピーしました。');
    } catch {
      setStatusMessage('コピーに失敗しました。');
    }
  };

  // Quick insertion helpers for editor
  const handleInsertQuickBlock = (
    type: StoryBlockTypeV2,
    defaultText: string,
    characterId?: string,
    extra?: Partial<StoryBlockV2>
  ) => {
    if (!currentScene) return;
    const newId = uid();
    mutateStory(s =>
      addAnyBlock(s, currentScene.id, {
        id: newId,
        type,
        text: defaultText,
        character_id: characterId || (type === 'dialogue' ? (knownCharacters[0] || 'アリス') : null),
        ...extra,
      })
    );
  };

  const handleInsertCueForAsset = (asset: StoryAsset) => {
    if (!currentScene) return;
    if (asset.kind === 'background') {
      handleInsertQuickBlock('visual_cue', `背景表示: ${asset.name}`, undefined, {
        cue: { visual: { action: 'show_bg', asset_id: asset.id } },
      });
    } else if (asset.kind === 'portrait') {
      handleInsertQuickBlock('visual_cue', `立ち絵表示: ${asset.character_id || asset.name}`, undefined, {
        cue: {
          visual: {
            action: 'show_portrait',
            asset_id: asset.id,
            position: 'center',
            character_id: asset.character_id,
            expression: asset.expression,
          },
        },
      });
    } else if (asset.kind === 'audio_bgm') {
      handleInsertQuickBlock('audio_cue', `BGM再生: ${asset.name}`, undefined, {
        cue: { audio: { action: 'play_bgm', asset_id: asset.id, loop: true } },
      });
    } else if (asset.kind === 'audio_se') {
      handleInsertQuickBlock('audio_cue', `効果音: ${asset.name}`, undefined, {
        cue: { audio: { action: 'play_se', asset_id: asset.id } },
      });
    } else if (asset.kind === 'audio_voice') {
      handleInsertQuickBlock('audio_cue', `ボイス: ${asset.name}`, undefined, {
        cue: { audio: { action: 'play_voice', asset_id: asset.id } },
      });
    }
  };

  const handleInsertRubyHelper = (blockId: string, currentText: string) => {
    mutateStory(s => updateAnyBlock(s, blockId, {
      text: currentText + '|漢字《かんじ》'
    }));
  };

  const handleExportStandaloneHtml = async () => {
    if (!isStoryV2(story)) return;
    setIsBundlingExport(true);
    try {
      const blobs = await loadAllAssetBlobs(story.work_id, story.assets);
      const dataUrls: Record<string, string> = {};
      for (const [assetId, blob] of Object.entries(blobs)) {
        dataUrls[assetId] = await blobToDataUrl(blob);
      }
      const html = generateStandalonePlayerHtml(story, dataUrls);
      triggerFileDownload(`${story.title || 'シナリオ'}_player.html`, html, 'text/html;charset=utf-8');
      setStatusMessage('スタンドアロン Web プレイヤー (.html) を出力しました。');
    } catch (e) {
      setStatusMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setIsBundlingExport(false);
    }
  };

  const handleExportOfflineZip = async () => {
    if (!isStoryV2(story)) return;
    setIsBundlingExport(true);
    try {
      const blobs = await loadAllAssetBlobs(story.work_id, story.assets);
      const zipBytes = await buildOfflineZipBundle(story, blobs);
      const zipBlob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${story.title || 'シナリオ'}_offline_bundle.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMessage('オフライン配布用 ZIP バンドル (.zip) を出力しました。');
    } catch (e) {
      setStatusMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setIsBundlingExport(false);
    }
  };

  const handleExportProjectPackage = async () => {
    setIsBundlingExport(true);
    try {
      const assetBlobs = isStoryV2(story)
        ? await loadAllAssetBlobs(story.work_id, story.assets)
        : {};
      const worldProject =
        includeWorldInPackage && getWorldProjectSnapshot ? getWorldProjectSnapshot() : null;
      const pkg = await buildProjectPackageZip(story, assetBlobs, {
        worldProject,
        foreshadowingItems,
      });
      const pkgBlob = new Blob([pkg.zipBytes as unknown as BlobPart], {
        type: 'application/zip',
      });
      const url = URL.createObjectURL(pkgBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = pkg.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      const missingNote =
        pkg.missingAssetIds.length > 0
          ? ` / ローカル実体未保存 ${pkg.missingAssetIds.length}件`
          : '';
      const worldNote = worldProject ? ' / WorldCode設定同梱' : '';
      setStatusMessage(
        `編集用パッケージ（${pkg.filename}）を保存しました（素材 ${pkg.includedAssetCount}件${missingNote}${worldNote}）。`
      );
    } catch (e) {
      setStatusMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setIsBundlingExport(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] h-[100dvh] w-full min-w-0 flex flex-col bg-[#111317] text-gray-200 select-none font-sans overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".axral-story.json,.v2.axral-story.json,.axral-story.zip,.zip,application/json,application/zip"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Top Header */}
      <header className="relative flex h-12 lg:h-14 items-center justify-between gap-1.5 sm:gap-2 border-b border-[#2B2E36] bg-[#16181D] px-2 sm:px-2.5 lg:px-4 shrink-0 overflow-hidden">
        {/* Left: Branding, Title & Genre */}
        <div className="flex items-center gap-1.5 sm:gap-2 2xl:space-x-3 min-w-0 flex-1 overflow-hidden">
          <div className="flex items-center space-x-2 shrink-0">
            <span className="flex h-7 w-7 items-center justify-center rounded bg-gradient-to-br from-indigo-500 to-purple-600 text-xs font-bold text-white shadow">
              劇
            </span>
            <div className="hidden 2xl:block">
              <span className="font-semibold text-sm tracking-wide text-white">Axral Story Studio</span>
              <span className="text-[11px] text-gray-400 block -mt-0.5">台本・シナリオ執筆エンジン</span>
            </div>
          </div>

          <div className="h-5 w-[1px] bg-[#2d313b] hidden 2xl:block shrink-0" />

          {/* Inline Title & Kind Editor */}
          <div className="flex items-center gap-1.5 lg:space-x-2 min-w-0 flex-1 2xl:flex-initial">
            <input
              type="text"
              aria-label="作品タイトル"
              value={story.title}
              onChange={e => mutateStory(s => ({ ...s, title: e.target.value }))}
              placeholder="無題の作品"
              className="w-0 flex-1 min-w-[56px] 2xl:flex-initial 2xl:w-56 rounded border border-[#343842] bg-[#1d2027] px-2 py-1 text-xs lg:text-sm font-medium text-white focus:border-indigo-500 focus:outline-none"
            />

            <select
              aria-label="作品ジャンル・種別"
              value={story.kind}
              onChange={e => mutateStory(s => ({ ...s, kind: e.target.value as WorkKind }))}
              className="hidden xl:block rounded border border-[#343842] bg-[#1d2027] px-2 py-1 text-xs text-indigo-300 font-medium focus:border-indigo-500 focus:outline-none shrink-0"
            >
              {WORK_KINDS.map(kind => (
                <option key={kind} value={kind}>
                  {WORK_KIND_LABELS[kind]?.label ?? kind}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Center: Desktop View Mode Switcher & Quick Stats */}
        <div className="hidden lg:flex items-center space-x-3 shrink-0">
          <div className="flex items-center space-x-1 bg-[#1a1d24] border border-[#2d323e] rounded p-0.5">
            <button
              type="button"
              data-testid="studio-mode-editor"
              onClick={() => setViewMode('editor')}
              className={`flex items-center space-x-1 px-2 xl:px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                viewMode === 'editor'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
              title="ブロック編集エディタ"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>エディタ</span>
            </button>
            <button
              type="button"
              data-testid="studio-mode-corkboard"
              onClick={() => setViewMode('corkboard')}
              className={`flex items-center space-x-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                viewMode === 'corkboard'
                  ? 'bg-cyan-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
              title="Scrivener風のシーンカード一覧・あらすじ編集コルクボード"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>コルクボード</span>
            </button>
            <button
              type="button"
              data-testid="studio-mode-graph"
              onClick={() => setViewMode('graph')}
              className={`flex items-center space-x-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                viewMode === 'graph'
                  ? 'bg-purple-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
              title="分岐・条件・Effect・エンディングを編集するシナリオグラフ (v2)"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>グラフ</span>
            </button>
            <button
              type="button"
              data-testid="studio-mode-preview"
              onClick={() => {
                setPreviewStartSceneId(null);
                setViewMode('preview');
              }}
              className={`flex items-center space-x-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                viewMode === 'preview'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
              title="非破壊プレイヤー＆ランタイムデバッガで試遊 (v2)"
            >
              <Play className="w-3.5 h-3.5" />
              <span>プレビュー</span>
            </button>
          </div>

          {!isZenMode && (
            <div className="hidden 2xl:flex items-center space-x-4 text-xs text-gray-400">
              <span>文字数: <strong className="text-gray-200 font-mono tabular-nums">{stats.charCount.toLocaleString()}</strong> 字</span>
              <span>章: <strong className="text-gray-200 font-mono tabular-nums">{stats.chapterCount}</strong></span>
              <span>シーン: <strong className="text-gray-200 font-mono tabular-nums">{stats.sceneCount}</strong></span>
              <span>セリフ: <strong className="text-gray-200 font-mono tabular-nums">{stats.dialogueCount}</strong></span>
            </div>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 lg:space-x-1.5 shrink-0">
          {/* Story Undo / Redo */}
          <div className="flex items-center bg-[#1a1d24] border border-[#2d323e] rounded p-0.5 space-x-0.5">
            <button
              onClick={handleStoryUndo}
              disabled={historyIndex <= 0}
              className="p-1.5 lg:p-1 rounded text-gray-300 hover:text-white hover:bg-[#252830] disabled:opacity-30 disabled:hover:bg-transparent transition-colors flex items-center gap-1 text-[11px]"
              title="操作を元に戻す"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleStoryRedo}
              disabled={historyIndex >= storyHistory.length - 1}
              className="p-1.5 lg:p-1 rounded text-gray-300 hover:text-white hover:bg-[#252830] disabled:opacity-30 disabled:hover:bg-transparent transition-colors flex items-center gap-1 text-[11px]"
              title="操作をやり直す"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Desktop Action Cluster (shown inline on wide 2xl+ screens; accessed via menu drawer below 2xl) */}
          <div className="hidden 2xl:flex items-center gap-1.5">
            {/* Semantic Search Button */}
            <button
              onClick={() => setIsSemanticSearchOpen(true)}
              className="flex items-center space-x-1 rounded border border-[#343b4b] bg-[#1a1d24] px-2 py-1 text-xs text-neutral-300 hover:text-white hover:bg-[#242833] transition-colors whitespace-nowrap"
              title="世界設定・過去シーン・伏線の横断セマンティック類似検索 (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden xl:inline">検索</span>
            </button>

            {/* World Setting Auto-Extractor Button */}
            <button
              onClick={() => setIsExtractorOpen(true)}
              className="flex items-center space-x-1 rounded border border-emerald-700/60 bg-emerald-950/60 px-2 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-900/60 transition-colors whitespace-nowrap"
              title="本文から未登録キャラや人間関係を自動抽出して世界線Codexに反映"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden xl:inline">設定自動抽出</span>
              {extractionReport.totalCandidates > 0 && (
                <span className="font-mono text-[10px] bg-emerald-800 px-1.5 py-0.2 rounded text-emerald-100 font-bold tabular-nums">
                  {extractionReport.totalCandidates}
                </span>
              )}
            </button>

            {/* Foreshadowing Plot Flag Drawer Button */}
            <button
              onClick={() => setIsForeshadowingDrawerOpen(true)}
              className="flex items-center space-x-1 rounded border border-amber-700/60 bg-amber-950/60 px-2 py-1 text-xs font-medium text-amber-200 hover:bg-amber-900/60 transition-colors whitespace-nowrap"
              title="伏線・プロットフラグの仕込みと回収を管理"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden xl:inline">伏線フラグ</span>
              <span className="font-mono text-[10px] bg-amber-900/80 px-1.5 py-0.2 rounded text-amber-200 tabular-nums">
                {foreshadowingItems.filter(f => f.status === 'open').length}
              </span>
            </button>

            {/* Dynamic Relationship Web Button */}
            <button
              onClick={() => setIsRelationshipModalOpen(true)}
              className="flex items-center space-x-1 rounded border border-cyan-700/60 bg-cyan-950/60 px-2 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-900/60 transition-colors whitespace-nowrap"
              title="時間軸と連動する人物・勢力ダイナミック相関図を表示"
            >
              <Share2 className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden xl:inline">動的相関図</span>
            </button>

            {/* Asset Manager (v2) or Explicit v1 -> v2 Migration */}
            {isV2 ? (
              <button
                type="button"
                data-testid="studio-asset-manager-btn"
                onClick={() => setIsAssetManagerOpen(true)}
                className="flex items-center space-x-1 rounded border border-teal-700/60 bg-teal-950/60 px-2 py-1 text-xs font-medium text-teal-200 hover:bg-teal-900/60 transition-colors whitespace-nowrap"
                title="立ち絵・背景・BGM / SE / ボイス素材を管理"
              >
                <ImageIcon className="h-3.5 w-3.5 text-teal-400" />
                <span className="hidden xl:inline">素材</span>
                <span className="font-mono text-[10px] bg-teal-900/80 px-1.5 py-0.2 rounded text-teal-200 tabular-nums">
                  {story.assets.length}
                </span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="studio-migrate-v2-btn"
                onClick={() => handleMigrateToV2()}
                className="flex items-center space-x-1 rounded border border-purple-700/60 bg-purple-950/60 px-2 py-1 text-xs font-medium text-purple-200 hover:bg-purple-900/60 transition-colors whitespace-nowrap"
                title="v1原本バックアップを保護したまま Interactive Story v2 (.v2.axral-story.json) へ変換"
              >
                <ArrowUpRight className="h-3.5 w-3.5 text-purple-400" />
                <span className="hidden xl:inline">v2へ移行</span>
              </button>
            )}

            {v1Backups.length > 0 && (
              <button
                type="button"
                data-testid="studio-v1-backups-btn"
                onClick={() => {
                  setPendingMigrationView(null);
                  setMigrationModalMode('backups');
                }}
                className="flex items-center space-x-1 rounded border border-emerald-700/60 bg-emerald-950/50 px-2 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-900/60 transition-colors whitespace-nowrap"
                title="移行時に自動退避した v1 バックアップの再保存・復元"
              >
                <Archive className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden xl:inline">v1保護</span>
                <span className="font-mono text-[10px] bg-emerald-900/80 px-1.5 py-0.2 rounded text-emerald-200 tabular-nums">
                  {v1Backups.length}
                </span>
              </button>
            )}

            {/* Real-time Inconsistency & Scenario Linter Indicator */}
            {totalWarningCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (scenarioIssues.length > 0) {
                    setViewMode('editor');
                    setPreviewTab('consistency');
                  } else if (onOpenImpactMap) {
                    onOpenImpactMap(scriptIssues[0]?.id || null);
                  } else {
                    setPreviewTab('consistency');
                  }
                }}
                className="flex items-center space-x-1 px-2 py-1 rounded bg-amber-950/60 border border-amber-600/70 text-amber-300 hover:bg-amber-900/50 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
                title={`整合性・シナリオ検証の警告が${totalWarningCount}件検知されています`}
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                <span className="tabular-nums">警告:{totalWarningCount}</span>
              </button>
            )}

            {/* Analytics Dashboard Button */}
            <button
              onClick={() => setIsAnalyticsOpen(true)}
              className="flex items-center space-x-1 rounded border border-indigo-700/60 bg-indigo-950/60 px-2 py-1 text-xs font-medium text-indigo-200 hover:bg-indigo-900/60 transition-colors whitespace-nowrap"
              title="文字数比率、セリフシェア、シーン登場マトリクスを表示"
            >
              <BarChart2 className="h-3.5 w-3.5 text-indigo-400" />
              <span className="hidden xl:inline">統計</span>
            </button>

            {/* World Bible Wiki Modal Button */}
            <button
              onClick={() => setIsWorldBibleOpen(true)}
              className="flex items-center space-x-1 rounded border border-cyan-700/60 bg-cyan-950/60 px-2 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-900/60 transition-colors whitespace-nowrap"
              title="世界観・名鑑・年表の設定資料集（Wiki形式）を閲覧・エクスポート"
            >
              <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden xl:inline">資料集</span>
            </button>

            {/* Zen Mode Toggle */}
            <button
              onClick={() => setIsZenMode(prev => !prev)}
              className={`flex items-center space-x-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                isZenMode
                  ? 'bg-amber-600 text-white shadow'
                  : 'border border-[#343842] bg-[#22252c] text-gray-300 hover:bg-[#2c3039]'
              }`}
              title={isZenMode ? "通常表示に戻る (Esc)" : "執筆集中モード（余白を広げ集中執筆）"}
            >
              {isZenMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden xl:inline">{isZenMode ? '集中解除' : '集中'}</span>
            </button>

            <button
              onClick={() => setIsTemplateModalOpen(true)}
              className="flex items-center space-x-1 rounded border border-indigo-700/60 bg-indigo-950/60 px-2 py-1 text-xs font-medium text-indigo-200 hover:bg-indigo-900/60 transition-colors whitespace-nowrap"
              title="起承転結・三幕構成・マダミス等のテンプレートから選ぶ"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              <span className="hidden xl:inline">構成テンプレ</span>
            </button>

            <button
              onClick={handleOpenFile}
              className="flex items-center space-x-1 rounded border border-[#343842] bg-[#22252c] px-2 py-1 text-xs text-gray-300 hover:bg-[#2c3039] whitespace-nowrap"
              title=".axral-story.json / .v2.axral-story.json / .axral-story.zip を開く"
            >
              <FolderOpen className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden xl:inline">開く</span>
            </button>
          </div>

          <button
            onClick={handleSaveFile}
            className="flex items-center space-x-1 rounded border border-emerald-800/60 bg-emerald-950/50 px-2 lg:px-2.5 py-1.5 lg:py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-900/60 whitespace-nowrap"
            title=".axral-story.jsonとして保存・ダウンロード"
          >
            <Save className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">保存</span>
          </button>

          {/* Export Modal Launcher (Wide Desktop; inside drawer below xl) */}
          <button
            onClick={() => setIsExportModalOpen(true)}
            className="hidden xl:flex items-center space-x-1 rounded border border-amber-700/60 bg-amber-950/50 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-900/60 whitespace-nowrap"
            title="台本清書・小説・CSV・印刷など各種エクスポート"
          >
            <Download className="h-3.5 w-3.5 text-amber-400" />
            <span>エクスポート</span>
          </button>

          {/* Mobile/Tablet/Compact-Desktop Tools Menu Toggle (< 2xl) */}
          <button
            type="button"
            data-testid="studio-mobile-menu-btn"
            onClick={() => setIsMobileMenuOpen(prev => !prev)}
            className={`2xl:hidden relative flex items-center justify-center p-1.5 rounded border text-xs transition-colors shrink-0 ${
              isMobileMenuOpen
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-[#1a1d24] border-[#2d323e] text-gray-200 hover:bg-[#252830]'
            }`}
            title="スタジオツールメニュー"
            aria-label="スタジオツールメニュー"
          >
            {isMobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            {!isMobileMenuOpen && (totalWarningCount > 0 || extractionReport.totalCandidates > 0) && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400" />
            )}
          </button>

          <button
            type="button"
            data-testid="studio-close-btn"
            onClick={() => {
              if (handleConfirmDiscard('Story Studioを終了')) {
                onClose();
              }
            }}
            className="flex items-center gap-1 rounded border border-red-900/50 bg-red-950/40 px-2 lg:px-2.5 py-1.5 lg:py-1 text-xs font-medium text-red-200 hover:bg-red-900/60 whitespace-nowrap shrink-0"
            title="Story Studioを閉じる"
          >
            <X className="h-3.5 w-3.5 shrink-0" />
            <span>閉じる</span>
          </button>
        </div>

        {/* Mobile/Tablet/Compact Tools Slide-Down Drawer */}
        {isMobileMenuOpen && (
          <div
            data-testid="studio-mobile-drawer"
            className="2xl:hidden fixed inset-x-0 top-12 lg:top-14 bottom-0 z-[105] bg-[#12151B]/95 backdrop-blur-sm overflow-y-auto p-3 space-y-3"
          >
            {/* WorkKind & Mode Switch */}
            <div className="rounded-lg border border-[#2B2E36] bg-[#181B22] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-gray-400">作品種別</span>
                <select
                  aria-label="作品ジャンル・種別（モバイル）"
                  value={story.kind}
                  onChange={e => mutateStory(s => ({ ...s, kind: e.target.value as WorkKind }))}
                  className="flex-1 max-w-[220px] rounded border border-[#343842] bg-[#1d2027] px-2 py-1.5 text-xs text-indigo-300 font-medium focus:border-indigo-500 focus:outline-none"
                >
                  {WORK_KINDS.map(kind => (
                    <option key={kind} value={kind}>
                      {WORK_KIND_LABELS[kind]?.label ?? kind}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  onClick={() => {
                    setViewMode('editor');
                    setMobileStudioTab('editor');
                    setIsMobileMenuOpen(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded text-xs font-semibold ${
                    viewMode === 'editor' ? 'bg-indigo-600 text-white' : 'bg-[#22252E] text-gray-300'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>エディタ</span>
                </button>
                <button
                  onClick={() => {
                    setViewMode('corkboard');
                    setMobileStudioTab('editor');
                    setIsMobileMenuOpen(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded text-xs font-semibold ${
                    viewMode === 'corkboard' ? 'bg-cyan-600 text-white' : 'bg-[#22252E] text-gray-300'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>コルクボード</span>
                </button>
                <button
                  onClick={() => {
                    setViewMode('graph');
                    setMobileStudioTab('editor');
                    setIsMobileMenuOpen(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded text-xs font-semibold ${
                    viewMode === 'graph' ? 'bg-purple-600 text-white' : 'bg-[#22252E] text-gray-300'
                  }`}
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>シナリオグラフ</span>
                </button>
                <button
                  onClick={() => {
                    setPreviewStartSceneId(null);
                    setViewMode('preview');
                    setMobileStudioTab('editor');
                    setIsMobileMenuOpen(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded text-xs font-semibold ${
                    viewMode === 'preview' ? 'bg-emerald-600 text-white' : 'bg-[#22252E] text-gray-300'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>プレビュー再生</span>
                </button>
              </div>
              {isV2 ? (
                <button
                  onClick={() => { setIsAssetManagerOpen(true); setIsMobileMenuOpen(false); }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-teal-700/60 bg-teal-950/50 py-2 text-xs font-semibold text-teal-200"
                >
                  <ImageIcon className="w-4 h-4 text-teal-400" />
                  <span>素材マネージャ ({story.assets.length})</span>
                </button>
              ) : (
                <button
                  onClick={() => { handleMigrateToV2(); setIsMobileMenuOpen(false); }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-purple-700/60 bg-purple-950/50 py-2 text-xs font-semibold text-purple-200"
                >
                  <ArrowUpRight className="w-4 h-4 text-purple-400" />
                  <span>Interactive Story v2 へ変換</span>
                </button>
              )}
              {v1Backups.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingMigrationView(null);
                    setMigrationModalMode('backups');
                    setIsMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-emerald-700/60 bg-emerald-950/40 py-2 text-xs font-semibold text-emerald-200"
                >
                  <Archive className="w-4 h-4 text-emerald-400" />
                  <span>v1 バックアップ履歴・復元 ({v1Backups.length})</span>
                </button>
              )}
            </div>

            {/* Studio Stats Summary */}
            <div className="grid grid-cols-4 gap-1.5 rounded-lg border border-[#2B2E36] bg-[#181B22] p-2.5 text-center text-[11px]">
              <div>
                <div className="text-gray-400">文字数</div>
                <div className="font-mono font-semibold text-white tabular-nums">{stats.charCount.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-gray-400">章</div>
                <div className="font-mono font-semibold text-white tabular-nums">{stats.chapterCount}</div>
              </div>
              <div>
                <div className="text-gray-400">シーン</div>
                <div className="font-mono font-semibold text-white tabular-nums">{stats.sceneCount}</div>
              </div>
              <div>
                <div className="text-gray-400">台詞</div>
                <div className="font-mono font-semibold text-white tabular-nums">{stats.dialogueCount}</div>
              </div>
            </div>

            {/* Worldbuilding & Analysis Tools */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => { setIsSemanticSearchOpen(true); setIsMobileMenuOpen(false); }}
                className="flex items-center gap-2 rounded-lg border border-[#343b4b] bg-[#1a1d24] px-3 py-2.5 text-xs text-neutral-200"
              >
                <Search className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>横断検索</span>
              </button>

              <button
                onClick={() => { setIsExtractorOpen(true); setIsMobileMenuOpen(false); }}
                className="flex items-center justify-between rounded-lg border border-emerald-700/60 bg-emerald-950/40 px-3 py-2.5 text-xs text-emerald-200"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>設定自動抽出</span>
                </span>
                {extractionReport.totalCandidates > 0 && (
                  <span className="font-mono text-[10px] bg-emerald-800 px-1.5 py-0.5 rounded font-bold tabular-nums">
                    {extractionReport.totalCandidates}
                  </span>
                )}
              </button>

              <button
                onClick={() => { setIsForeshadowingDrawerOpen(true); setIsMobileMenuOpen(false); }}
                className="flex items-center justify-between rounded-lg border border-amber-700/60 bg-amber-950/40 px-3 py-2.5 text-xs text-amber-200"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>伏線フラグ</span>
                </span>
                <span className="font-mono text-[10px] bg-amber-900/80 px-1.5 py-0.5 rounded tabular-nums">
                  {foreshadowingItems.filter(f => f.status === 'open').length}
                </span>
              </button>

              <button
                onClick={() => { setIsRelationshipModalOpen(true); setIsMobileMenuOpen(false); }}
                className="flex items-center gap-2 rounded-lg border border-cyan-700/60 bg-cyan-950/40 px-3 py-2.5 text-xs text-cyan-200"
              >
                <Share2 className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>動的相関図</span>
              </button>

              <button
                onClick={() => { setIsAnalyticsOpen(true); setIsMobileMenuOpen(false); }}
                className="flex items-center gap-2 rounded-lg border border-indigo-700/60 bg-indigo-950/40 px-3 py-2.5 text-xs text-indigo-200"
              >
                <BarChart2 className="h-4 w-4 text-indigo-400 shrink-0" />
                <span>執筆統計</span>
              </button>

              <button
                onClick={() => { setIsWorldBibleOpen(true); setIsMobileMenuOpen(false); }}
                className="flex items-center gap-2 rounded-lg border border-cyan-700/60 bg-cyan-950/40 px-3 py-2.5 text-xs text-cyan-200"
              >
                <BookOpen className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>設定資料集</span>
              </button>

              {scriptIssues.length > 0 && (
                <button
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    if (onOpenImpactMap) {
                      onOpenImpactMap(scriptIssues[0]?.id || null);
                    } else {
                      setPreviewTab('consistency');
                      setMobileStudioTab('preview');
                    }
                  }}
                  className="col-span-2 flex items-center justify-between rounded-lg border border-amber-600/70 bg-amber-950/50 px-3 py-2.5 text-xs font-semibold text-amber-200"
                >
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    <span>設定との不整合・影響マップを確認</span>
                  </span>
                  <span className="font-mono tabular-nums">{scriptIssues.length}件</span>
                </button>
              )}
            </div>

            {/* File, Templates & Focus Actions */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#2B2E36]">
              <button
                onClick={() => { setIsZenMode(prev => !prev); setIsMobileMenuOpen(false); }}
                className="flex items-center gap-2 rounded-lg border border-[#343842] bg-[#1e212a] px-3 py-2.5 text-xs text-gray-200"
              >
                {isZenMode ? <Minimize2 className="h-4 w-4 text-amber-400" /> : <Maximize2 className="h-4 w-4 text-amber-400" />}
                <span>{isZenMode ? '集中解除' : '集中モード'}</span>
              </button>

              <button
                onClick={() => { setIsTemplateModalOpen(true); setIsMobileMenuOpen(false); }}
                className="flex items-center gap-2 rounded-lg border border-indigo-700/60 bg-indigo-950/40 px-3 py-2.5 text-xs text-indigo-200"
              >
                <Sparkles className="h-4 w-4 text-indigo-400" />
                <span>構成テンプレ</span>
              </button>

              <button
                onClick={() => { setIsMobileMenuOpen(false); handleOpenFile(); }}
                className="flex items-center gap-2 rounded-lg border border-[#343842] bg-[#1e212a] px-3 py-2.5 text-xs text-gray-200"
              >
                <FolderOpen className="h-4 w-4 text-sky-400" />
                <span>ファイル / パッケージを開く</span>
              </button>

              <button
                onClick={() => { setIsExportModalOpen(true); setIsMobileMenuOpen(false); }}
                className="flex items-center gap-2 rounded-lg border border-amber-700/60 bg-amber-950/40 px-3 py-2.5 text-xs font-medium text-amber-200"
              >
                <Download className="h-4 w-4 text-amber-400" />
                <span>パッケージ・各種出力</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsMobileMenuOpen(false);
                if (handleConfirmDiscard('Story Studioを終了')) {
                  onClose();
                }
              }}
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-red-800/60 bg-red-950/40 py-2.5 text-xs font-semibold text-red-200 hover:bg-red-900/50"
            >
              <X className="h-4 w-4" />
              <span>Story Studio を閉じる</span>
            </button>
          </div>
        )}
      </header>

      {/* Portrait/Tablet Quick View Mode Bar (< lg) */}
      {!isZenMode && (
        <div className="lg:hidden flex items-center gap-1 border-b border-[#2B2E36] bg-[#13161C] px-2 py-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setViewMode('editor');
              setMobileStudioTab('editor');
            }}
            className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded text-[11px] font-semibold transition-colors ${
              viewMode === 'editor'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-gray-400 hover:text-gray-200 bg-[#1a1d25]'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>エディタ</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('corkboard');
              setMobileStudioTab('editor');
            }}
            className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded text-[11px] font-semibold transition-colors ${
              viewMode === 'corkboard'
                ? 'bg-cyan-600 text-white shadow'
                : 'text-gray-400 hover:text-gray-200 bg-[#1a1d25]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span>コルク</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('graph');
              setMobileStudioTab('editor');
            }}
            className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded text-[11px] font-semibold transition-colors ${
              viewMode === 'graph'
                ? 'bg-purple-600 text-white shadow'
                : 'text-gray-400 hover:text-gray-200 bg-[#1a1d25]'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5 shrink-0" />
            <span>グラフ</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPreviewStartSceneId(null);
              setViewMode('preview');
              setMobileStudioTab('editor');
            }}
            className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded text-[11px] font-semibold transition-colors ${
              viewMode === 'preview'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-gray-400 hover:text-gray-200 bg-[#1a1d25]'
            }`}
          >
            <Play className="w-3.5 h-3.5 shrink-0" />
            <span>試遊</span>
          </button>
        </div>
      )}

      {/* Main Studio Workspace: 3 Columns on lg+ (or 1 switched column on < lg / Zen mode) */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* ========================================================= */}
        {/* Left Column: Chapters & Scenes Navigation (260px on lg+)  */}
        {/* ========================================================= */}
        {!isZenMode && viewMode !== 'graph' && viewMode !== 'preview' && (
          <aside className={`${mobileStudioTab === 'outline' ? 'flex w-full' : 'hidden'} lg:flex lg:w-52 xl:w-64 lg:border-r border-[#2B2E36] bg-[#14161B] flex-col shrink-0 min-h-0`}>
            {/* Header of Nav */}
            <div className="flex items-center justify-between border-b border-[#2B2E36] px-3 py-2.5 bg-[#181B20]">
              <div className="flex items-center space-x-1.5 text-xs font-semibold text-gray-300">
                <Layers className="h-3.5 w-3.5 text-indigo-400" />
                <span>章・シーン構成</span>
              </div>
              <button
                onClick={() => {
                  const newChapId = uid();
                  mutateStory(s => addAnyChapter(s, newChapId, `第${s.chapters.length + 1}章`));
                  setSelectedChapterId(newChapId);
                  setSelectedSceneId(null);
                }}
                className="flex items-center space-x-1 rounded bg-[#242831] border border-[#373c47] px-2 py-0.5 text-[11px] text-gray-200 hover:bg-[#2f3542]"
              >
                <Plus className="h-3 w-3 text-indigo-400" />
                <span>章を追加</span>
              </button>
            </div>

            {/* List of Chapters and nested Scenes */}
            <div className="flex-1 overflow-y-auto p-2 space-y-3">
              {story.chapters.length === 0 && (
                <div className="p-4 text-center text-xs text-gray-500">
                  章がありません。「章を追加」をクリックしてください。
                </div>
              )}

              {story.chapters.map((chap, cIdx) => {
                const isChapActive = currentChapter?.id === chap.id;
                return (
                  <div
                    key={chap.id}
                    className={`rounded-lg border transition-colors ${
                      isChapActive
                        ? 'border-indigo-600/60 bg-[#1c202a]'
                        : 'border-[#2a2d36] bg-[#181a20] hover:border-[#383d49]'
                    }`}
                  >
                    {/* Chapter Header */}
                    <div className="p-2.5 border-b border-[#252831] flex items-center justify-between">
                      <div className="min-w-0 flex-1 mr-2">
                        <div className="text-[10px] text-indigo-400 font-mono uppercase tracking-wider">
                          ACT {cIdx + 1}
                        </div>
                        <input
                          type="text"
                          value={chap.title}
                          onChange={e => mutateStory(s => renameAnyChapter(s, chap.id, e.target.value))}
                          onClick={() => setSelectedChapterId(chap.id)}
                          className="w-full bg-transparent text-xs font-bold text-gray-200 focus:bg-[#252832] focus:outline-none rounded px-1 -mx-1"
                        />
                      </div>

                      <div className="flex items-center space-x-1">
                        <button
                          title="章を上へ"
                          disabled={cIdx === 0}
                          onClick={() => mutateStory(s => reorderAnyChapter(s, chap.id, cIdx - 1))}
                          className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-[#2b2f3a] disabled:opacity-20"
                        >
                          <ChevronUp className="h-3 w-3" />
                        </button>
                        <button
                          title="章を下へ"
                          disabled={cIdx === story.chapters.length - 1}
                          onClick={() => mutateStory(s => reorderAnyChapter(s, chap.id, cIdx + 1))}
                          className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-[#2b2f3a] disabled:opacity-20"
                        >
                          <ChevronDown className="h-3 w-3" />
                        </button>
                        <button
                          title="章を削除"
                          onClick={() => {
                            if (window.confirm(`「${chap.title}」と配下のシーンを削除しますか？`)) {
                              mutateStory(s => deleteAnyChapter(s, chap.id));
                              if (selectedChapterId === chap.id) {
                                setSelectedChapterId(story.chapters.find(c => c.id !== chap.id)?.id ?? null);
                              }
                            }
                          }}
                          className="p-1 rounded text-gray-400 hover:text-red-400 hover:bg-[#2b2f3a]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Scenes inside this Chapter */}
                    <div className="p-1.5 space-y-1">
                      {chap.scenes.map((sc, sIdx) => {
                        const isScActive = currentScene?.id === sc.id;
                        const scCharCount = sc.blocks.reduce((sum, b) => sum + b.text.length, 0);
                        const povChar = (sc as any).pov_character_id || '三人称客観';
                        const povStyle = getPovColor(povChar);

                        return (
                          <div
                            key={sc.id}
                            onClick={() => {
                              setSelectedChapterId(chap.id);
                              setSelectedSceneId(sc.id);
                              setMobileStudioTab('editor');
                            }}
                            style={{
                              borderLeft: `3px solid ${povStyle.color}`
                            }}
                            className={`group flex items-center justify-between rounded-r px-2 py-2 lg:py-1.5 cursor-pointer text-xs transition-colors ${
                              isScActive
                                ? 'bg-indigo-600 text-white font-medium shadow-sm'
                                : 'text-gray-300 hover:bg-[#232731]'
                            }`}
                          >
                            <div className="min-w-0 flex-1 truncate pr-1">
                              <span className="opacity-70 mr-1.5 font-mono">{sIdx + 1}.</span>
                              <span>{sc.title || '（無題のシーン）'}</span>
                              {povChar !== '三人称客観' && (
                                <span
                                  className="ml-1.5 text-[9px] px-1 py-0.2 rounded font-medium"
                                  style={{
                                    backgroundColor: isScActive ? 'rgba(255,255,255,0.2)' : povStyle.badgeBg,
                                    color: isScActive ? '#fff' : povStyle.textCol
                                  }}
                                >
                                  {povChar}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center space-x-1 shrink-0">
                              <span className={`text-[10px] font-mono mr-1 ${isScActive ? 'text-indigo-200' : 'text-gray-500'}`}>
                                {scCharCount}字
                              </span>

                              {/* Scene Reorder buttons */}
                              <button
                                title="シーンを上へ"
                                disabled={sIdx === 0}
                                onClick={e => {
                                  e.stopPropagation();
                                  mutateStory(s => reorderAnyScene(s, sc.id, sIdx - 1));
                                }}
                                className="p-1 lg:p-0.5 rounded opacity-100 lg:opacity-0 lg:group-hover:opacity-100 hover:text-white disabled:opacity-20 lg:disabled:opacity-0"
                              >
                                <ChevronUp className="h-3 w-3 lg:h-2.5 lg:w-2.5" />
                              </button>
                              <button
                                title="シーンを下へ"
                                disabled={sIdx === chap.scenes.length - 1}
                                onClick={e => {
                                  e.stopPropagation();
                                  mutateStory(s => reorderAnyScene(s, sc.id, sIdx + 1));
                                }}
                                className="p-1 lg:p-0.5 rounded opacity-100 lg:opacity-0 lg:group-hover:opacity-100 hover:text-white disabled:opacity-20 lg:disabled:opacity-0"
                              >
                                <ChevronDown className="h-3 w-3 lg:h-2.5 lg:w-2.5" />
                              </button>

                              <button
                                title="シーンを削除"
                                onClick={e => {
                                  e.stopPropagation();
                                  if (window.confirm(`シーン「${sc.title}」を削除しますか？`)) {
                                    mutateStory(s => deleteAnyScene(s, sc.id));
                                    if (selectedSceneId === sc.id) {
                                      setSelectedSceneId(chap.scenes.find(s => s.id !== sc.id)?.id ?? null);
                                    }
                                  }
                                }}
                                className={`p-1 lg:p-0.5 rounded opacity-100 lg:opacity-0 lg:group-hover:opacity-100 hover:text-red-400 ${
                                  isScActive ? 'hover:bg-indigo-700' : 'hover:bg-[#2c313d]'
                                }`}
                              >
                                <Trash2 className="h-3 w-3 lg:h-2.5 lg:w-2.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {/* Add Scene to this Chapter Button */}
                      <button
                        onClick={() => {
                          const newScId = uid();
                          mutateStory(s => addAnyScene(s, chap.id, newScId, `シーン ${chap.scenes.length + 1}`));
                          setSelectedChapterId(chap.id);
                          setSelectedSceneId(newScId);
                          setMobileStudioTab('editor');
                        }}
                        className="w-full flex items-center justify-center space-x-1 rounded border border-dashed border-[#343844] py-1.5 lg:py-1 text-[11px] text-gray-400 hover:text-indigo-300 hover:border-indigo-600/60 hover:bg-[#1f232c] transition-colors mt-1"
                      >
                        <Plus className="h-3 w-3" />
                        <span>シーンを追加</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* ========================================================= */}
        {/* Center Column: Block Editor & Production Palette (flex-1) */}
        {/* ========================================================= */}
        <main className={`${isZenMode || viewMode === 'graph' || viewMode === 'preview' || mobileStudioTab === 'editor' ? 'flex w-full' : 'hidden'} lg:flex flex-1 min-w-0 min-h-0 flex-col bg-[#111317] ${isZenMode ? 'max-w-4xl mx-auto w-full lg:border-x border-[#2B2E36]' : ''}`}>
          {isZenMode && (
            <div className="lg:hidden flex items-center justify-between px-3 py-1.5 border-b border-[#2B2E36] bg-[#16181E] text-xs">
              <span className="text-amber-300 font-medium">集中モード中</span>
              <button
                onClick={() => setIsZenMode(false)}
                className="px-2 py-1 rounded bg-amber-600 text-white text-[11px] font-semibold"
              >
                集中解除
              </button>
            </div>
          )}
          {viewMode === 'graph' ? (
            isV2 ? (
              <ScenarioGraphView
                story={story}
                issues={scenarioIssues}
                selectedSceneId={selectedSceneId}
                onUpdateStory={(updater) => mutateV2(updater)}
                onJumpToSceneEditor={(scId) => {
                  for (const ch of story.chapters) {
                    if (ch.scenes.some((sc) => sc.id === scId)) {
                      setSelectedChapterId(ch.id);
                      setSelectedSceneId(scId);
                      break;
                    }
                  }
                  setViewMode('editor');
                  setMobileStudioTab('editor');
                }}
                onPlayFromScene={(scId) => {
                  setPreviewStartSceneId(scId);
                  setViewMode('preview');
                }}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center p-6">
                <div className="max-w-md w-full rounded-xl border border-purple-700/60 bg-[#171923] p-6 space-y-3 text-center">
                  <GitBranch className="w-8 h-8 text-purple-400 mx-auto" />
                  <h3 className="text-base font-bold text-white">シナリオグラフは Interactive Story v2 機能です</h3>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    v1 作品データの互換性を保ったまま v2 形式へ変換すると、選択肢分岐・条件AST・変数Effect・エンディングノードを視覚的に編集できます。保存時は別拡張子（{STORY_V2_FILE_SUFFIX}）として保存されます。
                  </p>
                  <button
                    type="button"
                    data-testid="studio-upgrade-graph-btn"
                    onClick={() => handleMigrateToV2('graph')}
                    className="w-full py-2 px-4 rounded bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors"
                  >
                    v2 形式へ変換してグラフを開く
                  </button>
                </div>
              </div>
            )
          ) : viewMode === 'preview' ? (
            isV2 ? (
              <StoryPreviewPlayer
                story={story}
                initialSceneId={previewStartSceneId}
                onJumpToScene={(scId) => {
                  for (const ch of story.chapters) {
                    if (ch.scenes.some((sc) => sc.id === scId)) {
                      setSelectedChapterId(ch.id);
                      setSelectedSceneId(scId);
                      break;
                    }
                  }
                  setViewMode('editor');
                  setMobileStudioTab('editor');
                }}
                onOpenGraph={() => setViewMode('graph')}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center p-6">
                <div className="max-w-md w-full rounded-xl border border-emerald-700/60 bg-[#171923] p-6 space-y-3 text-center">
                  <Play className="w-8 h-8 text-emerald-400 mx-auto" />
                  <h3 className="text-base font-bold text-white">プレビュープレイヤーは Interactive Story v2 機能です</h3>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    v1 の元データを変更せず v2 へ変換し、分岐・演出キュー・フラグ監視を含む非破壊テストプレイを開始します。
                  </p>
                  <button
                    type="button"
                    data-testid="studio-upgrade-preview-btn"
                    onClick={() => handleMigrateToV2('preview')}
                    className="w-full py-2 px-4 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                  >
                    v2 形式へ変換してプレビューを開く
                  </button>
                </div>
              </div>
            )
          ) : viewMode === 'corkboard' ? (
            <SceneCorkboard
              story={story}
              selectedChapterId={selectedChapterId}
              selectedSceneId={selectedSceneId}
              onSelectScene={(scId) => setSelectedSceneId(scId)}
              onOpenSceneInEditor={(scId) => {
                setSelectedSceneId(scId);
                setViewMode('editor');
                setMobileStudioTab('editor');
              }}
              onAddScene={(chapId) => {
                const newScId = uid();
                mutateStory(s => addAnyScene(s, chapId, newScId, `シーン ${currentChapter?.scenes.length ? currentChapter.scenes.length + 1 : 1}`));
                setSelectedSceneId(newScId);
              }}
              onDeleteScene={(scId) => {
                mutateStory(s => deleteAnyScene(s, scId));
                if (selectedSceneId === scId) setSelectedSceneId(null);
              }}
              onReorderScene={(scId, toIdx) => {
                mutateStory(s => reorderAnyScene(s, scId, toIdx));
              }}
              onUpdateSceneTitle={(scId, title) => {
                mutateStory(s => renameAnyScene(s, scId, title));
              }}
              onUpdateSceneSynopsis={(scId, synopsis) => {
                mutateStory(s => ({
                  ...s,
                  chapters: s.chapters.map(c => ({
                    ...c,
                    scenes: c.scenes.map(sc => sc.id === scId ? { ...sc, synopsis } : sc)
                  }))
                }) as AnyAxralStory);
              }}
              onUpdateScenePov={(scId, pov) => {
                mutateStory(s => ({
                  ...s,
                  chapters: s.chapters.map(c => ({
                    ...c,
                    scenes: c.scenes.map(sc => sc.id === scId ? { ...sc, pov_character_id: pov } : sc)
                  }))
                }) as AnyAxralStory);
              }}
              allCharacters={knownCharacters}
              foreshadowingItems={foreshadowingItems}
              allLayers={allLayers}
            />
          ) : currentScene ? (
            <>
              {/* Scene Info & Quick Insertion Toolbar */}
              <div className="border-b border-[#2B2E36] bg-[#16181E] p-2 sm:p-3 space-y-2 shrink-0">
                <div className="flex flex-col gap-2">
                  {/* Top Row: Chapter / Scene Name + Compact Meta Toggle (< xl) */}
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs text-indigo-400 font-semibold uppercase whitespace-nowrap shrink-0 max-w-[96px] truncate">
                      {currentChapter?.title} /
                    </span>
                    <input
                      type="text"
                      aria-label="シーン名"
                      value={currentScene.title}
                      onChange={e => mutateStory(s => renameAnyScene(s, currentScene.id, e.target.value))}
                      placeholder="シーン名を入力"
                      className="rounded border border-[#343842] bg-[#1e222b] px-2.5 py-1 text-xs sm:text-sm font-semibold text-white focus:border-indigo-500 focus:outline-none flex-1 min-w-0 max-w-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSceneMeta(prev => !prev)}
                      className={`xl:hidden flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                        showSceneMeta
                          ? 'bg-indigo-600/30 border-indigo-500 text-indigo-200'
                          : 'bg-[#1d2028] border-[#353945] text-gray-300 hover:text-white'
                      }`}
                      title="時刻・場所・視点・話者パレットを表示/折りたたみ"
                    >
                      <span>{showSceneMeta ? '詳細を閉じる' : '視点・話者'}</span>
                    </button>
                  </div>

                  {/* Scene Timestamp, Location, POV & Speaker Palette (Collapsible < xl) */}
                  <div className={`${showSceneMeta ? 'flex' : 'hidden'} xl:flex flex-wrap items-center gap-2 min-w-0`}>
                    {/* Scene Timestamp ($t$) input */}
                    <div className="flex items-center space-x-1 bg-[#1d2028] border border-[#353945] rounded px-2 py-1 text-xs">
                      <Clock className="w-3 h-3 text-amber-400" />
                      <span className="text-[11px] text-gray-400 font-mono">t =</span>
                      <input
                        type="number"
                        value={(currentScene as any).timestamp ?? ''}
                        onChange={e => {
                          const val = e.target.value;
                          mutateStory(s => ({
                            ...s,
                            chapters: s.chapters.map(c => c.id !== currentChapter.id ? c : {
                              ...c,
                              scenes: c.scenes.map(sc => sc.id !== currentScene.id ? sc : {
                                ...sc,
                                timestamp: val === '' ? undefined : Number(val)
                              })
                            })
                          }) as AnyAxralStory);
                        }}
                        placeholder="0"
                        className="w-12 bg-transparent text-white font-mono text-xs outline-none"
                        title="このシーンが発生するタイムライン時刻 (t) を設定"
                      />
                    </div>

                    {/* Scene Location input */}
                    <div className="flex items-center space-x-1 bg-[#1d2028] border border-[#353945] rounded px-2 py-1 text-xs">
                      <MapPin className="w-3 h-3 text-teal-400" />
                      <span className="text-[11px] text-gray-400 whitespace-nowrap">場所:</span>
                      <input
                        type="text"
                        value={(currentScene as any).location ?? ''}
                        onChange={e => {
                          const locVal = e.target.value;
                          mutateStory(s => ({
                            ...s,
                            chapters: s.chapters.map(c => c.id !== currentChapter.id ? c : {
                              ...c,
                              scenes: c.scenes.map(sc => sc.id !== currentScene.id ? sc : {
                                ...sc,
                                location: locVal || undefined
                              })
                            })
                          }) as AnyAxralStory);
                        }}
                        placeholder="例: 王都"
                        className="w-24 bg-transparent text-white text-xs outline-none"
                        title="このシーンの舞台となる場所（同時刻の複数場所出現・分身矛盾を検知）"
                      />
                    </div>

                    {/* Scene POV (Point of View) Selector */}
                    <div className="flex items-center space-x-1.5 bg-[#1d2028] border border-[#353945] rounded px-2 py-1 text-xs">
                      <User className="w-3 h-3 text-cyan-400" />
                      <span className="text-[11px] text-gray-400 whitespace-nowrap">視点:</span>
                      <select
                        value={(currentScene as any).pov_character_id || '三人称客観'}
                        onChange={e => {
                          const povVal = e.target.value;
                          mutateStory(s => ({
                            ...s,
                            chapters: s.chapters.map(c => c.id !== currentChapter.id ? c : {
                              ...c,
                              scenes: c.scenes.map(sc => sc.id !== currentScene.id ? sc : {
                                ...sc,
                                pov_character_id: povVal
                              })
                            })
                          }) as AnyAxralStory);
                        }}
                        className="bg-transparent text-cyan-300 font-medium text-xs outline-none cursor-pointer"
                        title="このシーンを描写する視点（POV）キャラクターを設定"
                      >
                        <option value="三人称客観" className="bg-[#181b22] text-gray-300">三人称客観</option>
                        {knownCharacters.map(name => (
                          <option key={name} value={name} className="bg-[#181b22] text-gray-300">{name}</option>
                        ))}
                      </select>
                    </div>

                    {/* Character Speaker Quick Palette with Layer Filtering */}
                    {charactersWithLayer.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-400 w-full min-w-0">
                        <div className="flex items-center space-x-1 shrink-0">
                          <User className="h-3.5 w-3.5 text-indigo-400" />
                          <span className="hidden sm:inline font-medium text-gray-300">話者:</span>
                        </div>

                        {/* Layer Filter Tabs for Speakers */}
                        {authoringLayers.length > 1 && (
                          <div className="flex items-center space-x-1 bg-[#181a22] border border-[#2d323f] rounded p-0.5 shrink-0 overflow-x-auto no-scrollbar max-w-full">
                            <button
                              onClick={() => setAuthoringLayerFilter('all')}
                              className={`px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap ${
                                authoringLayerFilter === 'all'
                                  ? 'bg-indigo-600 text-white font-bold'
                                  : 'text-gray-400 hover:text-gray-200'
                              }`}
                            >
                              全層
                            </button>
                            {authoringLayers.map(l => {
                              const lCol = getLayerColor(l === '未分類' ? null : l);
                              return (
                                <button
                                  key={l}
                                  onClick={() => setAuthoringLayerFilter(l)}
                                  className={`flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap ${
                                    authoringLayerFilter === l
                                      ? 'bg-[#252a38] text-white font-bold'
                                      : 'text-gray-400 hover:text-gray-200'
                                  }`}
                                >
                                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: lCol.hex }} />
                                  <span>{l}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Filtered Character Buttons */}
                        <div className="flex items-center space-x-1 overflow-x-auto no-scrollbar max-w-full xl:max-w-[340px]">
                          {filteredCharacters.map(charObj => {
                            const lCol = getLayerColor(charObj.layer === '未分類' ? null : charObj.layer);
                            return (
                              <button
                                key={charObj.id}
                                onClick={() => handleInsertQuickBlock('dialogue', '「」', charObj.name)}
                                className="flex items-center space-x-1 rounded bg-[#20232d] border border-[#343846] px-2 py-1 sm:py-0.5 text-[11px] text-gray-200 hover:bg-indigo-950/70 hover:border-indigo-600 transition-colors shrink-0 whitespace-nowrap"
                                title={`${charObj.name}（所属: ${charObj.layer}）のセリフブロックを追加`}
                              >
                                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: lCol.hex }} />
                                <span>＋ {charObj.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Primary Quick Insertion Toolbar (1-row horizontal scroll below xl to protect editor height) */}
                <div className="flex items-center xl:flex-wrap gap-1.5 pt-0.5 overflow-x-auto no-scrollbar [&>button]:shrink-0 [&>button]:whitespace-nowrap">
                  <button
                    onClick={() => handleInsertQuickBlock('direction', '〇 場所（時間帯）\n')}
                    className="flex items-center space-x-1 rounded bg-indigo-950/60 border border-indigo-700/60 px-2.5 py-1 text-xs font-semibold text-indigo-200 hover:bg-indigo-900/70 transition-colors"
                    title="柱（シーン頭・場所と時間）を追加"
                  >
                    <Film className="h-3.5 w-3.5 text-indigo-400" />
                    <span>＋ 柱</span>
                  </button>

                  <button
                    onClick={() => handleInsertQuickBlock('direction', '')}
                    className="flex items-center space-x-1 rounded bg-emerald-950/50 border border-emerald-700/60 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/60 transition-colors"
                    title="ト書き（情景・動作指示）を追加"
                  >
                    <FileText className="h-3.5 w-3.5 text-emerald-400" />
                    <span>＋ ト書き</span>
                  </button>

                  <button
                    onClick={() => handleInsertQuickBlock('dialogue', '「」')}
                    className="flex items-center space-x-1 rounded bg-blue-950/50 border border-blue-700/60 px-2.5 py-1 text-xs font-semibold text-blue-200 hover:bg-blue-900/60 transition-colors"
                    title="キャラクターのセリフを追加"
                  >
                    <Mic className="h-3.5 w-3.5 text-blue-400" />
                    <span>＋ 台詞</span>
                  </button>

                  <button
                    onClick={() => handleInsertQuickBlock('direction', '【SE: 】')}
                    className="flex items-center space-x-1 rounded bg-[#252832] border border-[#3a3f4e] px-2 py-1 text-xs text-amber-300 hover:bg-amber-950/40 hover:border-amber-700 transition-colors"
                    title="効果音（SE）指示を追加"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                    <span>＋ SE</span>
                  </button>

                  <button
                    onClick={() => handleInsertQuickBlock('direction', '【BGM: 】')}
                    className="flex items-center space-x-1 rounded bg-[#252832] border border-[#3a3f4e] px-2 py-1 text-xs text-emerald-300 hover:bg-emerald-950/40 hover:border-emerald-700 transition-colors"
                    title="劇伴音楽（BGM）指示を追加"
                  >
                    <Music className="h-3.5 w-3.5 text-emerald-400" />
                    <span>＋ BGM</span>
                  </button>

                  <button
                    onClick={() => handleInsertQuickBlock('direction', '【選択肢 / 分岐】\n1. \n2. ')}
                    className="flex items-center space-x-1 rounded bg-[#252832] border border-[#3a3f4e] px-2 py-1 text-xs text-purple-300 hover:bg-purple-950/40 hover:border-purple-700 transition-colors"
                    title="ゲーム・マダミスの選択肢・分岐フラグを追加"
                  >
                    <Split className="h-3.5 w-3.5 text-purple-400" />
                    <span>＋ 選択肢</span>
                  </button>

                  <button
                    onClick={() => handleInsertQuickBlock('prose', '')}
                    className="flex items-center space-x-1 rounded bg-[#252832] border border-[#3a3f4e] px-2 py-1 text-xs text-gray-300 hover:bg-[#313644] transition-colors"
                    title="小説の地の文を追加"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-gray-400" />
                    <span>＋ 地の文</span>
                  </button>

                  {isV2 && (
                    <>
                      <div className="h-4 w-[1px] bg-[#2f3442] mx-0.5 hidden sm:block" />
                      <button
                        type="button"
                        onClick={() =>
                          handleInsertQuickBlock('visual_cue', '背景・立ち絵演出', undefined, {
                            cue: { visual: { action: 'show_bg', asset_id: story.assets.find(a => a.kind === 'background')?.id } },
                          })
                        }
                        className="flex items-center space-x-1 rounded bg-teal-950/50 border border-teal-700/60 px-2 py-1 text-xs text-teal-200 hover:bg-teal-900/60 transition-colors"
                        title="背景・立ち絵の視覚演出キューを追加 (v2)"
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-teal-400" />
                        <span>＋ 視覚演出</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleInsertQuickBlock('audio_cue', '音響キュー', undefined, {
                            cue: { audio: { action: 'play_se', asset_id: story.assets.find(a => a.kind.startsWith('audio_'))?.id } },
                          })
                        }
                        className="flex items-center space-x-1 rounded bg-emerald-950/50 border border-emerald-700/60 px-2 py-1 text-xs text-emerald-200 hover:bg-emerald-900/60 transition-colors"
                        title="BGM / SE / ボイスの音響演出キューを追加 (v2)"
                      >
                        <Music className="h-3.5 w-3.5 text-emerald-400" />
                        <span>＋ 音響演出</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleInsertQuickBlock('transition', '画面フェード', undefined, {
                            cue: { transition: { style: 'fade', duration_ms: 400 } },
                          })
                        }
                        className="flex items-center space-x-1 rounded bg-purple-950/50 border border-purple-700/60 px-2 py-1 text-xs text-purple-200 hover:bg-purple-900/60 transition-colors"
                        title="画面トランジションを追加 (v2)"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                        <span>＋ 遷移演出</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleInsertQuickBlock('wait', '間（待機）', undefined, {
                            cue: { wait: { duration_ms: 600 } },
                          })
                        }
                        className="flex items-center space-x-1 rounded bg-amber-950/50 border border-amber-700/60 px-2 py-1 text-xs text-amber-200 hover:bg-amber-900/60 transition-colors"
                        title="一定時間の待機キューを追加 (v2)"
                      >
                        <Clock className="h-3.5 w-3.5 text-amber-400" />
                        <span>＋ 待機</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsAssetManagerOpen(true)}
                        className="flex items-center space-x-1 rounded bg-[#212530] border border-[#3a4052] px-2 py-1 text-xs text-teal-300 hover:bg-[#2a303f] transition-colors"
                        title="素材マネージャを開いて画像・音声を登録"
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-teal-400" />
                        <span>素材管理</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Block List Container */}
              <div className="flex-1 overflow-y-auto p-2.5 sm:p-4 space-y-3">
                {currentScene.blocks.length === 0 && (
                  <div className="flex flex-col items-center justify-center p-12 text-center text-gray-500 border border-dashed border-[#2f333d] rounded-xl my-6">
                    <Sparkles className="h-8 w-8 text-indigo-400 mb-2 opacity-50" />
                    <p className="text-sm font-medium text-gray-300">まだ本文ブロックがありません</p>
                    <p className="text-xs text-gray-500 mt-1">上のツールバーから「柱」「ト書き」「台詞」などを追加して執筆を始めましょう。</p>
                  </div>
                )}

                {currentScene.blocks.map((blk, bIdx) => {
                  const blkV2 = blk as StoryBlockV2;
                  const isSlugline = blk.type === 'direction' && blk.text.trim().startsWith('〇');
                  const isAudioCue =
                    blk.type === 'audio_cue' ||
                    (blk.type === 'direction' && (blk.text.includes('【SE:') || blk.text.includes('【BGM:')));
                  const isVisualCue = blk.type === 'visual_cue';
                  const isTransitionOrWait = blk.type === 'transition' || blk.type === 'wait';
                  const speaker = blk.character_id;
                  const isKnownSpeaker = speaker ? knownCharacters.includes(speaker) : true;
                  const blockIssues = issuesByBlockId.get(blk.id) || [];
                  const hasError = blockIssues.some(i => i.severity === 'error');
                  const hasWarning = blockIssues.some(i => i.severity === 'warning');
                  const isFocusedIssueBlock = selectedIssueBlockId === blk.id;

                  return (
                    <article
                      key={blk.id}
                      className={`group rounded-lg border p-3 transition-all ${
                        hasError
                          ? 'border-rose-600/80 bg-[#1a1419] shadow-sm ring-1 ring-rose-500/30'
                          : hasWarning
                          ? 'border-amber-600/70 bg-[#191815]'
                          : isFocusedIssueBlock
                          ? 'border-sky-500/80 bg-[#151a24]'
                          : isSlugline
                          ? 'border-indigo-600/70 bg-[#171a24] shadow-sm'
                          : isVisualCue
                          ? 'border-teal-700/60 bg-[#131b1c]'
                          : isAudioCue
                          ? 'border-emerald-700/60 bg-[#141b17]'
                          : isTransitionOrWait
                          ? 'border-purple-700/60 bg-[#181520]'
                          : blk.type === 'dialogue'
                          ? 'border-blue-700/40 bg-[#141720]'
                          : 'border-[#2d313b] bg-[#16181f] hover:border-[#3d4352]'
                      }`}
                    >
                      {/* Block Controls Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 pb-2 border-b border-[#242730]">
                        <div className="flex items-center space-x-2">
                          <span className="text-[10px] font-mono text-gray-500">#{bIdx + 1}</span>

                          {/* Block Type Selector */}
                          <select
                            value={blk.type}
                            onChange={e => mutateStory(s => updateAnyBlock(s, blk.id, { type: e.target.value as StoryBlockTypeV2 }))}
                            className="rounded border border-[#343946] bg-[#20242e] px-2 py-0.5 text-xs font-medium text-gray-200 focus:border-indigo-500 focus:outline-none"
                          >
                            {(isV2 ? STORY_V2_BLOCK_TYPES : STORY_BLOCK_TYPES).map(t => (
                              <option key={t} value={t}>
                                {BLOCK_TYPE_CONFIG[t]?.label ?? t}
                              </option>
                            ))}
                          </select>

                          {/* Speaker selector for dialogue */}
                          {blk.type === 'dialogue' && (
                            <div className="flex items-center space-x-1.5">
                              <span className="text-[11px] text-indigo-300 font-medium">話者:</span>
                              <input
                                type="text"
                                value={blk.character_id ?? ''}
                                placeholder="話者名（例: アリス）"
                                list="world-character-list"
                                onChange={e => mutateStory(s => updateAnyBlock(s, blk.id, { character_id: e.target.value || null }))}
                                className="w-28 sm:w-36 rounded border border-indigo-700/60 bg-[#1c2130] px-2 py-0.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                              />
                              <datalist id="world-character-list">
                                {knownCharacters.map(c => (
                                  <option key={c} value={c} />
                                ))}
                              </datalist>

                              {/* Hover Inspector for Registered Character */}
                              {speaker && isKnownSpeaker && (
                                <EntityHoverCard
                                  entityName={speaker}
                                  worldModel={worldModel}
                                  onOpenWiki={(n) => {
                                    setInitialFocusedEntity(n);
                                    setIsWorldBibleOpen(true);
                                  }}
                                  onOpenGraph={(n) => {
                                    setInitialFocusedEntity(n);
                                    setIsRelationshipModalOpen(true);
                                  }}
                                >
                                  <span className="text-[10px] text-cyan-400 cursor-pointer hover:underline font-mono px-1">
                                    [設定確認]
                                  </span>
                                </EntityHoverCard>
                              )}

                              {/* One-Click WorldCode Registration for Unregistered Characters */}
                              {speaker && !isKnownSpeaker && onAddEntityToWorld && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onAddEntityToWorld(speaker, 'Su-ken');
                                    setStatusMessage(`世界設定に [${speaker}:Character] を追加しました。`);
                                  }}
                                  className="flex items-center space-x-1 px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-600/70 text-emerald-300 hover:bg-emerald-900 text-[10px] transition-colors"
                                  title="このキャラクターを世界観（WorldCode）に登録"
                                >
                                  <Plus className="w-2.5 h-2.5 text-emerald-400" />
                                  <span>世界観に登録</span>
                                </button>
                              )}
                            </div>
                          )}

                          {isSlugline && (
                            <span className="rounded bg-indigo-900/60 px-1.5 py-0.5 text-[10px] font-bold text-indigo-200 uppercase tracking-wide">
                              シーン柱
                            </span>
                          )}
                          {isAudioCue && (
                            <span className="rounded bg-amber-900/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 uppercase tracking-wide">
                              音響キュー
                            </span>
                          )}
                        </div>

                        {/* Block Action Buttons */}
                        <div className="flex items-center space-x-1">
                          <button
                            type="button"
                            onClick={() => handleInsertRubyHelper(blk.id, blk.text)}
                            className="rounded border border-[#353a47] bg-[#222631] px-1.5 py-0.5 text-[10px] text-gray-300 hover:text-indigo-300 hover:border-indigo-600"
                            title="ルビ構文 |漢字《かんじ》 を挿入"
                          >
                            |ルビ《振付》
                          </button>

                          <button
                            title="上へ移動"
                            disabled={bIdx === 0}
                            onClick={() => mutateStory(s => reorderAnyBlock(s, blk.id, bIdx - 1))}
                            className="p-1 rounded text-gray-400 hover:text-white hover:bg-[#282d38] disabled:opacity-20"
                          >
                            <ChevronUp className="h-3 w-3" />
                          </button>
                          <button
                            title="下へ移動"
                            disabled={bIdx === currentScene.blocks.length - 1}
                            onClick={() => mutateStory(s => reorderAnyBlock(s, blk.id, bIdx + 1))}
                            className="p-1 rounded text-gray-400 hover:text-white hover:bg-[#282d38] disabled:opacity-20"
                          >
                            <ChevronDown className="h-3 w-3" />
                          </button>
                          <button
                            title="ブロックを削除"
                            onClick={() => {
                              if (window.confirm('このブロックを削除しますか？')) {
                                mutateStory(s => deleteAnyBlock(s, blk.id));
                              }
                            }}
                            className="p-1 rounded text-gray-400 hover:text-red-400 hover:bg-[#282d38]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {/* Real-time Inconsistency Linter Banner */}
                      {blockIssues.length > 0 && (
                        <div className="space-y-1.5 mb-2.5">
                          {blockIssues.map(iss => (
                            <div
                              key={iss.id}
                              className={`p-2.5 rounded border text-xs flex flex-col gap-2 ${
                                iss.severity === 'error'
                                  ? 'border-rose-700/70 bg-rose-950/35 text-rose-200'
                                  : iss.severity === 'warning'
                                  ? 'border-amber-700/70 bg-amber-950/35 text-amber-200'
                                  : 'border-sky-700/60 bg-sky-950/25 text-sky-200'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start space-x-2 min-w-0">
                                  {iss.severity === 'error' ? (
                                    <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                  ) : iss.severity === 'warning' ? (
                                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                                  ) : (
                                    <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                                  )}
                                  <div className="min-w-0">
                                    <div className="font-semibold flex flex-wrap items-center gap-1.5 text-xs">
                                      <span>{iss.title}</span>
                                      <span className="text-[10px] font-mono text-gray-400">
                                        {iss.domain ? `· ${STORY_DOMAIN_LABELS[iss.domain]}` : ''}
                                        {iss.blastRadius && iss.blastRadius.totalImpactedCount > 0 ? ` · 波及 ${iss.blastRadius.totalImpactedCount}件` : ''}
                                      </span>
                                    </div>
                                    <p className="text-[11px] opacity-90 mt-0.5 leading-relaxed">{iss.message}</p>
                                  </div>
                                </div>

                                {onOpenImpactMap && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenImpactMap(iss.id)}
                                    className="px-2 py-1 rounded bg-[#181B20] hover:bg-[#252A36] border border-[#343B4B] text-sky-300 text-[10px] font-medium flex items-center gap-1 shrink-0 whitespace-nowrap transition-colors"
                                    title="影響範囲マップと詳細を開く"
                                  >
                                    <Network className="w-3 h-3" />
                                    <span>波及図</span>
                                  </button>
                                )}
                              </div>

                              {(iss.quickFixes && iss.quickFixes.length > 0) && (
                                <div className="flex flex-wrap items-center gap-1.5 pl-6">
                                  {iss.quickFixes.map(fix => (
                                    <button
                                      key={fix.id}
                                      type="button"
                                      onClick={() => handleQuickFixClick(fix)}
                                      className="px-2.5 py-1 rounded bg-emerald-900/50 hover:bg-emerald-800/70 border border-emerald-700/60 text-emerald-200 text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
                                      title={`${fix.description}\n変更前: ${fix.previewBefore}\n変更後: ${fix.previewAfter}`}
                                    >
                                      <Zap className="w-3 h-3 text-emerald-400" />
                                      <span>{fix.label}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* v2 Presentation Cue / Portrait / Voice Controls */}
                      {isV2 && blk.type === 'dialogue' && (
                        <div className="mb-2 flex flex-wrap items-center gap-2 rounded border border-[#272c3a] bg-[#141822] px-2.5 py-1.5 text-[11px]">
                          <input
                            type="text"
                            value={blkV2.expression ?? ''}
                            onChange={e => mutateStory(s => updateAnyBlock(s, blk.id, { expression: e.target.value || undefined }))}
                            placeholder="表情 (例: smile)"
                            className="w-28 rounded border border-[#343948] bg-[#10131a] px-2 py-0.5 text-gray-200 focus:border-indigo-500 focus:outline-none"
                          />
                          <select
                            value={blkV2.portrait_asset_id ?? ''}
                            onChange={e => mutateStory(s => updateAnyBlock(s, blk.id, { portrait_asset_id: e.target.value || undefined }))}
                            className="rounded border border-[#343948] bg-[#10131a] px-2 py-0.5 text-gray-200 focus:border-teal-500 focus:outline-none max-w-[160px]"
                            title="セリフ発話時に表示する立ち絵素材"
                          >
                            <option value="">立ち絵: 変更なし</option>
                            {story.assets.filter(a => a.kind === 'portrait').map(a => (
                              <option key={a.id} value={a.id}>
                                {a.name}{a.expression ? ` (${a.expression})` : ''}
                              </option>
                            ))}
                          </select>
                          <select
                            value={blkV2.voice_asset_id ?? ''}
                            onChange={e => mutateStory(s => updateAnyBlock(s, blk.id, { voice_asset_id: e.target.value || undefined }))}
                            className="rounded border border-[#343948] bg-[#10131a] px-2 py-0.5 text-gray-200 focus:border-emerald-500 focus:outline-none max-w-[160px]"
                            title="セリフ発話時に再生するボイス素材"
                          >
                            <option value="">ボイス: なし</option>
                            {story.assets.filter(a => a.kind === 'audio_voice').map(a => (
                              <option key={a.id} value={a.id}>{a.name}</option>
                            ))}
                          </select>
                        </div>
                      )}

                      {isV2 && blk.type === 'visual_cue' && (() => {
                        const vis: VisualCuePayload = blkV2.cue?.visual ?? { action: 'show_bg' };
                        const setVis = (patch: Partial<VisualCuePayload>) =>
                          mutateStory(s =>
                            updateAnyBlock(s, blk.id, {
                              cue: { ...(blkV2.cue || {}), visual: { ...vis, ...patch } },
                            })
                          );
                        const candidateAssets =
                          vis.action === 'show_bg'
                            ? story.assets.filter(a => a.kind === 'background')
                            : story.assets.filter(a => a.kind === 'portrait');
                        return (
                          <div className="mb-2 flex flex-wrap items-center gap-2 rounded border border-teal-800/50 bg-teal-950/20 px-2.5 py-2 text-[11px]">
                            <select
                              value={vis.action}
                              onChange={e => setVis({ action: e.target.value as VisualCuePayload['action'] })}
                              className="rounded border border-[#344248] bg-[#101518] px-2 py-1 text-teal-200 font-medium"
                            >
                              <option value="show_bg">背景を表示</option>
                              <option value="clear_bg">背景を消去</option>
                              <option value="show_portrait">立ち絵を表示</option>
                              <option value="hide_portrait">立ち絵を非表示</option>
                            </select>
                            {(vis.action === 'show_bg' || vis.action === 'show_portrait') && (
                              <select
                                value={vis.asset_id ?? ''}
                                onChange={e => setVis({ asset_id: e.target.value || undefined })}
                                className="rounded border border-[#344248] bg-[#101518] px-2 py-1 text-gray-200 max-w-[180px]"
                              >
                                <option value="">素材を選択...</option>
                                {candidateAssets.map(a => (
                                  <option key={a.id} value={a.id}>{a.name}</option>
                                ))}
                              </select>
                            )}
                            {(vis.action === 'show_portrait' || vis.action === 'hide_portrait') && (
                              <>
                                <select
                                  value={vis.position ?? 'center'}
                                  onChange={e => setVis({ position: e.target.value as PortraitPosition })}
                                  className="rounded border border-[#344248] bg-[#101518] px-2 py-1 text-gray-200"
                                >
                                  <option value="left">左</option>
                                  <option value="center">中央</option>
                                  <option value="right">右</option>
                                </select>
                                <input
                                  type="text"
                                  value={vis.character_id ?? ''}
                                  onChange={e => setVis({ character_id: e.target.value || undefined })}
                                  placeholder="キャラ名"
                                  className="w-24 rounded border border-[#344248] bg-[#101518] px-2 py-1 text-gray-200"
                                />
                              </>
                            )}
                          </div>
                        );
                      })()}

                      {isV2 && blk.type === 'audio_cue' && (() => {
                        const aud: AudioCuePayload = blkV2.cue?.audio ?? { action: 'play_se' };
                        const setAud = (patch: Partial<AudioCuePayload>) =>
                          mutateStory(s =>
                            updateAnyBlock(s, blk.id, {
                              cue: { ...(blkV2.cue || {}), audio: { ...aud, ...patch } },
                            })
                          );
                        const audioKind =
                          aud.action === 'play_bgm'
                            ? 'audio_bgm'
                            : aud.action === 'play_voice'
                            ? 'audio_voice'
                            : 'audio_se';
                        return (
                          <div className="mb-2 flex flex-wrap items-center gap-2 rounded border border-emerald-800/50 bg-emerald-950/20 px-2.5 py-2 text-[11px]">
                            <select
                              value={aud.action}
                              onChange={e => setAud({ action: e.target.value as AudioCuePayload['action'] })}
                              className="rounded border border-[#34423b] bg-[#101814] px-2 py-1 text-emerald-200 font-medium"
                            >
                              <option value="play_bgm">BGM 再生</option>
                              <option value="stop_bgm">BGM 停止</option>
                              <option value="play_se">SE 再生</option>
                              <option value="play_voice">ボイス再生</option>
                            </select>
                            {aud.action !== 'stop_bgm' && (
                              <select
                                value={aud.asset_id ?? ''}
                                onChange={e => setAud({ asset_id: e.target.value || undefined })}
                                className="rounded border border-[#34423b] bg-[#101814] px-2 py-1 text-gray-200 max-w-[180px]"
                              >
                                <option value="">音声素材を選択...</option>
                                {story.assets.filter(a => a.kind === audioKind).map(a => (
                                  <option key={a.id} value={a.id}>{a.name}</option>
                                ))}
                              </select>
                            )}
                            {aud.action === 'play_bgm' && (
                              <label className="flex items-center gap-1 text-gray-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={aud.loop ?? true}
                                  onChange={e => setAud({ loop: e.target.checked })}
                                />
                                <span>ループ</span>
                              </label>
                            )}
                          </div>
                        );
                      })()}

                      {isV2 && blk.type === 'transition' && (() => {
                        const tr: TransitionCuePayload = blkV2.cue?.transition ?? { style: 'fade', duration_ms: 400 };
                        const setTr = (patch: Partial<TransitionCuePayload>) =>
                          mutateStory(s =>
                            updateAnyBlock(s, blk.id, {
                              cue: { ...(blkV2.cue || {}), transition: { ...tr, ...patch } },
                            })
                          );
                        return (
                          <div className="mb-2 flex flex-wrap items-center gap-2 rounded border border-purple-800/50 bg-purple-950/20 px-2.5 py-2 text-[11px]">
                            <select
                              value={tr.style}
                              onChange={e => setTr({ style: e.target.value as TransitionCuePayload['style'] })}
                              className="rounded border border-[#3e344e] bg-[#14101a] px-2 py-1 text-purple-200 font-medium"
                            >
                              <option value="fade">フェード</option>
                              <option value="cut">カット</option>
                              <option value="flash">フラッシュ</option>
                            </select>
                            <label className="flex items-center gap-1 text-gray-300">
                              <span>時間(ms):</span>
                              <input
                                type="number"
                                min={0}
                                step={50}
                                value={tr.duration_ms ?? 400}
                                onChange={e => setTr({ duration_ms: Math.max(0, Number(e.target.value) || 0) })}
                                className="w-20 rounded border border-[#3e344e] bg-[#14101a] px-2 py-0.5 font-mono text-gray-100"
                              />
                            </label>
                          </div>
                        );
                      })()}

                      {isV2 && blk.type === 'wait' && (
                        <div className="mb-2 flex flex-wrap items-center gap-2 rounded border border-amber-800/50 bg-amber-950/20 px-2.5 py-2 text-[11px]">
                          <label className="flex items-center gap-1.5 text-amber-200">
                            <span>待機時間(ms):</span>
                            <input
                              type="number"
                              min={0}
                              step={100}
                              value={blkV2.cue?.wait?.duration_ms ?? 600}
                              onChange={e =>
                                mutateStory(s =>
                                  updateAnyBlock(s, blk.id, {
                                    cue: {
                                      ...(blkV2.cue || {}),
                                      wait: { duration_ms: Math.max(0, Number(e.target.value) || 0) },
                                    },
                                  })
                                )
                              }
                              className="w-24 rounded border border-[#4a3e28] bg-[#18140e] px-2 py-0.5 font-mono text-gray-100"
                            />
                          </label>
                        </div>
                      )}

                      {isV2 && blk.type === 'note' && (
                        <div className="mb-2 flex items-center gap-2 text-[11px] text-amber-300">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(blkV2.player_visible)}
                              onChange={e => mutateStory(s => updateAnyBlock(s, blk.id, { player_visible: e.target.checked }))}
                            />
                            <span>プレイヤーにも表示する</span>
                          </label>
                        </div>
                      )}

                      {/* Text Input Area */}
                      <textarea
                        value={blk.text}
                        rows={blk.type === 'direction' && isSlugline ? 2 : blk.type === 'dialogue' ? 3 : isVisualCue || isAudioCue || isTransitionOrWait ? 2 : 4}
                        onChange={e => mutateStory(s => updateAnyBlock(s, blk.id, { text: e.target.value }))}
                        placeholder={
                          blk.type === 'dialogue'
                            ? '「セリフを入力してください」'
                            : blk.type === 'direction'
                            ? isSlugline
                              ? '〇 廃病院・地下室（夜）'
                              : 'ト書き・情景描写・登場人物の行動を入力'
                            : isVisualCue || isAudioCue || isTransitionOrWait
                            ? '演出キューのメモ・補足（プレイヤーではキューとして自動実行されます）'
                            : '本文を入力してください。|漢字《ルビ》記法も使用できます。'
                        }
                        className="w-full rounded border border-[#2e3340] bg-[#111318] p-2.5 text-sm leading-relaxed text-gray-100 focus:border-indigo-500 focus:outline-none resize-y font-sans"
                      />
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-gray-500 text-sm">
              左のリストからシーンを選択するか、新規シーンを追加してください。
            </div>
          )}
        </main>

        {/* ========================================================= */}
        {/* Right Column: Switchable Real-Time Preview (380px on lg+) */}
        {/* ========================================================= */}
        {!isZenMode && viewMode !== 'graph' && viewMode !== 'preview' && (
          <aside className={`${mobileStudioTab === 'preview' ? 'flex w-full' : 'hidden'} lg:flex lg:w-72 xl:w-80 2xl:w-96 lg:border-l border-[#2B2E36] bg-[#14161C] flex-col shrink-0 min-h-0`}>
            {/* Preview Tab Navigation */}
            <div className="flex border-b border-[#2B2E36] bg-[#181B21] p-1">
              <button
                onClick={() => setPreviewTab('screenplay')}
                className={`flex-1 flex items-center justify-center space-x-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                  previewTab === 'screenplay'
                    ? 'bg-[#252934] text-white shadow-sm'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <Film className="h-3.5 w-3.5 text-indigo-400" />
                <span>台本ビュー</span>
              </button>

              <button
                onClick={() => setPreviewTab('vertical')}
                className={`flex-1 flex items-center justify-center space-x-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                  previewTab === 'vertical'
                    ? 'bg-[#252934] text-white shadow-sm'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
                <span>縦書き文庫</span>
              </button>

              <button
                onClick={() => setPreviewTab('consistency')}
                className={`flex-1 flex items-center justify-center space-x-1 py-1.5 text-xs font-semibold rounded transition-colors relative ${
                  previewTab === 'consistency'
                    ? 'bg-[#252934] text-white shadow-sm'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <AlertCircle className="h-3.5 w-3.5 text-amber-400" />
                <span>世界設定整合</span>
                {(consistencyReport.some(c => !c.inWorldCode || c.warning) || scenarioIssues.some(i => i.severity !== 'suggestion')) && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block ml-0.5" />
                )}
              </button>
            </div>

            {/* Preview Content Area */}
            <div className="flex-1 overflow-y-auto p-4 min-h-0 bg-[#0f1115]">
              {/* TAB 1: Screenplay View */}
              {previewTab === 'screenplay' && (
                <div className="space-y-4 font-mono text-xs text-gray-300">
                  <div className="flex items-center justify-between pb-2 border-b border-[#232731]">
                    <span className="text-[11px] text-gray-400 font-sans">
                      標準台本レイアウト（柱・ト書き・台詞）
                    </span>
                    <button
                      onClick={() => handleCopyText(formatAsStandardScreenplay(story), 'screenplay')}
                      className="flex items-center space-x-1 rounded bg-[#212530] border border-[#343846] px-2 py-0.5 text-[11px] text-gray-200 hover:bg-[#2b303d]"
                    >
                      {copiedType === 'screenplay' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3 text-indigo-400" />}
                      <span>{copiedType === 'screenplay' ? '完了' : 'コピー'}</span>
                    </button>
                  </div>

                  <div className="text-center py-2">
                    <h3 className="text-sm font-bold text-white tracking-widest">『{story.title}』</h3>
                    <p className="text-[10px] text-gray-500 mt-0.5">種別: {WORK_KIND_LABELS[story.kind]?.label}</p>
                  </div>

                  {story.chapters.map(ch => (
                    <div key={ch.id} className="space-y-3">
                      <div className="border-t border-b border-[#2b2f3a] py-1 text-center font-bold text-indigo-300">
                        【{ch.title}】
                      </div>

                      {ch.scenes.map(sc => {
                        const timeStr = typeof (sc as any).timestamp === 'number' ? ` (t=${(sc as any).timestamp})` : '';
                        return (
                          <div key={sc.id} className="space-y-2">
                            <div className="text-gray-400 font-bold border-l-2 border-indigo-500 pl-2">
                              ▼ {sc.title}{timeStr}
                            </div>

                            {sc.blocks.map(b => {
                              if (b.type === 'direction') {
                                if (b.text.trim().startsWith('〇')) {
                                  return (
                                    <div key={b.id} className="font-bold text-white bg-[#1a1d26] p-1.5 rounded">
                                      {b.text.trim()}
                                    </div>
                                  );
                                }
                                return (
                                  <div key={b.id} className="pl-4 text-emerald-300/90 whitespace-pre-wrap leading-relaxed">
                                    {b.text.trim()}
                                  </div>
                                );
                              } else if (b.type === 'dialogue') {
                                const spk = b.character_id ? `${b.character_id}` : '';
                                return (
                                  <div key={b.id} className="pl-2 leading-relaxed">
                                    {spk && <strong className="text-indigo-300 mr-1">{spk}</strong>}
                                    <span className="text-gray-100">
                                      {b.text.trim().startsWith('「') ? b.text.trim() : `「${b.text.trim()}」`}
                                    </span>
                                  </div>
                                );
                              } else if (b.type === 'narration') {
                                return (
                                  <div key={b.id} className="pl-2 text-cyan-300 leading-relaxed italic">
                                    （N）「{b.text.trim().replace(/^「|」$/g, '')}」
                                  </div>
                                );
                              } else if (b.type === 'note') {
                                return (
                                  <div key={b.id} className="text-amber-400/80 text-[11px] bg-amber-950/20 p-1 rounded">
                                    /* {b.text.trim()} */
                                  </div>
                                );
                              } else {
                                return (
                                  <div key={b.id} className="pl-2 text-gray-300 whitespace-pre-wrap leading-relaxed">
                                    {renderRubyText(b.text)}
                                  </div>
                                );
                              }
                            })}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}

              {/* TAB 2: Vertical Novel View (writing-mode: vertical-rl) */}
              {previewTab === 'vertical' && (
                <div className="h-full flex flex-col">
                  <div className="pb-2 border-b border-[#232731] text-[11px] text-gray-400 mb-2 flex items-center justify-between">
                    <span>小説・ライトノベル縦書きプレビュー（ルビ対応）</span>
                    <button
                      onClick={() => handleCopyText(formatAsNovelText(story), 'novel')}
                      className="flex items-center space-x-1 rounded bg-[#212530] border border-[#343846] px-2 py-0.5 text-[11px] text-gray-200 hover:bg-[#2b303d]"
                    >
                      {copiedType === 'novel' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3 text-emerald-400" />}
                      <span>{copiedType === 'novel' ? '完了' : '原稿コピー'}</span>
                    </button>
                  </div>

                  <div className="flex-1 overflow-x-auto overflow-y-hidden rounded border border-[#2b2e38] bg-[#14161d] p-4 min-h-[220px] sm:min-h-[280px]">
                    <div
                      style={{
                        writingMode: 'vertical-rl',
                        textOrientation: 'mixed',
                        fontFamily: "'Noto Serif JP', 'Source Serif 4', 'Yu Mincho', serif"
                      }}
                      className="h-full space-y-reverse space-y-6 text-sm text-gray-200 leading-8 select-text tracking-wide whitespace-pre-wrap"
                    >
                      <h2 className="font-bold text-base text-white tracking-widest pl-2">
                        {story.title}
                      </h2>

                      {story.chapters.map(ch => (
                        <React.Fragment key={ch.id}>
                          <div className="font-bold text-indigo-400 my-2 text-sm">
                            ■ {ch.title}
                          </div>

                          {ch.scenes.map(sc => (
                            <div key={sc.id} className="space-y-4">
                              {sc.blocks.map(b => (
                                <p
                                  key={b.id}
                                  className={b.type === 'dialogue' ? 'text-white' : 'text-gray-300 indent-4'}
                                >
                                  {b.type === 'dialogue' && b.character_id && (
                                    <span className="text-indigo-300 font-sans text-xs inline-block ml-1">
                                      【{b.character_id}】
                                    </span>
                                  )}
                                  {renderRubyText(b.text)}
                                </p>
                              ))}
                            </div>
                          ))}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: World Lore Consistency & 4-Domain Contradiction Inspector */}
              {previewTab === 'consistency' && (
                <div className="space-y-4">
                  <div className="pb-2 border-b border-[#232731] flex items-center justify-between gap-2 text-xs text-gray-400">
                    <span>4領域の決定論的矛盾検知と登場人物照合</span>
                    {onOpenImpactMap && scriptIssues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenImpactMap(scriptIssues[0]?.id || null)}
                        className="px-2 py-0.5 rounded bg-[#1F242D] hover:bg-[#2A303C] border border-[#343B4B] text-sky-300 text-[10px] flex items-center gap-1 whitespace-nowrap"
                      >
                        <Network className="w-3 h-3" />
                        <span>影響マップ</span>
                      </button>
                    )}
                  </div>

                  {/* Interactive v2 Scenario Structure & Branch Validation */}
                  {isV2 && (
                    <div className="space-y-2 pb-2 border-b border-[#232731]">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-gray-300">
                        <span>シナリオ構造・分岐検証 ({scenarioIssues.length}件)</span>
                        <button
                          type="button"
                          onClick={() => setViewMode('graph')}
                          className="text-[10px] text-purple-300 hover:underline"
                        >
                          グラフで確認
                        </button>
                      </div>
                      {scenarioIssues.length === 0 ? (
                        <div className="rounded-lg border border-emerald-800/40 bg-emerald-950/15 p-2.5 text-xs text-emerald-300 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>分岐構造・フラグ・素材参照にエラーはありません。</span>
                        </div>
                      ) : (
                        scenarioIssues.map((iss) => (
                          <div
                            key={iss.id}
                            className={`rounded-lg border p-2.5 text-xs space-y-1 ${
                              iss.severity === 'error'
                                ? 'border-rose-800/60 bg-rose-950/20 text-rose-200'
                                : iss.severity === 'warning'
                                ? 'border-amber-800/60 bg-amber-950/20 text-amber-200'
                                : 'border-sky-800/60 bg-sky-950/20 text-sky-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold">{iss.title}</span>
                              {iss.sceneId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    for (const ch of story.chapters) {
                                      if (ch.scenes.some(sc => sc.id === iss.sceneId)) {
                                        setSelectedChapterId(ch.id);
                                        setSelectedSceneId(iss.sceneId!);
                                        break;
                                      }
                                    }
                                    setViewMode('editor');
                                    setMobileStudioTab('editor');
                                  }}
                                  className="px-2 py-0.5 rounded bg-[#1E222B] hover:bg-[#2A303D] border border-[#343B4B] text-[10px] text-gray-200 shrink-0"
                                >
                                  移動
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] opacity-90 leading-relaxed">{iss.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* Detected Story Contradictions across all chapters/scenes */}
                  {scriptIssues.length > 0 ? (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold text-gray-300">
                        検知された矛盾・校正事項 ({scriptIssues.length}件)
                      </div>
                      {scriptIssues.map(iss => {
                        const targetChap = story.chapters[iss.chapterIndex];
                        const targetScene = targetChap?.scenes[iss.sceneIndex];
                        return (
                          <div
                            key={iss.id}
                            className={`rounded-lg border p-2.5 text-xs space-y-1.5 ${
                              iss.severity === 'error'
                                ? 'border-rose-800/60 bg-rose-950/20'
                                : iss.severity === 'warning'
                                ? 'border-amber-800/60 bg-amber-950/20'
                                : 'border-sky-800/60 bg-sky-950/20'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-gray-100">{iss.title}</div>
                                <div className="text-[10px] font-mono text-gray-400">
                                  {iss.domain ? STORY_DOMAIN_LABELS[iss.domain] : '検証'} · {targetScene?.title || `Scene ${iss.sceneIndex + 1}`}
                                </div>
                              </div>
                              {targetScene && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedChapterId(targetChap.id);
                                    setSelectedSceneId(targetScene.id);
                                    setSelectedIssueBlockId(iss.blockId);
                                    setMobileStudioTab('editor');
                                  }}
                                  className="px-2 py-1 lg:py-0.5 rounded bg-[#1E222B] hover:bg-[#2A303D] border border-[#343B4B] text-[10px] text-gray-200 whitespace-nowrap shrink-0"
                                >
                                  移動
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-gray-300 leading-relaxed">{iss.message}</p>
                            {iss.quickFixes && iss.quickFixes.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {iss.quickFixes.map(fix => (
                                  <button
                                    key={fix.id}
                                    type="button"
                                    onClick={() => handleQuickFixClick(fix)}
                                    className="px-2 py-0.5 rounded bg-emerald-900/50 hover:bg-emerald-800/70 border border-emerald-700/60 text-emerald-200 text-[10px] flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Zap className="w-2.5 h-2.5 text-emerald-400" />
                                    <span>{fix.label}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-emerald-800/40 bg-emerald-950/15 p-3 text-xs text-emerald-300 flex items-center space-x-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>台本と世界設定の間に4領域の矛盾はありません。</span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#232731] text-[11px] font-semibold text-gray-300">
                    話者登録状況
                  </div>

                  {consistencyReport.length === 0 ? (
                    <div className="p-4 text-center text-xs text-gray-500">
                      現在、登場人物は記録されていません。セリフブロックに話者名を入力すると照合されます。
                    </div>
                  ) : (
                    consistencyReport.map((charItem, idx) => (
                      <div
                        key={idx}
                        className={`rounded-lg border p-3 ${
                          !charItem.inWorldCode
                            ? 'border-amber-700/60 bg-amber-950/20'
                            : charItem.warning
                            ? 'border-red-700/60 bg-red-950/20'
                            : 'border-emerald-700/50 bg-emerald-950/15'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <User className="h-4 w-4 text-indigo-400" />
                            <span className="font-bold text-sm text-white">
                              {charItem.characterName}
                            </span>
                          </div>

                          <span className="text-[10px] text-gray-400 font-mono tabular-nums">
                            登場ブロック: {charItem.blockCount}回
                          </span>
                        </div>

                        <div className="mt-2 text-xs">
                          {charItem.inWorldCode ? (
                            <div className="flex items-center space-x-1.5 text-emerald-400 font-medium">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>WorldCode登録済み（{charItem.entityLayer || '通常レイヤー'}）</span>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="flex items-center space-x-1.5 text-amber-300 font-medium">
                                <AlertCircle className="h-3.5 w-3.5" />
                                <span>世界設定に未登録のキャラクターです</span>
                              </div>

                              {onAddEntityToWorld && (
                                <button
                                  onClick={() => {
                                    onAddEntityToWorld(charItem.characterName, 'Su-ken');
                                    setStatusMessage(`世界設定に [${charItem.characterName}:Character] を追加しました。`);
                                  }}
                                  className="flex items-center space-x-1 rounded bg-indigo-900/60 border border-indigo-600 px-2.5 py-1 text-[11px] text-indigo-200 hover:bg-indigo-800 transition-colors"
                                >
                                  <span>＋ 世界設定に登録する</span>
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          )}

                          {charItem.warning && (
                            <p className="mt-1.5 text-[11px] text-amber-300/90 bg-black/30 p-1.5 rounded">
                              {charItem.warning}
                            </p>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Mobile/Tablet Bottom Navigation (< lg, only in editor/corkboard modes) */}
      {!isZenMode && viewMode !== 'graph' && viewMode !== 'preview' && (
        <nav
          aria-label="Story Studio ナビゲーション"
          className="lg:hidden h-14 border-t border-[#2B2E36] bg-[#16181D] grid grid-cols-3 shrink-0"
        >
          <button
            type="button"
            data-testid="studio-mobile-nav-outline"
            onClick={() => setMobileStudioTab('outline')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] transition-colors ${
              mobileStudioTab === 'outline' ? 'text-indigo-400 bg-[#1B1F27]' : 'text-gray-400'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>構成</span>
          </button>

          <button
            type="button"
            data-testid="studio-mobile-nav-editor"
            onClick={() => setMobileStudioTab('editor')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] transition-colors ${
              mobileStudioTab === 'editor' ? 'text-indigo-400 bg-[#1B1F27]' : 'text-gray-400'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>執筆</span>
          </button>

          <button
            type="button"
            data-testid="studio-mobile-nav-preview"
            onClick={() => setMobileStudioTab('preview')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] transition-colors ${
              mobileStudioTab === 'preview' ? 'text-indigo-400 bg-[#1B1F27]' : 'text-gray-400'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>プレビュー</span>
            {totalWarningCount > 0 && (
              <span className="absolute top-1.5 right-6 px-1 min-w-[16px] h-4 rounded-full bg-amber-600 text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                {totalWarningCount}
              </span>
            )}
          </button>
        </nav>
      )}

      {/* Desktop Footer Status Bar */}
      <footer className="hidden lg:flex h-7 border-t border-[#2B2E36] bg-[#16181D] px-4 items-center justify-between text-[11px] text-gray-400 shrink-0">
        <div className="flex items-center space-x-3">
          <span>{statusMessage}</span>
          {isDirty() && <span className="text-amber-400 font-medium">● 未保存の変更あり</span>}
        </div>
        <div className="flex items-center space-x-3 text-gray-500 font-mono">
          <span>作品ID: {story.work_id}</span>
          <span>形式: {isV2 ? `${STORY_V2_FILE_SUFFIX} (v2 Interactive)` : `${STORY_FILE_SUFFIX} (v1)`}</span>
        </div>
      </footer>

      {/* ========================================================= */}
      {/* Universal Export Modal                                    */}
      {/* ========================================================= */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2.5 sm:p-4">
          <div className="w-full max-w-xl max-h-[92dvh] rounded-xl border border-[#383d4c] bg-[#181a22] shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-[#2b2e38] px-4 sm:px-5 py-3 sm:py-4 bg-[#1c1f28] shrink-0">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center space-x-2 min-w-0">
                  <Download className="h-4 w-4 text-amber-400 shrink-0" />
                  <span className="truncate">台本・シナリオのエクスポート</span>
                </h3>
                <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5 truncate">
                  日本標準脚本フォーマット、小説原稿、ゲームデータ（CSV）、印刷用PDFなど用途に合わせて出力できます。
                </p>
              </div>
              <button
                onClick={() => setIsExportModalOpen(false)}
                className="rounded p-1.5 text-gray-400 hover:text-white hover:bg-[#2a2e3a] shrink-0"
                title="閉じる"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3.5 sm:p-5 space-y-3 text-xs overflow-y-auto flex-1 min-h-0">
              {/* Portable Editable Project Package (.axral-story.zip) */}
              <div className="p-3.5 bg-[#121720] border border-cyan-700/60 rounded-lg space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-cyan-100 flex items-center space-x-1.5">
                      <Package className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span>編集用 Project Package ({STORY_PACKAGE_SUFFIX})</span>
                    </div>
                    <p className="text-gray-300 text-[11px] mt-0.5 leading-relaxed">
                      {isV2
                        ? `Story本体・IndexedDB内の画像音声素材（${story.assets.filter(a => storedAssetIds.has(a.id)).length}/${story.assets.length}件）・マニフェストを1つの編集可能なZIPへまとめ、別PCやDesktop版へそのまま持ち運べます。`
                        : 'Story本体・マニフェスト・連携中のWorldCode設定を1つの編集可能なZIPパッケージとして持ち運べます。'}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="studio-export-package-btn"
                    disabled={isBundlingExport}
                    onClick={handleExportProjectPackage}
                    className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded font-medium shadow shrink-0 self-start sm:self-auto whitespace-nowrap"
                  >
                    {isBundlingExport ? 'パッケージ生成中...' : '.axral-story.zip 保存'}
                  </button>
                </div>

                {getWorldProjectSnapshot && (
                  <label className="flex items-center gap-2 text-[11px] text-gray-300 pt-2 border-t border-[#222938] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeWorldInPackage}
                      onChange={(e) => setIncludeWorldInPackage(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-gray-600 bg-[#181d27] text-cyan-500 focus:ring-cyan-500"
                    />
                    <span>連携中の WorldCode 世界設定 (world.axral.json) と伏線データも同梱する</span>
                  </label>
                )}
              </div>

              {/* Option 1: Standard Japanese Screenplay Text */}
              <div className="p-3.5 bg-[#14161C] border border-[#2B2F3A] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-gray-100 flex items-center space-x-1.5">
                    <Film className="w-4 h-4 text-indigo-400" />
                    <span>標準脚本テキスト（柱・ト書き3字下げ・セリフ）</span>
                  </div>
                  <p className="text-gray-400 text-[11px] mt-0.5">
                    映画・アニメ・舞台・ボイスドラマ業界標準の清書フォーマットです。
                  </p>
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    onClick={() => handleCopyText(formatAsStandardScreenplay(story), 'export-screenplay')}
                    className="px-2.5 py-1.5 bg-[#252A36] hover:bg-[#303646] text-gray-200 rounded border border-[#3B4254] font-medium"
                  >
                    {copiedType === 'export-screenplay' ? '完了' : 'コピー'}
                  </button>
                  <button
                    onClick={() => triggerFileDownload(`${story.title || 'シナリオ'}_標準台本.txt`, formatAsStandardScreenplay(story))}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded font-medium shadow"
                  >
                    .txt 保存
                  </button>
                </div>
              </div>

              {/* Option 2: Novel Manuscript Text */}
              <div className="p-3.5 bg-[#14161C] border border-[#2B2F3A] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-gray-100 flex items-center space-x-1.5">
                    <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>小説・縦書き原稿テキスト</span>
                  </div>
                  <p className="text-gray-400 text-[11px] mt-0.5">
                    地の文1字下げ、かぎ括弧会話文、章立てを整理した小説用フォーマットです。
                  </p>
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    onClick={() => handleCopyText(formatAsNovelText(story), 'export-novel')}
                    className="px-2.5 py-1.5 bg-[#252A36] hover:bg-[#303646] text-gray-200 rounded border border-[#3B4254] font-medium"
                  >
                    {copiedType === 'export-novel' ? '完了' : 'コピー'}
                  </button>
                  <button
                    onClick={() => triggerFileDownload(`${story.title || 'シナリオ'}_小説原稿.txt`, formatAsNovelText(story))}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded font-medium shadow"
                  >
                    .txt 保存
                  </button>
                </div>
              </div>

              {/* Option 3: Game Scenario & Voice Recording CSV */}
              <div className="p-3.5 bg-[#14161C] border border-[#2B2F3A] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-gray-100 flex items-center space-x-1.5">
                    <Split className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>ゲームシナリオ・台詞収録用 CSV</span>
                  </div>
                  <p className="text-gray-400 text-[11px] mt-0.5">
                    章、シーン、順序、種別、話者、本文、タイムスタンプをスプレッドシート等で一元管理できます。
                  </p>
                </div>
                <button
                  onClick={() => triggerFileDownload(`${story.title || 'シナリオ'}_収録リスト.csv`, exportStoryAsCsv(story), 'text/csv;charset=utf-8')}
                  className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded font-medium shadow shrink-0 self-start sm:self-auto"
                >
                  .csv 保存
                </button>
              </div>

              {/* Option 4: Browser Print / PDF */}
              <div className="p-3.5 bg-[#14161C] border border-[#2B2F3A] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-gray-100 flex items-center space-x-1.5">
                    <Printer className="w-4 h-4 text-sky-400" />
                    <span>印刷 / PDF出力</span>
                  </div>
                  <p className="text-gray-400 text-[11px] mt-0.5">
                    ブラウザの印刷ダイアログを呼び出し、「PDFとして保存」または用紙印刷ができます。
                  </p>
                </div>
                <button
                  onClick={() => {
                    setPreviewTab('screenplay');
                    setTimeout(() => window.print(), 200);
                  }}
                  className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded font-medium shadow shrink-0"
                >
                  印刷 / PDF
                </button>
              </div>

              {isV2 && (
                <>
                  {/* Option 5: Standalone HTML Web Player */}
                  <div className="p-3.5 bg-[#14161C] border border-teal-700/50 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-sm text-gray-100 flex items-center space-x-1.5">
                        <Globe className="w-4 h-4 text-teal-400" />
                        <span>スタンドアロン Web プレイヤー (.html)</span>
                      </div>
                      <p className="text-gray-400 text-[11px] mt-0.5">
                        単一HTMLファイルにシナリオデータ・登録済み素材({story.assets.filter(a => storedAssetIds.has(a.id)).length}/{story.assets.length}件)・プレイヤーランタイムを埋め込んで書き出します。
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="studio-export-html-btn"
                      disabled={isBundlingExport}
                      onClick={handleExportStandaloneHtml}
                      className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded font-medium shadow shrink-0"
                    >
                      {isBundlingExport ? '生成中...' : '.html 出力'}
                    </button>
                  </div>

                  {/* Option 6: Offline Distribution ZIP Bundle */}
                  <div className="p-3.5 bg-[#14161C] border border-purple-700/50 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-sm text-gray-100 flex items-center space-x-1.5">
                        <Package className="w-4 h-4 text-purple-400" />
                        <span>オフライン配布パッケージ (.zip)</span>
                      </div>
                      <p className="text-gray-400 text-[11px] mt-0.5">
                        index.html・story.v2.axral-story.json・assets/ 配下の画像音声バイナリをまとめてZIP化します。
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="studio-export-zip-btn"
                      disabled={isBundlingExport}
                      onClick={handleExportOfflineZip}
                      className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded font-medium shadow shrink-0"
                    >
                      {isBundlingExport ? '生成中...' : '.zip 出力'}
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="border-t border-[#2b2e38] px-4 sm:px-5 py-3 bg-[#161820] flex justify-end shrink-0">
              <button
                onClick={() => setIsExportModalOpen(false)}
                className="rounded border border-[#373c49] bg-[#22252f] px-4 py-1.5 text-xs text-gray-300 hover:bg-[#2b303d]"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* Template Selection Modal                                   */}
      {/* ========================================================= */}
      {isTemplateModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2.5 sm:p-4">
          <div className="w-full max-w-2xl rounded-xl border border-[#383d4c] bg-[#181a22] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
            <div className="flex items-center justify-between gap-2 border-b border-[#2b2e38] px-4 sm:px-5 py-3 sm:py-4 bg-[#1c1f28] shrink-0">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center space-x-2 min-w-0">
                  <Sparkles className="h-4 w-4 text-indigo-400 shrink-0" />
                  <span className="truncate">構成テンプレートを選択</span>
                </h3>
                <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5 truncate">
                  ジャンルごとの王道構成（起承転結、三幕構成、マダミスなど）からすぐに執筆を開始できます。
                </p>
              </div>
              <button
                onClick={() => setIsTemplateModalOpen(false)}
                className="rounded p-1.5 text-gray-400 hover:text-white hover:bg-[#2a2e3a] shrink-0"
                title="閉じる"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3.5 sm:p-5 overflow-y-auto space-y-3 flex-1 min-h-0">
              <div className="text-[11px] font-semibold text-purple-300 uppercase tracking-wider">
                Interactive Story v2 テンプレート（分岐・演出・Web出力対応）
              </div>
              {STORY_V2_TEMPLATES.map(tpl => (
                <div
                  key={tpl.id}
                  data-testid={`studio-template-${tpl.id}`}
                  onClick={() => handleOpenNewFromTemplate(tpl)}
                  className="group rounded-lg border border-purple-700/40 bg-[#1a1c28] p-4 hover:border-purple-500 hover:bg-[#222538] cursor-pointer transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="rounded bg-purple-950/80 border border-purple-700/60 px-2 py-0.5 text-[10px] font-bold text-purple-300">
                        {tpl.badge}
                      </span>
                      <h4 className="font-bold text-sm text-white group-hover:text-purple-300 transition-colors">
                        {tpl.name}
                      </h4>
                    </div>
                    <p className="text-xs text-gray-400 leading-relaxed max-w-lg">
                      {tpl.description}
                    </p>
                  </div>

                  <button
                    onClick={e => {
                      e.stopPropagation();
                      handleOpenNewFromTemplate(tpl);
                    }}
                    className="shrink-0 rounded bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white group-hover:bg-purple-500 transition-colors shadow"
                  >
                    この構成で開始
                  </button>
                </div>
              ))}

              <div className="pt-2 text-[11px] font-semibold text-indigo-300 uppercase tracking-wider">
                Axral Story v1 テンプレート
              </div>
              {STORY_TEMPLATES.map(tpl => (
                <div
                  key={tpl.id}
                  onClick={() => handleOpenNewFromTemplate(tpl)}
                  className="group rounded-lg border border-[#2e3342] bg-[#1c202a] p-4 hover:border-indigo-500 hover:bg-[#222735] cursor-pointer transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="rounded bg-indigo-950/80 border border-indigo-700/60 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                        {tpl.badge}
                      </span>
                      <h4 className="font-bold text-sm text-white group-hover:text-indigo-300 transition-colors">
                        {tpl.name}
                      </h4>
                    </div>
                    <p className="text-xs text-gray-400 leading-relaxed max-w-lg">
                      {tpl.description}
                    </p>
                  </div>

                  <button
                    onClick={e => {
                      e.stopPropagation();
                      handleOpenNewFromTemplate(tpl);
                    }}
                    className="shrink-0 rounded bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white group-hover:bg-indigo-500 transition-colors shadow"
                  >
                    この構成で開始
                  </button>
                </div>
              ))}
            </div>

            <div className="border-t border-[#2b2e38] px-5 py-3 bg-[#161820] flex justify-end">
              <button
                onClick={() => setIsTemplateModalOpen(false)}
                className="rounded border border-[#373c49] bg-[#22252f] px-4 py-1.5 text-xs text-gray-300 hover:bg-[#2b303d]"
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Script & Cast Analytics Dashboard Modal */}
      {isAnalyticsOpen && (
        <ScriptAnalyticsModal
          story={story}
          onClose={() => setIsAnalyticsOpen(false)}
        />
      )}

      {/* World Bible Compendium Wiki Modal */}
      {isWorldBibleOpen && (
        <WorldBibleModal
          worldModel={worldModel || { entities: {}, relations: {} } as any}
          story={story}
          events={events}
          allLayers={allLayers}
          onClose={() => setIsWorldBibleOpen(false)}
        />
      )}

      {/* Dynamic Relationship & Faction Web Graph Modal */}
      {isRelationshipModalOpen && (
        <RelationshipGraphModal
          isOpen={isRelationshipModalOpen}
          onClose={() => setIsRelationshipModalOpen(false)}
          worldModel={worldModel || { entities: {}, relations: {} } as any}
          engine={engine}
          currentTimestamp={typeof (currentScene as any)?.timestamp === 'number' ? (currentScene as any).timestamp : 0}
          initialFocusedEntity={initialFocusedEntity}
          onOpenWiki={(name) => {
            setInitialFocusedEntity(name);
            setIsWorldBibleOpen(true);
          }}
        />
      )}

      {/* Foreshadowing & Plot Flag Tracker Drawer */}
      {isForeshadowingDrawerOpen && (
        <ForeshadowingDrawer
          isOpen={isForeshadowingDrawerOpen}
          onClose={() => setIsForeshadowingDrawerOpen(false)}
          story={story}
          items={foreshadowingItems}
          onUpdateItems={handleUpdateForeshadowingItems}
          onSelectScene={(scId) => {
            for (const ch of story.chapters) {
              if (ch.scenes.some(s => s.id === scId)) {
                setSelectedChapterId(ch.id);
                setSelectedSceneId(scId);
                break;
              }
            }
          }}
        />
      )}

      {/* World Setting Auto-Extraction Drawer */}
      <StoryExtractorDrawer
        isOpen={isExtractorOpen}
        onClose={() => setIsExtractorOpen(false)}
        report={extractionReport}
        allLayers={allLayers}
        onCommitEntity={(entity) => {
          onAddEntityToWorld?.(entity.name, entity.suggestedLayer);
          setStatusMessage(`「${entity.name}」を世界線モデル（${entity.suggestedLayer}）に反映しました。`);
        }}
        onCommitRelation={(rel) => {
          onAddRelationToWorld?.(rel.sourceName, rel.targetName, rel.relType);
          setStatusMessage(`関係「${rel.sourceName} → ${rel.targetName} : ${rel.relType}」を世界線に反映しました。`);
        }}
        onCommitAll={(entities, relations) => {
          const codex = formatCandidatesToCodex(entities, relations);
          if (onAddBatchCodex) {
            onAddBatchCodex(codex);
          } else {
            entities.forEach(e => onAddEntityToWorld?.(e.name, e.suggestedLayer));
            relations.forEach(r => onAddRelationToWorld?.(r.sourceName, r.targetName, r.relType));
          }
          setStatusMessage(`候補 ${entities.length + relations.length} 件を一括で世界設定に反映しました。`);
        }}
      />

      {/* Semantic Search Modal within Story Studio */}
      <SemanticSearchModal
        isOpen={isSemanticSearchOpen}
        onClose={() => setIsSemanticSearchOpen(false)}
        worldModel={worldModel as any}
        story={story}
        foreshadowingItems={foreshadowingItems}
        events={events}
        onJumpToScene={(scId) => {
          for (const ch of story.chapters) {
            if (ch.scenes.some(s => s.id === scId)) {
              setSelectedChapterId(ch.id);
              setSelectedSceneId(scId);
              break;
            }
          }
        }}
        onOpenWiki={(name) => {
          setInitialFocusedEntity(name);
          setIsWorldBibleOpen(true);
        }}
      />
      {/* Media Asset Manager Modal (v2) */}
      {isAssetManagerOpen && isV2 && (
        <AssetManagerModal
          story={story}
          knownCharacters={knownCharacters}
          hasActiveScene={Boolean(currentScene)}
          onUpsertAsset={(asset) => mutateV2(s => upsertAsset(s, asset))}
          onDeleteAsset={(assetId) => mutateV2(s => deleteAsset(s, assetId))}
          onInsertCueForAsset={(asset) => {
            handleInsertCueForAsset(asset);
            setIsAssetManagerOpen(false);
            setViewMode('editor');
          }}
          onExportProjectPackage={handleExportProjectPackage}
          onClose={() => setIsAssetManagerOpen(false)}
        />
      )}

      {/* v1 -> v2 Migration Protection & v1 Backup Vault Modal */}
      {migrationModalMode && (
        <MigrationBackupModal
          mode={migrationModalMode}
          storyV1={!isV2 ? (story as AxralStoryV1) : null}
          pendingTargetView={pendingMigrationView}
          backups={v1Backups}
          onSwitchMode={(nextMode) => setMigrationModalMode(nextMode)}
          onConfirmMigrate={handleExecuteVerifiedMigration}
          onDownloadBackup={handleDownloadV1Backup}
          onRestoreBackup={handleRestoreV1Backup}
          onDeleteBackup={handleDeleteV1Backup}
          onClose={() => {
            setMigrationModalMode(null);
            setPendingMigrationView(null);
          }}
        />
      )}

      {/* WorldCode Sync Confirmation Modal on Package Import */}
      {pendingWorldPackageRestore && pendingWorldPackageRestore.worldProject && (
        <div
          data-testid="package-world-restore-modal"
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2.5 sm:p-4"
        >
          <div className="w-full max-w-lg max-h-[90dvh] rounded-xl border border-[#383d4c] bg-[#181a22] shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-[#2b2e38] px-4 sm:px-5 py-3 bg-[#1c1f28] shrink-0">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 min-w-0">
                  <ShieldCheck className="h-4 w-4 text-cyan-400 shrink-0" />
                  <span className="truncate">同梱 WorldCode データの復元確認</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingWorldPackageRestore(null)}
                className="rounded p-1.5 text-gray-400 hover:text-white hover:bg-[#2a2e3a] shrink-0"
                title="閉じる"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 text-xs overflow-y-auto flex-1 min-h-0">
              <p className="text-gray-200 leading-relaxed">
                読み込んだ Project Package には Story データと素材に加えて、WorldCode プロジェクトデータ（world.axral.json）が含まれています。現在の WorldCode ワークスペースもこのパッケージの内容で復元しますか？
              </p>
              <div className="rounded-lg border border-[#2d3240] bg-[#14161c] p-3 space-y-1.5 text-[11px] text-gray-300 tabular-nums">
                <div>
                  タイムラインイベント: {pendingWorldPackageRestore.worldProject.events.length} 件 · 分岐: {pendingWorldPackageRestore.worldProject.timeline.branches?.length ?? 1} 件
                </div>
                <div className="text-gray-400 font-mono truncate">
                  本文先頭: {pendingWorldPackageRestore.worldProject.text.split('\n')[0] || '(空)'}
                </div>
              </div>
            </div>

            <div className="border-t border-[#2b2e38] px-4 sm:px-5 py-3 bg-[#161820] flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingWorldPackageRestore(null)}
                className="rounded border border-[#373c49] bg-[#22252f] px-3.5 py-1.5 text-xs text-gray-300 hover:bg-[#2b303d] whitespace-nowrap"
              >
                Story のみ開く
              </button>
              <button
                type="button"
                data-testid="package-restore-world-confirm-btn"
                onClick={() => {
                  const wp = pendingWorldPackageRestore.worldProject;
                  if (wp && onRestoreWorldProject) {
                    onRestoreWorldProject(wp);
                    setStatusMessage(
                      `パッケージ内の Story・素材に加え、WorldCode 世界設定も復元しました。`
                    );
                  }
                  setPendingWorldPackageRestore(null);
                }}
                className="rounded bg-cyan-600 hover:bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-white shadow whitespace-nowrap"
              >
                WorldCode も復元する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default StoryAuthoring;
