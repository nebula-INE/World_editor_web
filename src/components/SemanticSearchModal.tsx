import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  X,
  User,
  Users,
  Film,
  Sparkles,
  Clock,
  ArrowRight,
  ExternalLink,
  BookOpen,
  Filter
} from 'lucide-react';
import {
  SemanticSearchEngine,
  SearchDoc,
  SearchResult,
  SearchCategory
} from '../core/semantic-search';
import type { WorldModel } from '../core/models';
import type { AnyAxralStory } from '../core/story-v2';
import type { ForeshadowingItem } from '../core/foreshadowing';
import type { Event as WorldEvent } from '../core/events';
import { getLayerColor } from '../core/layers';

interface SemanticSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  worldModel: WorldModel;
  story?: AnyAxralStory | null;
  foreshadowingItems?: ForeshadowingItem[];
  events?: WorldEvent[];
  onJumpToLine?: (line: number) => void;
  onJumpToScene?: (sceneId: string) => void;
  onOpenWiki?: (name: string) => void;
}

const CATEGORY_LABELS: Record<SearchCategory | 'all', { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  all: { label: 'すべて', icon: Search },
  entity: { label: '人物・組織', icon: User },
  relation: { label: '関係性', icon: Users },
  scene: { label: 'シーン・台本', icon: Film },
  foreshadowing: { label: '伏線・フラグ', icon: Sparkles },
  timeline_event: { label: '世界線事象', icon: Clock }
};

