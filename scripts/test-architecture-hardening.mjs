/**
 * Regression tests for the production IncrementalParser, HistoryManager,
 * and SemanticSearchEngine implementations.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { rmSync, writeFileSync } from 'node:fs';

const outDir = '.tmp-architecture-hardening-test';

try {
  execFileSync('npx', [
    'tsc',
    'src/core/models.ts',
    'src/core/events.ts',
    'src/core/parser.ts',
    'src/core/incremental-parser.ts',
    'src/core/history.ts',
    'src/core/semantic-search.ts',
    '--target', 'ES2020',
    '--module', 'commonjs',
    '--lib', 'ES2020,DOM',
    '--skipLibCheck',
    '--outDir', outDir,
  ], { stdio: 'inherit' });

  writeFileSync(outDir + '/package.json', JSON.stringify({ type: 'commonjs' }));
  const require = createRequire(import.meta.url);
  const { parseCodexSyntax } = require('../' + outDir + '/parser.js');
  const { IncrementalParser } = require('../' + outDir + '/incremental-parser.js');
  const { HistoryManager } = require('../' + outDir + '/history.js');
  const { SemanticSearchEngine } = require('../' + outDir + '/semantic-search.js');

  // Exercise the real HistoryManager undo/redo stack and redo invalidation.
  {
    const history = new HistoryManager(10, 0);
    const base = {
      text: '[Alice:Character]',
      events: [],
      graphPositions: {},
      timelineMode: false,
      currentTimestamp: 0,
    };
    history.init(base);
    assert.equal(history.canUndo(), false);
    history.pushState({ ...base, text: '[Alice:Character]\n[Bob:Character]' }, 'Add Bob', true);
    assert.equal(history.canUndo(), true);
    assert.equal(history.getUndoCount(), 1);

    const undone = history.undo();
    assert.equal(undone?.text, base.text);
    assert.equal(history.canRedo(), true);
    const redone = history.redo();
    assert.equal(redone?.text, '[Alice:Character]\n[Bob:Character]');

    history.undo();
    history.pushState({ ...base, text: '[Alice:Character]\n[Eve:Character]' }, 'Add Eve', true);
    assert.equal(history.canRedo(), false, 'a new edit must invalidate the redo stack');
  }

  // Exercise the real SemanticSearchEngine with Japanese text and category filtering.
  {
    const search = new SemanticSearchEngine();
    search.indexDocuments([
      {
        id: 'pendant',
        category: 'entity',
        title: '水晶のペンダント',
        content: '水晶のペンダントは月明かりに反応して共鳴する。',
      },
      {
        id: 'forest',
        category: 'scene',
        title: '深い森',
        content: '静かな森で風の音を聞く。',
      },
    ]);

    const hits = search.search('水晶 ペンダント 共鳴');
    assert.ok(hits.length > 0, 'Japanese query should find the matching document');
    assert.equal(hits[0].doc.id, 'pendant');
    assert.ok(hits[0].score > 0);
    assert.ok(search.search('水晶 ペンダント 共鳴', { category: 'scene' }).length === 0);
    assert.deepEqual(search.search('   '), []);
  }

  // Compare the production IncrementalParser against the full deterministic parser.
  {
    const lines = [
      '# Large World Setting',
      '[Alice:Character:Su-ken]',
      '[Bob:Character:Kan-ken]',
      '[Order:Organization:An-ken]',
      '@alias Alice : アリス, 蒼の魔女',
      '@secret 禁呪の鍵 : 禁呪, 鍵',
      '@know Alice : 禁呪の鍵',
    ];
    for (let i = 0; i < 60; i++) {
      lines.push(`[Npc${i}:Character:Su-ken]`);
      lines.push(`Npc${i} -> Order : 所属 [t:0..10]`);
    }
    lines.push('Alice -> Bob : 信頼 [secret:秘密の契約]');
    lines.push('BobはかつてAliceを尊敬していた。');
    lines.push('PATCH Alice->Bob#0:');
    lines.push('status = "rumor" # was: "confirmed"');
    lines.push('');

    const inc = new IncrementalParser();
    const normalizeResult = (result) => ({
      model: JSON.parse(result.model.toJson()),
      issues: result.issues,
      natural_lines: result.natural_lines,
      patch_conflicts: result.patch_conflicts,
      secrets: result.secrets,
      initial_knowledge: result.initial_knowledge,
    });

    const doc1 = lines.join('\n');
    const cold = inc.parse(doc1);
    assert.equal(cold.stats.isIncremental, false);
    assert.equal(cold.stats.reusedLines, 0);
    assert.deepEqual(normalizeResult(cold.result), normalizeResult(parseCodexSyntax(doc1)));
    assert.equal(cold.result.model.findByRefKey("Alice->Bob#0")?.status, "rumor", "baseline PATCH should be applied");

    const same = inc.parse(doc1);
    assert.equal(same.stats.isIncremental, true);
    assert.equal(same.stats.reusedLines, same.stats.totalLines);
    assert.equal(same.stats.rebuiltLines, 0);

    // Edit the PATCH field near EOF. A valid prefix checkpoint must be reused.
    const tailEditedLines = [...lines];
    tailEditedLines[tailEditedLines.length - 2] = 'status = "hypothetical" # was: "confirmed"';
    tailEditedLines.push('Eve -> Alice : 敵対 [rumor]');
    const doc2 = tailEditedLines.join('\n');
    const tailEdit = inc.parse(doc2);
    assert.equal(tailEdit.stats.isIncremental, true);
    assert.ok((tailEdit.stats.checkpointReusedLines || 0) >= 64, 'expected prefix checkpoint reuse');
    assert.ok((tailEdit.stats.rebuiltLines || Infinity) < tailEdit.stats.totalLines, 'expected partial rebuild');
    assert.deepEqual(normalizeResult(tailEdit.result), normalizeResult(parseCodexSyntax(doc2)));
    assert.equal(tailEdit.result.model.findByRefKey("Alice->Bob#0")?.status, "hypothetical", "edited PATCH should be applied after checkpoint restoration");

    // Insert at the top: line numbers shift, while content-keyed tokens are still reusable.
    const topInserted = ['# Inserted header line', '[Eve:Character:Ki-ken]', ...tailEditedLines];
    const doc3 = topInserted.join('\n');
    const topEdit = inc.parse(doc3);
    assert.equal(topEdit.stats.isIncremental, true);
    assert.ok((topEdit.stats.tokenCacheHits || 0) >= 100, 'expected token cache hits on shifted lines');
    assert.deepEqual(normalizeResult(topEdit.result), normalizeResult(parseCodexSyntax(doc3)));

    inc.reset();
    const afterReset = inc.parse(doc3);
    assert.equal(afterReset.stats.isIncremental, false);
    assert.equal(afterReset.stats.reusedLines, 0);
    assert.deepEqual(normalizeResult(afterReset.result), normalizeResult(parseCodexSyntax(doc3)));
  }

  console.log('Production HistoryManager, SemanticSearchEngine, and IncrementalParser tests passed.');
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
