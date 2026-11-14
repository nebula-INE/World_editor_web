import React, { useState, useRef, useEffect } from 'react';
import { 
  FolderOpen, 
  Save, 
  Download, 
  AlertTriangle, 
  FileCode, 
  Sparkles, 
  RotateCcw,
  BookOpen,
  ChevronDown,
  Undo2,
  Redo2,
  Search,
  Zap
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

  return (
    <header className="h-12 bg-[#181B20] border-b border-[#2B2E36] px-4 flex items-center justify-between select-none z-30">
      {/* Left: Branding & Menus */}
      <div className="flex items-center space-x-4">
        <div className="flex items-center space-x-2 mr-2">
          <div className="w-6 h-6 rounded bg-gradient-to-br from-indigo-500 to-sky-600 flex items-center justify-center font-bold text-xs text-white shadow-sm">
            A
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="font-semibold text-sm tracking-wide text-white">Axral WorldCode</span>
            <span className="text-[11px] text-gray-400 font-mono hidden sm:inline-block">MVP1 (Explicit Text → Graph)</span>
          </div>
        </div>

        {/* File Menu */}
        <div className="relative" ref={fileMenuRef}>
          <button
            id="file-menu-button"
            onClick={() => setFileMenuOpen(!fileMenuOpen)}
            className="px-2.5 py-1 text-xs text-gray-300 hover:text-white hover:bg-[#252830] rounded flex items-center space-x-1 transition-colors"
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
            className={`px-2.5 py-1 text-xs rounded flex items-center space-x-1 transition-colors ${
              conflictCount > 0 
                ? 'bg-amber-950/60 text-amber-300 border border-amber-800/50 hover:bg-amber-900/60' 
                : 'text-gray-300 hover:text-white hover:bg-[#252830]'
            }`}
          >
            {conflictCount > 0 && <AlertTriangle className="w-3 h-3 text-amber-400 animate-pulse" />}
            <span>Patches</span>
            {conflictCount > 0 && (
              <span className="bg-amber-500 text-black text-[10px] font-bold px-1.5 py-0.2 rounded-full">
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
                  <span className="text-[10px] text-amber-400 bg-amber-950 px-1.5 py-0.5 rounded border border-amber-800">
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
            className="px-2.5 py-1 text-xs text-gray-300 hover:text-white hover:bg-[#252830] rounded flex items-center space-x-1 transition-colors"
          >
            <Sparkles className="w-3 h-3 text-indigo-400" />
            <span>Templates</span>
            <ChevronDown className="w-3 h-3 text-gray-400" />
          </button>
          {templatesMenuOpen && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-[#1F2228] border border-[#323640] rounded shadow-xl py-1 text-xs z-50">
              <div className="px-3 py-1 text-[10px] text-gray-400 uppercase font-semibold">Insert Codex Syntax</div>
              <button
                onClick={() => { onInsertTemplate('[名前:Character:Su-ken]'); setTemplatesMenuOpen(false); }}
                className="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-[#2A2E38] font-mono text-[11px]"
              >
                [名前:型:Layer] (Entity宣言)
              </button>
              <button
                onClick={() => { onInsertTemplate('[A:Character] -> [B:Organization] : 所属'); setTemplatesMenuOpen(false); }}
                className="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-[#2A2E38] font-mono text-[11px]"
              >
                [A:型] -&gt; [B:型] : 関係 (明示Relation)
              </button>
              <button
                onClick={() => { onInsertTemplate('A -> B : 対立'); setTemplatesMenuOpen(false); }}
                className="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-[#2A2E38] font-mono text-[11px]"
              >
                A -&gt; B : 関係 (Shorthand)
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center space-x-2">
        {/* Undo / Redo Controls */}
        <div className="flex items-center bg-[#1d2027] border border-[#323642] rounded p-0.5 space-x-0.5">
          <button
            id="btn-global-undo"
            onClick={onUndo}
            disabled={!canUndo}
            className="p-1 rounded text-gray-300 hover:text-white hover:bg-[#282c37] disabled:opacity-30 disabled:hover:bg-transparent transition-colors flex items-center gap-1 text-[11px]"
            title="元に戻す (Ctrl+Z / Cmd+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
            {undoCount > 0 && <span className="text-[10px] text-gray-400 font-mono pr-0.5">{undoCount}</span>}
          </button>
          <button
            id="btn-global-redo"
            onClick={onRedo}
            disabled={!canRedo}
            className="p-1 rounded text-gray-300 hover:text-white hover:bg-[#282c37] disabled:opacity-30 disabled:hover:bg-transparent transition-colors flex items-center gap-1 text-[11px]"
            title="やり直す (Ctrl+Y / Cmd+Shift+Z)"
          >
            <Redo2 className="w-3.5 h-3.5" />
            {redoCount > 0 && <span className="text-[10px] text-gray-400 font-mono pr-0.5">{redoCount}</span>}
          </button>
        </div>

        {/* Semantic Search Button */}
        {onOpenSemanticSearch && (
          <button
            id="btn-semantic-search"
            onClick={onOpenSemanticSearch}
            className="flex items-center space-x-1.5 px-2.5 py-1 text-xs text-neutral-300 hover:text-white bg-[#1f232d] hover:bg-[#292f3d] border border-[#343b4b] rounded shadow-xs transition-colors"
            title="人物・シーン・伏線の横断セマンティック類似検索 (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden md:inline">セマンティック検索</span>
            <span className="text-[10px] font-mono text-gray-400 bg-[#161820] px-1 py-0.2 rounded border border-[#2c3240] hidden lg:inline">
              Ctrl+K
            </span>
          </button>
        )}

        {/* Incremental Parse Latency Pill */}
        {parseStats && (
          <div
            className="hidden xl:flex items-center space-x-1 px-2 py-0.5 text-[10px] font-mono text-gray-400 bg-[#161820] border border-[#2b2f3a] rounded"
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
            className="flex items-center space-x-1.5 px-3 py-1 text-xs font-semibold text-cyan-200 hover:text-white bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-700/70 rounded shadow-sm transition-colors"
            title="時間軸と連動する人物・勢力ダイナミック相関図を表示"
          >
            <span>相関図 (Network Web)</span>
          </button>
        )}

        <button
          id="menu-open-story-authoring"
          onClick={onOpenStoryAuthoring}
          className="flex items-center space-x-1.5 px-3 py-1 text-xs font-semibold text-indigo-200 hover:text-white bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-700/70 rounded shadow-sm transition-colors"
        >
          <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
          <span>台本・シナリオ執筆</span>
        </button>
      </div>

      {/* Right: Quick actions */}
      <div className="flex items-center space-x-2">
        <button
          id="btn-reset-sample"
          onClick={onResetSample}
          className="px-2.5 py-1 text-xs text-gray-400 hover:text-gray-200 hover:bg-[#252830] rounded flex items-center space-x-1 transition-colors"
          title="サンプルテキストに戻す"
        >
          <RotateCcw className="w-3 h-3" />
          <span className="hidden sm:inline">Reset Sample</span>
        </button>
      </div>
    </header>
  );
};
