import React, { useState, useRef, useEffect } from 'react';
import { 
  FolderOpen, 
  Save, 
  Download, 
  AlertTriangle, 
  Sparkles, 
  RotateCcw,
  BookOpen,
  ChevronDown,
  Undo2,
  Redo2,
  Search,
  Zap,
  Menu,
  X,
  Share2
} from 'lucide-react';

interface HeaderProps {
  onOpenFile: () => void;
  onSaveFile: () => void;
  onSaveProject: () => void;
  onExportJson: () => void;
  onResolveConflicts: () => void;
  conflictCount: number;
  onInsertTemplate: (template: string) => void;
  onResetSample: () => void;
  onOpenStoryAuthoring: () => void;
  onOpenRelationshipGraph?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  undoCount?: number;
  redoCount?: number;
  onOpenSemanticSearch?: () => void;
  parseStats?: { durationMs: number; isIncremental: boolean; reusedLines: number };
}

const TEMPLATE_ITEMS: { label: string; template: string; colorClass?: string; group: 'syntax' | 'directive' }[] = [
  { label: '[名前:型:Layer] (Entity宣言)', template: '[名前:Character:Su-ken]', group: 'syntax' },
  { label: '[A:型] -> [B:型] : 関係 (明示Relation)', template: '[A:Character] -> [B:Organization] : 所属', group: 'syntax' },
  { label: 'A -> B : 関係 (Shorthand)', template: 'A -> B : 対立', group: 'syntax' },
  { label: 'A -> B : 関係 [secret] [t:0..10]', template: 'Alice -> Bob : 師弟 [secret] [t:0..10]', group: 'syntax' },
  { label: '@loc 名前 @ 場所 (現在地指定)', template: '@loc Alice @ 王都', colorClass: 'text-teal-300', group: 'directive' },
  { label: '@attr 名前.age = 20 (属性定義)', template: '@attr Alice.age = 20', colorClass: 'text-violet-300', group: 'directive' },
  { label: '@alias 名前 : 別名1, 別名2 (別名登録)', template: '@alias Alice : アリス, 蒼の魔女', colorClass: 'text-cyan-300', group: 'directive' },
  { label: '@secret 秘密キー : キーワード (秘密定義)', template: '@secret 秘密の儀式 : 儀式, 禁呪', colorClass: 'text-rose-300', group: 'directive' },
  { label: '@know 名前 : 秘密キー (初期知識)', template: '@know Bob : 秘密の儀式', colorClass: 'text-indigo-300', group: 'directive' },
];

