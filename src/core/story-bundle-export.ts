/**
 * Static Web Player (.html) and Offline Bundle (.zip) packager for Interactive Axral Story v2.
 * Embeds a deterministic AST runtime matching src/core/story-runtime.ts with zero external dependencies.
 */
import { STORY_V2_SCHEMA_VERSION, type AxralStoryV2 } from './story-v2';

// CRC32 lookup table for uncompressed ZIP archive generation
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  path: string;
  data: Uint8Array;
}

/**
 * Pure TypeScript ZIP (store method) builder for client-side offline bundles.
 */
export function buildZipArchive(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanPath = entry.path.replace(/^\/+/, '');
    const nameBytes = encoder.encode(cleanPath);
    const data = entry.data;
    const crc = crc32(data);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression: store (0)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);
  return output;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeScriptJson(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

/**
 * Generates a self-contained static HTML5 interactive player using the exact same
 * deterministic Condition AST and Effect semantics as the Preview Player.
 */
export function generateStandalonePlayerHtml(
  story: AxralStoryV2,
  assetUrlMap: Record<string, string>
): string {
  const safeTitle = escapeHtml(story.title || 'Axral Interactive Story');
  const storyJson = escapeScriptJson(story);
  const assetMapJson = escapeScriptJson(assetUrlMap);

  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0c0e13;
      --panel: #161922;
      --border: #2a2f3d;
      --text: #eef1f7;
      --muted: #98a2b3;
      --accent: #4f46e5;
      --accent-hover: #6366f1;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100dvh;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Yu Gothic UI", "Segoe UI", sans-serif;
      display: flex;
      flex-direction: column;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px;
      background: var(--panel);
      border-bottom: 1px solid var(--border);
    }
    header h1 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    button {
      cursor: pointer;
      border: 1px solid var(--border);
      background: #202431;
      color: var(--text);
      border-radius: 6px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
    }
    button:hover:not(:disabled) { background: #2a3040; }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    button.primary:hover:not(:disabled) { background: var(--accent-hover); }
    main {
      flex: 1;
      display: flex;
      justify-content: center;
      padding: 16px;
    }
    .stage-wrap {
      width: 100%;
      max-width: 980px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .stage {
      position: relative;
      width: 100%;
      min-height: 460px;
      height: 62vh;
      max-height: 680px;
      background: radial-gradient(circle at 50% 35%, #1c2233 0%, #0d1017 100%);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
    }
    .bg-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      z-index: 1;
    }
    .portraits {
      position: absolute;
      inset: 0;
      z-index: 2;
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      align-items: end;
      pointer-events: none;
      padding: 16px 24px 120px;
      gap: 12px;
    }
    .portrait-slot {
      display: flex;
      justify-content: center;
      align-items: flex-end;
      height: 100%;
    }
    .portrait-slot img {
      max-height: 100%;
      max-width: 100%;
      object-fit: contain;
      filter: drop-shadow(0 8px 24px rgba(0,0,0,0.65));
    }
    .scrim {
      position: relative;
      z-index: 3;
      background: linear-gradient(to top, rgba(6,8,12,0.95) 0%, rgba(8,11,17,0.86) 75%, rgba(8,11,17,0.35) 100%);
      padding: 20px 24px 20px;
      border-top: 1px solid rgba(255,255,255,0.08);
    }
    .scene-meta {
      font-size: 11px;
      color: var(--muted);
      margin-bottom: 6px;
    }
    .speaker {
      font-size: 14px;
      font-weight: 700;
      color: #a5b4fc;
      margin-bottom: 6px;
    }
    .dialogue-text {
      font-size: 16px;
      line-height: 1.75;
      white-space: pre-wrap;
      min-height: 54px;
    }
    .choices {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 14px;
    }
    .choice-btn {
      text-align: left;
      padding: 11px 14px;
      background: rgba(30, 35, 50, 0.92);
      border: 1px solid #3c435a;
      border-radius: 8px;
      color: #f4f6fb;
      font-size: 14px;
    }
    .choice-btn:hover:not(:disabled) {
      background: #2f3856;
      border-color: #6366f1;
    }
    .choice-reason {
      display: block;
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 12px;
    }
    .debug-box {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      display: none;
    }
    .debug-box.open { display: block; }
  </style>
</head>
<body>
  <header>
    <h1>${safeTitle}</h1>
    <div class="toolbar">
      <button id="btn-back" disabled>前の選択へ戻る</button>
      <button id="btn-restart">最初から</button>
      <button id="btn-mute">音声: ON</button>
      <button id="btn-debug">デバッグ</button>
    </div>
  </header>
  <main>
    <div class="stage-wrap">
      <div class="stage" id="stage">
        <img id="bg-img" class="bg-img" alt="" style="display:none;" />
        <div class="portraits">
          <div class="portrait-slot" id="slot-left"></div>
          <div class="portrait-slot" id="slot-center"></div>
          <div class="portrait-slot" id="slot-right"></div>
        </div>
        <div class="scrim">
          <div class="scene-meta" id="scene-meta"></div>
          <div class="speaker" id="speaker"></div>
          <div class="dialogue-text" id="dialogue-text"></div>
          <div class="choices" id="choices"></div>
          <div class="actions">
            <button id="btn-next" class="primary">次へ</button>
          </div>
        </div>
      </div>
      <div class="debug-box" id="debug-box"></div>
    </div>
  </main>
  <script>
    (function() {
      const STORY = ${storyJson};
      const ASSET_URLS = ${assetMapJson};
      let muted = false;
      let bgmAudio = null;
      let currentBgmAsset = null;
      let showDebug = false;

      function clone(v) { return JSON.parse(JSON.stringify(v)); }
      function getPlayerBlocks(blocks) {
        return (blocks || []).filter(b => !(b.type === 'note' && b.player_visible !== true));
      }
      function findScene(id) {
        for (const c of STORY.chapters || []) {
          const s = (c.scenes || []).find(x => x.id === id);
          if (s) return s;
        }
        return null;
      }
      function findEnding(id) {
        return (STORY.endings || []).find(x => x.id === id) || null;
      }
      function evalCond(cond, flags) {
        if (!cond) return { ok: true, reason: '無条件' };
        if (cond.op === 'not') {
          const inner = evalCond(cond.condition, flags);
          return { ok: !inner.ok, reason: 'NOT(' + inner.reason + ')' };
        }
        if (cond.op === 'all' || cond.op === 'any') {
          const subs = (cond.conditions || []).map(c => evalCond(c, flags));
          const ok = cond.op === 'all' ? subs.every(x => x.ok) : subs.some(x => x.ok);
          return { ok, reason: cond.op.toUpperCase() };
        }
        const actual = flags[cond.flag_id];
        const expected = cond.value;
        switch (cond.op) {
          case 'eq': return { ok: actual === expected, reason: cond.flag_id + ' == ' + expected };
          case 'neq': return { ok: actual !== expected, reason: cond.flag_id + ' != ' + expected };
          case 'gt': return { ok: actual > expected, reason: cond.flag_id + ' > ' + expected };
          case 'gte': return { ok: actual >= expected, reason: cond.flag_id + ' >= ' + expected };
          case 'lt': return { ok: actual < expected, reason: cond.flag_id + ' < ' + expected };
          case 'lte': return { ok: actual <= expected, reason: cond.flag_id + ' <= ' + expected };
          case 'contains': return { ok: (Array.isArray(actual) || typeof actual === 'string') && actual.includes(expected), reason: cond.flag_id + ' contains ' + expected };
          default: return { ok: false, reason: 'unknown op' };
        }
      }
      function applyEffects(effects, flags) {
        const next = clone(flags);
        const defs = new Map((STORY.flags || []).map(f => [f.id, f]));
        for (const ef of effects || []) {
          const def = defs.get(ef.flag_id);
          if (!def) continue;
          if (ef.op === 'set') next[ef.flag_id] = clone(ef.value);
          else if (ef.op === 'increment') next[ef.flag_id] = Number(next[ef.flag_id] || 0) + Number(ef.amount || 0);
          else if (ef.op === 'append') {
            const arr = Array.isArray(next[ef.flag_id]) ? next[ef.flag_id] : [];
            if (!arr.includes(ef.value)) arr.push(ef.value);
            next[ef.flag_id] = arr;
          } else if (ef.op === 'clear') {
            next[ef.flag_id] = clone(def.initial_value);
          }
        }
        return next;
      }
      function emptyStage() {
        return { bg: null, portraits: { left: null, center: null, right: null }, bgm: null, loop: true };
      }
      function applyBlockStage(stage, block) {
        const s = clone(stage);
        if (!block) return s;
        if (block.type === 'dialogue' && block.portrait_asset_id) {
          s.portraits.center = { asset_id: block.portrait_asset_id, label: block.expression || '' };
        }
        if (block.cue && block.cue.visual) {
          const v = block.cue.visual;
          if (v.action === 'show_bg' && v.asset_id) s.bg = v.asset_id;
          else if (v.action === 'clear_bg') s.bg = null;
          else if (v.action === 'show_portrait' && v.asset_id) s.portraits[v.position || 'center'] = { asset_id: v.asset_id, label: v.expression || '' };
          else if (v.action === 'hide_portrait') s.portraits[v.position || 'center'] = null;
        }
        if (block.cue && block.cue.audio) {
          const a = block.cue.audio;
          if (a.action === 'play_bgm' && a.asset_id) { s.bgm = a.asset_id; s.loop = a.loop !== false; }
          else if (a.action === 'stop_bgm') s.bgm = null;
          else if ((a.action === 'play_se' || a.action === 'play_voice') && a.asset_id && !muted) {
            const url = ASSET_URLS[a.asset_id];
            if (url) { const aud = new Audio(url); aud.play().catch(() => {}); }
          }
        }
        if (block.type === 'dialogue' && block.voice_asset_id && !muted) {
          const url = ASSET_URLS[block.voice_asset_id];
          if (url) { const aud = new Audio(url); aud.play().catch(() => {}); }
        }
        return s;
      }

      let state = null;
      function initRuntime() {
        const flags = {};
        for (const f of STORY.flags || []) flags[f.id] = clone(f.initial_value);
        const sc = findScene(STORY.entry_scene_id);
        if (!sc) {
          state = { status: 'error', nodeType: null, nodeId: null, idx: 0, flags, stage: emptyStage(), checkpoints: [], err: 'Entry Scene が見つかりません' };
        } else {
          const blks = getPlayerBlocks(sc.blocks);
          state = {
            status: blks.length === 0 ? 'awaiting_choice' : 'playing',
            nodeType: 'scene',
            nodeId: sc.id,
            idx: 0,
            flags,
            stage: applyBlockStage(emptyStage(), blks[0]),
            checkpoints: [],
            err: null
          };
        }
        render();
      }

      function syncBgm(bgmId, loop) {
        if (muted || !bgmId) {
          if (bgmAudio) { bgmAudio.pause(); bgmAudio = null; currentBgmAsset = null; }
          return;
        }
        if (currentBgmAsset === bgmId && bgmAudio) return;
        if (bgmAudio) { bgmAudio.pause(); bgmAudio = null; }
        const url = ASSET_URLS[bgmId];
        if (!url) return;
        currentBgmAsset = bgmId;
        bgmAudio = new Audio(url);
        bgmAudio.loop = loop !== false;
        bgmAudio.play().catch(() => {});
      }

      function renderRuby(text) {
        return escapeHtmlSimple(text).replace(/[|｜]([^《]+)《([^》]+)》/g, '<ruby>$1<rt>$2</rt></ruby>');
      }
      function escapeHtmlSimple(t) {
        return String(t || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      }

      function render() {
        const bgImg = document.getElementById('bg-img');
        const bgUrl = state.stage.bg ? ASSET_URLS[state.stage.bg] : null;
        if (bgUrl) { bgImg.src = bgUrl; bgImg.style.display = 'block'; }
        else { bgImg.style.display = 'none'; }

        ['left', 'center', 'right'].forEach(pos => {
          const slot = document.getElementById('slot-' + pos);
          slot.innerHTML = '';
          const p = state.stage.portraits[pos];
          if (p && ASSET_URLS[p.asset_id]) {
            const img = document.createElement('img');
            img.src = ASSET_URLS[p.asset_id];
            img.alt = p.label || pos;
            slot.appendChild(img);
          }
        });

        syncBgm(state.stage.bgm, state.stage.loop);
        document.getElementById('btn-back').disabled = state.checkpoints.length === 0;

        const metaEl = document.getElementById('scene-meta');
        const spkEl = document.getElementById('speaker');
        const txtEl = document.getElementById('dialogue-text');
        const choicesEl = document.getElementById('choices');
        const nextBtn = document.getElementById('btn-next');
        choicesEl.innerHTML = '';

        if (state.status === 'error' || state.status === 'blocked') {
          metaEl.textContent = '停止';
          spkEl.textContent = '';
          txtEl.textContent = state.err || '進行できません。';
          nextBtn.style.display = 'none';
        } else if (state.nodeType === 'ending') {
          const end = findEnding(state.nodeId);
          const blks = getPlayerBlocks(end ? end.blocks : []);
          const blk = blks[state.idx];
          metaEl.textContent = 'ENDING · ' + (end ? end.title : '');
          spkEl.textContent = blk && (blk.speaker_name || blk.character_id) ? (blk.speaker_name || blk.character_id) : '';
          txtEl.innerHTML = blk ? renderRuby(blk.text) : escapeHtmlSimple((end && end.summary) || '物語はここで幕を閉じます。');
          if (state.idx + 1 < blks.length) {
            nextBtn.style.display = 'inline-block';
            nextBtn.textContent = '次へ';
          } else {
            nextBtn.style.display = 'none';
          }
        } else {
          const sc = findScene(state.nodeId);
          const blks = getPlayerBlocks(sc ? sc.blocks : []);
          const blk = blks[state.idx];
          metaEl.textContent = (sc ? sc.title : '') + (blks.length ? ' (' + (state.idx + 1) + '/' + blks.length + ')' : '');
          spkEl.textContent = blk && (blk.speaker_name || blk.character_id) ? (blk.speaker_name || blk.character_id) : '';
          txtEl.innerHTML = blk ? renderRuby(blk.text) : '';

          if (state.status === 'awaiting_choice') {
            nextBtn.style.display = 'none';
            const scChoices = (STORY.choices || []).filter(c => c.scene_id === state.nodeId).sort((a,b) => a.order - b.order);
            scChoices.forEach(c => {
              const ev = evalCond(c.condition, state.flags);
              if (!ev.ok && (c.disabled_behavior || 'hide') === 'hide') return;
              const btn = document.createElement('button');
              btn.className = 'choice-btn';
              btn.disabled = !ev.ok;
              btn.innerHTML = escapeHtmlSimple(c.label) + (!ev.ok ? '<span class="choice-reason">' + escapeHtmlSimple(c.disabled_reason || ev.reason) + '</span>' : '');
              btn.onclick = () => pickChoice(c);
              choicesEl.appendChild(btn);
            });
          } else {
            nextBtn.style.display = 'inline-block';
            nextBtn.textContent = state.idx + 1 < blks.length ? '次へ' : '選択肢へ';
          }
        }

        const dbg = document.getElementById('debug-box');
        dbg.classList.toggle('open', showDebug);
        if (showDebug) {
          dbg.textContent = JSON.stringify({ status: state.status, node: state.nodeId, flags: state.flags }, null, 2);
        }
      }

      function pickChoice(choice) {
        state.checkpoints.push(clone({ nodeId: state.nodeId, idx: state.idx, flags: state.flags, stage: state.stage }));
        const nextFlags = applyEffects(choice.effects, state.flags);
        if (choice.target_type === 'ending') {
          const end = findEnding(choice.target_id);
          const blks = getPlayerBlocks(end ? end.blocks : []);
          state = {
            status: blks.length <= 1 ? 'ended' : 'playing',
            nodeType: 'ending',
            nodeId: choice.target_id,
            idx: 0,
            flags: nextFlags,
            stage: applyBlockStage(state.stage, blks[0]),
            checkpoints: state.checkpoints,
            err: end ? null : 'エンディングが見つかりません'
          };
        } else {
          const sc = findScene(choice.target_id);
          const blks = getPlayerBlocks(sc ? sc.blocks : []);
          state = {
            status: blks.length === 0 ? 'awaiting_choice' : 'playing',
            nodeType: 'scene',
            nodeId: choice.target_id,
            idx: 0,
            flags: nextFlags,
            stage: applyBlockStage(state.stage, blks[0]),
            checkpoints: state.checkpoints,
            err: sc ? null : '遷移先シーンが見つかりません'
          };
        }
        render();
      }

      document.getElementById('btn-next').onclick = () => {
        if (state.nodeType === 'ending') {
          const end = findEnding(state.nodeId);
          const blks = getPlayerBlocks(end ? end.blocks : []);
          if (state.idx + 1 < blks.length) {
            state.idx++;
            state.stage = applyBlockStage(state.stage, blks[state.idx]);
          } else {
            state.status = 'ended';
          }
          render();
          return;
        }
        const sc = findScene(state.nodeId);
        const blks = getPlayerBlocks(sc ? sc.blocks : []);
        if (state.idx + 1 < blks.length) {
          state.idx++;
          state.stage = applyBlockStage(state.stage, blks[state.idx]);
        } else {
          state.status = 'awaiting_choice';
        }
        render();
      };
      document.getElementById('btn-restart').onclick = initRuntime;
      document.getElementById('btn-back').onclick = () => {
        if (state.checkpoints.length === 0) return;
        const cp = state.checkpoints.pop();
        state.status = 'awaiting_choice';
        state.nodeType = 'scene';
        state.nodeId = cp.nodeId;
        state.idx = cp.idx;
        state.flags = cp.flags;
        state.stage = cp.stage;
        render();
      };
      document.getElementById('btn-mute').onclick = (e) => {
        muted = !muted;
        e.target.textContent = muted ? '音声: OFF' : '音声: ON';
        syncBgm(state.stage.bgm, state.stage.loop);
      };
      document.getElementById('btn-debug').onclick = () => {
        showDebug = !showDebug;
        render();
      };

      initRuntime();
    })();
  </script>
</body>
</html>`;
}

export async function buildOfflineZipBundle(
  story: AxralStoryV2,
  assetBlobs: Record<string, Blob>
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const assetRelativeMap: Record<string, string> = {};
  const entries: ZipEntryInput[] = [];

  for (const asset of story.assets) {
    const blob = assetBlobs[asset.id];
    if (blob) {
      assetRelativeMap[asset.id] = asset.relative_path;
      const buf = new Uint8Array(await blob.arrayBuffer());
      entries.push({ path: asset.relative_path, data: buf });
    }
  }

  const indexHtml = generateStandalonePlayerHtml(story, assetRelativeMap);
  const storyJson = JSON.stringify(story, null, 2) + '\n';
  const manifest = JSON.stringify(
    {
      format: 'axral-offline-bundle',
      story_schema_version: STORY_V2_SCHEMA_VERSION,
      runtime_version: '1.0.0',
      work_id: story.work_id,
      title: story.title,
      entry_scene_id: story.entry_scene_id,
      assets: story.assets,
    },
    null,
    2
  );

  entries.unshift(
    { path: 'index.html', data: encoder.encode(indexHtml) },
    { path: 'story.v2.json', data: encoder.encode(storyJson) },
    { path: 'manifest.json', data: encoder.encode(manifest) }
  );

  return buildZipArchive(entries);
}
