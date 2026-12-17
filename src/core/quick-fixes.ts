/**
 * Axral WorldCode - Deterministic Quick-Fix Executor
 * Applies non-destructive edits across Codex text, Timeline Events, and Story scenes.
 */

import type { QuickFixAction } from './contradiction-compiler';
import { newEvent, type Event } from './events';
import type { AnyAxralStory } from './story-v2';

export interface QuickFixContext {
  editorText: string;
  events: Event[];
  story?: AnyAxralStory | null;
}

export interface QuickFixResult {
  nextEditorText?: string;
  nextEvents?: Event[];
  nextStory?: AnyAxralStory;
  summary: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function upsertDirective(text: string, lineToSet: string, matchPrefixRegex?: RegExp): string {
  const lines = text.split('\n');
  if (matchPrefixRegex) {
    const idx = lines.findIndex(l => matchPrefixRegex.test(l.trim()));
    if (idx !== -1) {
      lines[idx] = lineToSet;
      return lines.join('\n');
    }
  }
  const explicitHeader = '# Explicit Entity Declarations';
  if (text.includes(explicitHeader)) {
    return text.replace(explicitHeader, `${explicitHeader}\n${lineToSet}`);
  }
  return `${text.trimEnd()}\n${lineToSet}\n`;
}

export function executeQuickFix(fix: QuickFixAction, ctx: QuickFixContext): QuickFixResult {
  const p = fix.params || {};

  switch (fix.kind) {
    case 'add_entity_codex': {
      const name = String(p.name || '').trim();
      const type = String(p.type || 'Character').trim();
      const layer = String(p.layer || 'Su-ken').trim();
      const decl = `[${name}:${type}:${layer}]`;
      if (!name) return { summary: '対象名が見つかりませんでした。' };
      if (ctx.editorText.includes(`[${name}:`)) {
        return { summary: `「${name}」は既に宣言されています。` };
      }
      const nextText = upsertDirective(ctx.editorText, decl);
      return {
        nextEditorText: nextText,
        summary: `WorldCode に ${decl} を追加しました。`,
      };
    }

    case 'add_alias_codex': {
      const name = String(p.entityName || '').trim();
      const alias = String(p.alias || '').trim();
      if (!name || !alias) return { summary: '別名情報が不足しています。' };
      const nextText = `${ctx.editorText.trimEnd()}\n@alias ${name} : ${alias}\n`;
      return {
        nextEditorText: nextText,
        summary: `「${name}」の別名として「${alias}」を登録しました。`,
      };
    }

    case 'grant_cross_layer': {
      const name = String(p.entityName || '').trim();
      if (!name) return { summary: '対象キャラクター名が見つかりません。' };
      const directive = `@attr ${name}.can_cross_layer = true`;
      const nextText = upsertDirective(
        ctx.editorText,
        directive,
        new RegExp(`^@attr\\s+${escapeRegExp(name)}\\.can_cross_layer\\s*=`)
      );
      return {
        nextEditorText: nextText,
        summary: `「${name}」に界渡り（レイヤー越境）許可を設定しました。`,
      };
    }

    case 'update_entity_attr': {
      const name = String(p.entityName || '').trim();
      const key = String(p.key || '').trim();
      const value = String(p.value || '').trim();
      if (!name || !key) return { summary: '属性パラメータが不足しています。' };
      const directive = `@attr ${name}.${key} = ${value}`;
      const nextText = upsertDirective(
        ctx.editorText,
        directive,
        new RegExp(`^@attr\\s+${escapeRegExp(name)}\\.${escapeRegExp(key)}\\s*=`)
      );
      return {
        nextEditorText: nextText,
        summary: `${name}.${key} を "${value}" に更新しました。`,
      };
    }

    case 'update_entity_layer': {
      const name = String(p.entityName || '').trim();
      const newLayer = String(p.newLayer || 'Su-ken').trim();
      if (!name) return { summary: '対象名が見つかりません。' };
      const regex = new RegExp(`\\[\\s*${escapeRegExp(name)}\\s*:\\s*([A-Za-z0-9_-]+)(?:\\s*:\\s*[^\\]]+)?\\s*\\]`, 'g');
      let nextText = ctx.editorText;
      if (regex.test(nextText)) {
        nextText = nextText.replace(regex, `[${name}:$1:${newLayer}]`);
      } else {
        nextText = `[${name}:Character:${newLayer}]\n${nextText}`;
      }
      return {
        nextEditorText: nextText,
        summary: `「${name}」の所属レイヤーを【${newLayer}】へ更新しました。`,
      };
    }

    case 'add_death_event': {
      const entityId = String(p.entityId || '').trim();
      const entityName = String(p.entityName || entityId).trim();
      const ts = Number(p.timestamp ?? 0);
      const ev = newEvent(
        ts,
        `${entityName}の死亡/退場`,
        [entityId],
        [{ kind: 'entity_existence', target_id: entityId, payload: { existence: 'dead' } }],
        true
      );
      return {
        nextEvents: [...ctx.events, ev],
        summary: `t=${ts} に「${entityName}」の死亡Eventを追加しました。`,
      };
    }

    case 'add_location_event': {
      const entityId = String(p.entityId || '').trim();
      const entityName = String(p.entityName || entityId).trim();
      const location = String(p.location || '').trim();
      const ts = Number(p.timestamp ?? 0);
      const ev = newEvent(
        ts,
        `${entityName}の移動 (${location})`,
        [entityId],
        [{ kind: 'location_move', target_id: entityId, payload: { location } }],
        false
      );
      return {
        nextEvents: [...ctx.events, ev],
        summary: `t=${ts} に「${entityName} → ${location}」の移動Eventを追加しました。`,
      };
    }

    case 'add_knowledge_event': {
      const entityId = String(p.entityId || '').trim();
      const entityName = String(p.entityName || entityId).trim();
      const secretId = String(p.secretId || '').trim();
      const secretTitle = String(p.secretTitle || secretId).trim();
      const ts = Number(p.timestamp ?? 0);
      const ev = newEvent(
        ts,
        `${entityName}が「${secretTitle}」を知る`,
        [entityId],
        [{ kind: 'knowledge_gain', target_id: entityId, payload: { secret_id: secretId, secret_title: secretTitle } }],
        false
      );
      return {
        nextEvents: [...ctx.events, ev],
        summary: `t=${ts} に「${entityName}」の知識習得Eventを追加しました。`,
      };
    }

    case 'add_relation_end_event': {
      const refKey = String(p.refKey || '').trim();
      const relationId = String(p.relationId || refKey).trim();
      const ts = Number(p.timestamp ?? 0);
      const ev = newEvent(
        ts,
        `関係終了 (${refKey})`,
        [],
        [{ kind: 'relation_end', target_id: relationId, payload: { valid_to: String(ts) } }],
        false
      );
      return {
        nextEvents: [...ctx.events, ev],
        summary: `t=${ts} に「${refKey}」の relation_end Eventを追加しました。`,
      };
    }

    case 'shift_event_timestamp': {
      const eventId = String(p.eventId || '');
      const newTs = Number(p.newTimestamp ?? 0);
      const nextEvents = ctx.events.map(ev =>
        ev.id === eventId ? { ...ev, timestamp: newTs } : ev
      );
      return {
        nextEvents,
        summary: `Eventのタイムスタンプを t=${newTs} に移動しました。`,
      };
    }

    case 'shift_scene_timestamp': {
      if (!ctx.story) return { summary: '物語データが開かれていません。' };
      const sceneId = String(p.sceneId || '');
      const ts = Number(p.timestamp ?? 0);
      const nextStory = {
        ...ctx.story,
        chapters: ctx.story.chapters.map(ch => ({
          ...ch,
          scenes: ch.scenes.map(sc =>
            sc.id === sceneId ? { ...sc, timestamp: ts } : sc
          ),
        })),
      } as AnyAxralStory;
      return {
        nextStory,
        summary: `シーンのタイムスタンプを t=${ts} へ更新しました。`,
      };
    }

    case 'sync_scene_layer': {
      if (!ctx.story) return { summary: '物語データが開かれていません。' };
      const sceneId = String(p.sceneId || '');
      const layer = String(p.layer || 'Su-ken');
      const nextStory = {
        ...ctx.story,
        chapters: ctx.story.chapters.map(ch => ({
          ...ch,
          scenes: ch.scenes.map(sc =>
            sc.id === sceneId ? { ...sc, layer } : sc
          ),
        })),
      } as AnyAxralStory;
      return {
        nextStory,
        summary: `シーンの所属レイヤーを【${layer}】に更新しました。`,
      };
    }

    case 'sync_scene_location': {
      if (!ctx.story) return { summary: '物語データが開かれていません。' };
      const sceneId = String(p.sceneId || '');
      const location = String(p.location || '');
      const nextStory = {
        ...ctx.story,
        chapters: ctx.story.chapters.map(ch => ({
          ...ch,
          scenes: ch.scenes.map(sc =>
            sc.id === sceneId ? { ...sc, location } : sc
          ),
        })),
      } as AnyAxralStory;
      return {
        nextStory,
        summary: `シーンの舞台場所を「${location}」に同期しました。`,
      };
    }

    default:
      return { summary: '未対応の自動修正アクションです。' };
  }
}