export const Header: React.FC<HeaderProps> = ({
  onOpenFile,
  onSaveFile,
  onSaveProject,
  onExportJson,
  onResolveConflicts,
  conflictCount,
  onInsertTemplate,
  onResetSample,
  onOpenStoryAuthoring,
  onOpenRelationshipGraph,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  undoCount = 0,
  redoCount = 0,
  onOpenSemanticSearch,
  parseStats
}) => {
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [patchesMenuOpen, setPatchesMenuOpen] = useState(false);
  const [templatesMenuOpen, setTemplatesMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileTemplatesExpanded, setMobileTemplatesExpanded] = useState(false);

  const fileMenuRef = useRef<HTMLDivElement>(null);
  const patchesMenuRef = useRef<HTMLDivElement>(null);
  const templatesMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (fileMenuRef.current && !fileMenuRef.current.contains(event.target as Node)) {
        setFileMenuOpen(false);
      }
      if (patchesMenuRef.current && !patchesMenuRef.current.contains(event.target as Node)) {
        setPatchesMenuOpen(false);
      }
      if (templatesMenuRef.current && !templatesMenuRef.current.contains(event.target as Node)) {
        setTemplatesMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setFileMenuOpen(false);
        setPatchesMenuOpen(false);
        setTemplatesMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <header className="relative h-12 bg-[#181B20] border-b border-[#2B2E36] px-2.5 lg:px-4 flex items-center justify-between gap-2 select-none z-30 shrink-0 overflow-hidden">
      {/* Left: Branding & Desktop Menus */}
      <div className="flex items-center space-x-2 lg:space-x-3 min-w-0 flex-1 overflow-hidden">
        <div className="flex items-center space-x-2 min-w-0">
          <div className="flex items-baseline space-x-2 min-w-0">
            <span className="font-semibold text-sm tracking-wide text-white truncate whitespace-nowrap">
              Axral WorldCode
            </span>
            <span className="text-[11px] text-gray-400 font-mono hidden 2xl:inline-block whitespace-nowrap">
              MVP1 (Explicit Text → Graph)
            </span>
          </div>
        </div>

        {/* Desktop Menu Bar (lg+) */}
        <div className="hidden lg:flex items-center space-x-1 shrink-0">
          {/* File Menu */}
          <div className="relative" ref={fileMenuRef}>
            <button
              id="file-menu-button"
              onClick={() => setFileMenuOpen(!fileMenuOpen)}
              className="px-2.5 py-1 text-xs text-gray-300 hover:text-white hover:bg-[#252830] rounded flex items-center space-x-1 transition-colors whitespace-nowrap"
            >
              <span>File</span>
              <ChevronDown className="w-3 h-3 text-gray-400" />
            </button>
            {fileMenuOpen && (
              <div className="absolute left-0 top-full mt-1 w-56 bg-[#1F2228] border border-[#323640] rounded shadow-xl py-1 text-xs z-50">
                <button
                  id="menu-open-file"
                  onClick={() => { onOpenFile(); setFileMenuOpen(false); }}
                  className="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-[#2A2E38] flex items-center space-x-2"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                  <span>Open Codex Text / Project...</span>
                </button>
                <button
                  id="menu-save-file"
                  onClick={() => { onSaveFile(); setFileMenuOpen(false); }}
                  className="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-[#2A2E38] flex items-center space-x-2"
                >
                  <Save className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Save Codex Text (.txt / .md)</span>
                </button>
                <button
                  id="menu-save-project"
                  onClick={() => { onSaveProject(); setFileMenuOpen(false); }}
                  className="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-[#2A2E38] flex items-center space-x-2"
                >
                  <Save className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Save Axral Project (.axral.json)</span>
                </button>
                <div className="border-t border-[#323640] my-1" />
                <button
                  id="menu-export-json"
                  onClick={() => { onExportJson(); setFileMenuOpen(false); }}
                  className="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-[#2A2E38] flex items-center space-x-2"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  <span>Export Canonical Data (JSON)...</span>
                </button>
              </div>
            )}
          </div>

          {/* Patches Menu */}
          <div className="relative" ref={patchesMenuRef}>
            <button
              id="patches-menu-button"
              onClick={() => setPatchesMenuOpen(!patchesMenuOpen)}
              className={`px-2.5 py-1 text-xs rounded flex items-center space-x-1 transition-colors whitespace-nowrap ${
                conflictCount > 0 
                  ? 'bg-amber-950/60 text-amber-300 border border-amber-800/50 hover:bg-amber-900/60' 
                  : 'text-gray-300 hover:text-white hover:bg-[#252830]'
              }`}
            >
              {conflictCount > 0 && <AlertTriangle className="w-3 h-3 text-amber-400" />}
              <span>Patches</span>
              {conflictCount > 0 && (
                <span className="bg-amber-500 text-black text-[10px] font-bold px-1.5 py-0.2 rounded-full tabular-nums">
                  {conflictCount}
                </span>
              )}
              <ChevronDown className="w-3 h-3 text-gray-400" />
            </button>
            {patchesMenuOpen && (
              <div className="absolute left-0 top-full mt-1 w-64 bg-[#1F2228] border border-[#323640] rounded shadow-xl py-1 text-xs z-50">
                <button
                  id="menu-resolve-conflicts"
                  onClick={() => { onResolveConflicts(); setPatchesMenuOpen(false); }}
                  className="w-full px-3 py-2 text-left text-gray-200 hover:bg-[#2A2E38] flex items-center justify-between"
                >
                  <div className="flex items-center space-x-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                    <span>Resolve Conflicts...</span>
                  </div>
                  {conflictCount > 0 && (
                    <span className="text-[10px] text-amber-400 bg-amber-950 px-1.5 py-0.5 rounded border border-amber-800 tabular-nums">
                      {conflictCount} 件
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Quick Insert Templates */}
          <div className="relative" ref={templatesMenuRef}>
            <button
              id="templates-menu-button"
              onClick={() => setTemplatesMenuOpen(!templatesMenuOpen)}
              className="px-2.5 py-1 text-xs text-gray-300 hover:text-white hover:bg-[#252830] rounded flex items-center space-x-1 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3 text-indigo-400" />
              <span>Templates</span>
              <ChevronDown className="w-3 h-3 text-gray-400" />
            </button>
            {templatesMenuOpen && (
              <div className="absolute left-0 top-full mt-1 w-72 bg-[#1F2228] border border-[#323640] rounded shadow-xl py-1 text-xs z-50">
                <div className="px-3 py-1 text-[10px] text-gray-400 uppercase font-semibold">Insert Codex Syntax</div>
                {TEMPLATE_ITEMS.filter(t => t.group === 'syntax').map(item => (
                  <button
                    key={item.label}
                    onClick={() => { onInsertTemplate(item.template); setTemplatesMenuOpen(false); }}
                    className="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-[#2A2E38] font-mono text-[11px]"
                  >
                    {item.label}
                  </button>
                ))}
                <div className="border-t border-[#323640] my-1" />
                <div className="px-3 py-1 text-[10px] text-gray-400 uppercase font-semibold">検証用ディレクティブ</div>
                {TEMPLATE_ITEMS.filter(t => t.group === 'directive').map(item => (
                  <button
                    key={item.label}
                    onClick={() => { onInsertTemplate(item.template); setTemplatesMenuOpen(false); }}
                    className={`w-full px-3 py-1.5 text-left hover:bg-[#2A2E38] font-mono text-[11px] ${item.colorClass || 'text-gray-200'}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Center/Right Controls */}
      <div className="flex items-center space-x-1.5 lg:space-x-2 shrink-0">
        {/* Undo / Redo Controls */}
        <div className="flex items-center bg-[#1d2027] border border-[#323642] rounded p-0.5 space-x-0.5">
          <button
            id="btn-global-undo"
            onClick={onUndo}
            disabled={!canUndo}
            className="min-h-[34px] min-w-[34px] lg:min-h-0 lg:min-w-0 p-1.5 lg:p-1 rounded text-gray-300 hover:text-white hover:bg-[#282c37] disabled:opacity-30 disabled:hover:bg-transparent transition-colors flex items-center justify-center gap-1 text-[11px]"
            title="元に戻す (Ctrl+Z / Cmd+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
            {undoCount > 0 && <span className="hidden xl:inline text-[10px] text-gray-400 font-mono tabular-nums pr-0.5">{undoCount}</span>}
          </button>
          <button
            id="btn-global-redo"
            onClick={onRedo}
            disabled={!canRedo}
            className="min-h-[34px] min-w-[34px] lg:min-h-0 lg:min-w-0 p-1.5 lg:p-1 rounded text-gray-300 hover:text-white hover:bg-[#282c37] disabled:opacity-30 disabled:hover:bg-transparent transition-colors flex items-center justify-center gap-1 text-[11px]"
            title="やり直す (Ctrl+Y / Cmd+Shift+Z)"
          >
            <Redo2 className="w-3.5 h-3.5" />
            {redoCount > 0 && <span className="hidden xl:inline text-[10px] text-gray-400 font-mono tabular-nums pr-0.5">{redoCount}</span>}
          </button>
        </div>

        {/* Semantic Search Button */}
        {onOpenSemanticSearch && (
          <button
            id="btn-semantic-search"
            onClick={onOpenSemanticSearch}
            className="hidden lg:flex items-center space-x-1.5 px-2.5 py-1 text-xs text-neutral-300 hover:text-white bg-[#1f232d] hover:bg-[#292f3d] border border-[#343b4b] rounded shadow-xs transition-colors whitespace-nowrap"
            title="人物・シーン・伏線の横断セマンティック類似検索 (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden xl:inline">セマンティック検索</span>
            <span className="text-[10px] font-mono text-gray-400 bg-[#161820] px-1 py-0.2 rounded border border-[#2c3240] hidden 2xl:inline">
              Ctrl+K
            </span>
          </button>
        )}

        {/* Incremental Parse Latency */}
        {parseStats && (
          <div
            className="hidden 2xl:flex items-center space-x-1 px-2 py-0.5 text-[10px] font-mono tabular-nums text-gray-400 bg-[#161820] border border-[#2b2f3a] rounded"
            title={`パース時間: ${parseStats.durationMs}ms (${parseStats.isIncremental ? `差分キャッシュ再利用: ${parseStats.reusedLines}行` : 'フルパース'})`}
          >
            <Zap className="w-3 h-3 text-amber-400" />
            <span>{parseStats.durationMs}ms</span>
          </div>
        )}

        {onOpenRelationshipGraph && (
          <button
            id="menu-open-relationship-graph"
            onClick={onOpenRelationshipGraph}
            className="hidden lg:flex items-center space-x-1.5 px-2.5 xl:px-3 py-1 text-xs font-semibold text-cyan-200 hover:text-white bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-700/70 rounded shadow-sm transition-colors whitespace-nowrap"
            title="時間軸と連動する人物・勢力ダイナミック相関図を表示"
          >
            <span className="xl:hidden">相関図</span>
            <span className="hidden xl:inline">相関図 (Network Web)</span>
          </button>
        )}

        {/* Primary Action: Story Studio (Visible across all widths) */}
        <button
          id="menu-open-story-authoring"
          onClick={onOpenStoryAuthoring}
          className="min-h-[36px] lg:min-h-0 flex items-center space-x-1.5 px-2.5 xl:px-3 py-1 text-xs font-semibold text-indigo-200 hover:text-white bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-700/70 rounded shadow-sm transition-colors whitespace-nowrap"
        >
          <BookOpen className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span className="xl:hidden">台本</span>
          <span className="hidden xl:inline">台本・シナリオ執筆</span>
        </button>

        {/* Desktop Reset Sample */}
        <button
          id="btn-reset-sample"
          onClick={onResetSample}
          className="hidden lg:flex px-2 py-1 text-xs text-gray-400 hover:text-gray-200 hover:bg-[#252830] rounded items-center space-x-1 transition-colors whitespace-nowrap"
          title="サンプルテキストに戻す"
        >
          <RotateCcw className="w-3 h-3" />
          <span className="hidden xl:inline">Reset Sample</span>
        </button>

        {/* Compact / Mobile Menu Drawer Toggle (< lg) */}
        <button
          id="btn-mobile-menu"
          data-testid="mobile-header-menu-btn"
          onClick={() => setMobileMenuOpen(prev => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-label="メニューを開く"
          className="lg:hidden relative min-h-[38px] min-w-[38px] flex items-center justify-center rounded border border-[#323642] bg-[#1d2027] text-gray-200 hover:bg-[#282c37] transition-colors shrink-0"
        >
          {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          {conflictCount > 0 && !mobileMenuOpen && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border border-[#181B20]" />
          )}
        </button>
      </div>

      {/* Compact / Mobile Consolidated Slide-down Menu Drawer (< lg) */}
      {mobileMenuOpen && (
        <div
          data-testid="mobile-header-drawer"
          className="lg:hidden fixed inset-x-0 top-12 bottom-0 z-50 bg-black/70 backdrop-blur-xs flex flex-col"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="bg-[#181B20] border-b border-[#2B2E36] shadow-2xl max-h-[80dvh] overflow-y-auto p-3 space-y-3"
            onClick={e => e.stopPropagation()}
          >
            {/* Quick Cross-Navigation Tools */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 px-1">
                ツール・ビュー
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {onOpenSemanticSearch && (
                  <button
                    onClick={() => { onOpenSemanticSearch(); setMobileMenuOpen(false); }}
                    className="min-h-[44px] px-3 py-2 rounded-lg bg-[#1F232D] border border-[#303646] text-xs text-gray-100 flex items-center justify-between"
                  >
                    <span className="flex items-center space-x-2">
                      <Search className="w-4 h-4 text-cyan-400" />
                      <span>セマンティック検索</span>
                    </span>
                  </button>
                )}
                {onOpenRelationshipGraph && (
                  <button
                    onClick={() => { onOpenRelationshipGraph(); setMobileMenuOpen(false); }}
                    className="min-h-[44px] px-3 py-2 rounded-lg bg-cyan-950/50 border border-cyan-800/60 text-xs font-semibold text-cyan-200 flex items-center justify-between"
                  >
                    <span className="flex items-center space-x-2">
                      <Share2 className="w-4 h-4 text-cyan-400" />
                      <span>相関図 (Network Web)</span>
                    </span>
                  </button>
                )}
                <button
                  onClick={() => { onResolveConflicts(); setMobileMenuOpen(false); }}
                  className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs flex items-center justify-between ${
                    conflictCount > 0
                      ? 'bg-amber-950/50 border-amber-700/60 text-amber-200'
                      : 'bg-[#1F232D] border-[#303646] text-gray-200'
                  }`}
                >
                  <span className="flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span>パッチ競合解決 (Resolve Conflicts)</span>
                  </span>
                  {conflictCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-500 text-black font-bold text-[11px] tabular-nums">
                      {conflictCount}件
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* File Operations */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 px-1">
                ファイル操作
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  onClick={() => { onOpenFile(); setMobileMenuOpen(false); }}
                  className="min-h-[44px] px-3 py-2 rounded-lg bg-[#1C2027] border border-[#2D323E] text-xs text-gray-200 flex items-center space-x-2.5 text-left"
                >
                  <FolderOpen className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>ファイル / プロジェクトを開く...</span>
                </button>
                <button
                  onClick={() => { onSaveFile(); setMobileMenuOpen(false); }}
                  className="min-h-[44px] px-3 py-2 rounded-lg bg-[#1C2027] border border-[#2D323E] text-xs text-gray-200 flex items-center space-x-2.5 text-left"
                >
                  <Save className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Codex テキスト保存 (.md)</span>
                </button>
                <button
                  onClick={() => { onSaveProject(); setMobileMenuOpen(false); }}
                  className="min-h-[44px] px-3 py-2 rounded-lg bg-[#1C2027] border border-[#2D323E] text-xs text-gray-200 flex items-center space-x-2.5 text-left"
                >
                  <Save className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span>Axral プロジェクト保存 (.axral.json)</span>
                </button>
                <button
                  onClick={() => { onExportJson(); setMobileMenuOpen(false); }}
                  className="min-h-[44px] px-3 py-2 rounded-lg bg-[#1C2027] border border-[#2D323E] text-xs text-gray-200 flex items-center space-x-2.5 text-left"
                >
                  <Download className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Canonical JSON 書き出し</span>
                </button>
              </div>
            </div>

            {/* Templates Accordion */}
            <div className="space-y-1.5">
              <button
                onClick={() => setMobileTemplatesExpanded(prev => !prev)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#1C2027] border border-[#2D323E] text-xs text-gray-200 flex items-center justify-between"
              >
                <span className="flex items-center space-x-2">
                  <Sparkles className="w-4 h-4 text-indigo-400" />
                  <span>構文・ディレクティブテンプレート挿入</span>
                </span>
                <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${mobileTemplatesExpanded ? 'rotate-180' : ''}`} />
              </button>
              {mobileTemplatesExpanded && (
                <div className="bg-[#13161B] border border-[#2B2E36] rounded-lg divide-y divide-[#23262F]">
                  {TEMPLATE_ITEMS.map(item => (
                    <button
                      key={item.label}
                      onClick={() => { onInsertTemplate(item.template); setMobileMenuOpen(false); }}
                      className={`w-full min-h-[42px] px-3 py-2 text-left font-mono text-[11px] hover:bg-[#1E222B] ${item.colorClass || 'text-gray-200'}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Reset Sample */}
            <div className="pt-1 border-t border-[#262932]">
              <button
                onClick={() => { onResetSample(); setMobileMenuOpen(false); }}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#1B1E25] border border-[#2F333E] text-xs text-gray-300 flex items-center space-x-2"
              >
                <RotateCcw className="w-4 h-4 text-gray-400" />
                <span>サンプルテキストに戻す (Reset Sample)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