export const SemanticSearchModal: React.FC<SemanticSearchModalProps> = ({
  isOpen,
  onClose,
  worldModel,
  story,
  foreshadowingItems = [],
  events = [],
  onJumpToLine,
  onJumpToScene,
  onOpenWiki
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<SearchCategory | 'all'>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Build searchable documents collection
  const documents = useMemo<SearchDoc[]>(() => {
    const docs: SearchDoc[] = [];

    // 1. Entities
    if (worldModel?.entities) {
      for (const ent of Object.values(worldModel.entities)) {
        const line = ent.source_refs?.[0]?.line;
        docs.push({
          id: `ent_${ent.id}`,
          category: 'entity',
          title: ent.name,
          subtitle: `種別: ${ent.type} · レイヤー: ${ent.layer || '未所属'} · 状態: ${ent.existence}`,
          content: `${ent.aliases?.join(' ') || ''} ${JSON.stringify(ent.attributes || {})}`,
          metadata: { entityName: ent.name, line, layer: ent.layer }
        });
      }
    }

    // 2. Relations
    if (worldModel?.relations) {
      for (const rel of Object.values(worldModel.relations)) {
        const src = worldModel.entities[rel.source]?.name || rel.source;
        const tgt = worldModel.entities[rel.target]?.name || rel.target;
        const line = rel.source_refs?.[0]?.line;
        docs.push({
          id: `rel_${rel.id}`,
          category: 'relation',
          title: `${src} → ${tgt} : ${rel.type}`,
          subtitle: `関係性定義 · 確度: ${rel.status}`,
          content: `${src} ${tgt} ${rel.type} ${rel.ref_key || ''}`,
          metadata: { line, sourceName: src, targetName: tgt }
        });
      }
    }

    // 3. Story Scenes & Blocks
    if (story?.chapters) {
      for (const ch of story.chapters) {
        for (const sc of ch.scenes) {
          const blockTexts = sc.blocks.map(b => `${b.character_id ? b.character_id + ': ' : ''}${b.text}`).join('\n');
          docs.push({
            id: `scene_${sc.id}`,
            category: 'scene',
            title: `【${ch.title}】 ${sc.title}`,
            subtitle: `台本シーン · ${sc.blocks.length}ブロック · 視点: ${(sc as any).pov_character_id || '三人称'}`,
            content: `${(sc as any).synopsis || ''}\n${blockTexts}`,
            metadata: { sceneId: sc.id }
          });
        }
      }
    }

    // 4. Foreshadowing items
    for (const fsh of foreshadowingItems) {
      docs.push({
        id: `fsh_${fsh.id}`,
        category: 'foreshadowing',
        title: `伏線: ${fsh.title}`,
        subtitle: `重要度: ${fsh.importance === 'major' ? '本筋' : '布石'} · 状態: ${fsh.status}`,
        content: `${fsh.description} ${fsh.notes || ''} ${fsh.category || ''}`,
        metadata: { fshId: fsh.id, setupSceneId: fsh.setupSceneId }
      });
    }

    // 5. Timeline Events
    for (const ev of events) {
      const effectDesc = ev.effects.map(eff => `${eff.kind}: ${JSON.stringify(eff.payload)}`).join(', ');
      docs.push({
        id: `evt_${ev.id}`,
        category: 'timeline_event',
        title: `イベント (t=${ev.timestamp}): ${ev.type}`,
        subtitle: `参加者: ${ev.participants.join(', ') || '全体'}`,
        content: `${effectDesc} ${JSON.stringify(ev.metadata || {})}`,
        metadata: { timestamp: ev.timestamp }
      });
    }

    return docs;
  }, [worldModel, story, foreshadowingItems, events]);

  // Search Engine instance
  const engine = useMemo(() => {
    const e = new SemanticSearchEngine();
    e.indexDocuments(documents);
    return e;
  }, [documents]);

  // Results
  const results = useMemo<SearchResult[]>(() => {
    if (!query.trim()) {
      // Default recommended / recent documents
      return documents.slice(0, 8).map(doc => ({
        doc,
        score: 1.0,
        matchedTerms: []
      }));
    }
    return engine.search(query, { category: selectedCategory, limit: 16 });
  }, [engine, query, selectedCategory, documents]);

  // Focus search input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setSelectedIndex(0);
    }
  }, [isOpen]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < results.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : prev));
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      executeAction(results[selectedIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const executeAction = (result: SearchResult) => {
    const { doc } = result;
    if (doc.category === 'entity' && onOpenWiki && doc.metadata?.entityName) {
      onOpenWiki(doc.metadata.entityName);
      onClose();
    } else if (doc.category === 'scene' && onJumpToScene && doc.metadata?.sceneId) {
      onJumpToScene(doc.metadata.sceneId);
      onClose();
    } else if (doc.metadata?.line && onJumpToLine) {
      onJumpToLine(doc.metadata.line);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-start justify-center pt-4 sm:pt-10 lg:pt-16 px-2.5 sm:px-4 animate-in fade-in duration-150">
      <div
        onKeyDown={handleKeyDown}
        className="w-full max-w-2xl max-h-[90dvh] bg-neutral-900 border border-neutral-700/80 rounded-xl shadow-2xl flex flex-col overflow-hidden text-neutral-100"
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-3 sm:px-4 py-2.5 sm:py-3 border-b border-neutral-800 bg-neutral-950/80 gap-2 sm:gap-3 shrink-0">
          <Search className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="人物・勢力・台本・伏線を検索..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            className="flex-1 min-w-0 bg-transparent text-sm text-neutral-100 placeholder:text-neutral-500 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-neutral-400 hover:text-white px-1.5 py-1 text-[11px] rounded bg-neutral-800"
            >
              クリア
            </button>
          )}
          <span className="hidden sm:inline text-[10px] font-mono bg-neutral-800 text-neutral-400 px-1.5 py-0.5 rounded border border-neutral-700 shrink-0">
            Esc で閉じる
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1.5 rounded hover:bg-neutral-800 shrink-0"
            aria-label="検索を閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Filters */}
        <div className="flex items-center gap-1 px-3 sm:px-4 py-2 border-b border-neutral-800 bg-neutral-950/40 overflow-x-auto no-scrollbar text-xs shrink-0">
          {(Object.keys(CATEGORY_LABELS) as (SearchCategory | 'all')[]).map((catKey) => {
            const config = CATEGORY_LABELS[catKey];
            const Icon = config.icon;
            const isSelected = selectedCategory === catKey;
            return (
              <button
                key={catKey}
                type="button"
                onClick={() => setSelectedCategory(catKey)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-cyan-950 text-cyan-300 border border-cyan-700/60 font-medium'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{config.label}</span>
              </button>
            );
          })}
        </div>

        {/* Results List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
          {results.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-500">
              一致する設定・シーン・伏線が見つかりませんでした。
            </div>
          ) : (
            results.map((res, index) => {
              const { doc, score } = res;
              const isSelected = index === selectedIndex;
              const config = CATEGORY_LABELS[doc.category] || CATEGORY_LABELS.all;
              const Icon = config.icon;

              return (
                <div
                  key={doc.id}
                  onClick={() => executeAction(res)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`p-3 rounded-lg cursor-pointer transition-colors flex items-start justify-between gap-3 ${
                    isSelected
                      ? 'bg-neutral-800/90 border border-cyan-500/50 shadow-sm'
                      : 'hover:bg-neutral-800/40 border border-transparent'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div className="p-1.5 rounded bg-neutral-800/80 text-cyan-400 shrink-0 mt-0.5">
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-xs text-neutral-200 truncate">
                          {doc.title}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-neutral-800 text-neutral-400">
                          {config.label}
                        </span>
                      </div>
                      {doc.subtitle && (
                        <p className="text-[11px] text-neutral-400 mt-0.5 truncate">
                          {doc.subtitle}
                        </p>
                      )}
                      {doc.content && (
                        <p className="text-[10px] text-neutral-500 mt-1 line-clamp-2 leading-relaxed">
                          {doc.content}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="font-mono text-[10px] text-cyan-400 font-semibold tabular-nums">
                      {Math.round(score * 100)}%
                    </span>
                    <span className="text-[10px] text-neutral-500 flex items-center gap-0.5">
                      Enter <ArrowRight className="w-2.5 h-2.5" />
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="px-4 py-2 border-t border-neutral-800/80 bg-neutral-950/60 flex items-center justify-between gap-2 text-[11px] text-neutral-400 shrink-0">
          <div className="hidden sm:flex items-center gap-4">
            <span>↑↓ 選択移動</span>
            <span>Enter 決定ジャンプ</span>
          </div>
          <div className="ml-auto sm:ml-0">{results.length} 件一致</div>
        </div>
      </div>
    </div>
  );
};
