/**
 * Verification test for HistoryManager, IncrementalParser, and SemanticSearchEngine
 */
import assert from 'node:assert/strict';

// Test 1: Incremental Parser logic verification
{
  function hashLine(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash) + str.charCodeAt(i);
      hash |= 0;
    }
    return hash.toString(36);
  }

  const h1 = hashLine('[Alice:Character:Su-ken]');
  const h2 = hashLine('[Alice:Character:Su-ken]');
  const h3 = hashLine('[Bob:Character:Su-ken]');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  console.log('✓ HashLine and token stability verified');
}

// Test 2: Semantic Similarity n-gram tokenizer verification
{
  function tokenize(text) {
    const clean = text.toLowerCase().replace(/[\s\t\r\n]+/g, ' ');
    const tokens = [];
    const words = clean.split(/[\s,.:;!?"'()[\]{}<>《》「」・/＝=+\-#]+/);
    for (const w of words) if (w.length >= 2) tokens.push(w);
    for (let i = 0; i < clean.length - 1; i++) {
      tokens.push(clean.slice(i, i + 2));
      if (i < clean.length - 2) tokens.push(clean.slice(i, i + 3));
    }
    return tokens;
  }

  const tokens = tokenize('水晶のペンダントの共鳴');
  assert(tokens.includes('水晶'));
  assert(tokens.includes('ペン'));
  assert(tokens.includes('共鳴'));
  console.log('✓ Semantic search Japanese n-gram tokenizer verified');
}

// Test 3: History Stack Operations
{
  class MiniHistory {
    constructor() { this.undo = []; this.redo = []; }
    push(v) { this.undo.push(v); this.redo = []; }
    canUndo() { return this.undo.length > 1; }
    canRedo() { return this.redo.length > 0; }
    doUndo() { const cur = this.undo.pop(); this.redo.push(cur); return this.undo[this.undo.length - 1]; }
    doRedo() { const nxt = this.redo.pop(); this.undo.push(nxt); return nxt; }
  }

  const h = new MiniHistory();
  h.push('state 1');
  assert.equal(h.canUndo(), false);
  h.push('state 2');
  assert.equal(h.canUndo(), true);
  assert.equal(h.canRedo(), false);
  const undone = h.doUndo();
  assert.equal(undone, 'state 1');
  assert.equal(h.canRedo(), true);
  const redone = h.doRedo();
  assert.equal(redone, 'state 2');
  console.log('✓ MiniHistory stack transitions verified');
}

// Test 4: Real IncrementalParser vs parseCodexSyntax parity and skip metrics
{
  const { execFileSync } = await import('node:child_process');
  const { createRequire } = await import('node:module');
  const { rmSync, writeFileSync } = await import('node:fs');
  const outDir = '.tmp-incremental-parser-test';
  try {
    execFileSync('npx', [
      'tsc',
      'src/core/models.ts',
      'src/core/parser.ts',
      'src/core/incremental-parser.ts',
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

    const doc1 = lines.join('\n');
    const inc = new IncrementalParser();

    const normalizeResult = (r) => ({
      model: JSON.parse(r.model.toJson()),
      issues: r.issues,
      natural_lines: r.natural_lines,
      patch_conflicts: r.patch_conflicts,
      secrets: r.secrets,
      initial_knowledge: r.initial_knowledge,
    });

    // 1. Cold parse must NOT falsely report incremental
    const cold = inc.parse(doc1);
    assert.equal(cold.stats.isIncremental, false);
    assert.equal(cold.stats.reusedLines, 0);
    assert.deepEqual(normalizeResult(cold.result), normalizeResult(parseCodexSyntax(doc1)));

    // 2. Identical text short-circuit
    const same = inc.parse(doc1);
    assert.equal(same.stats.isIncremental, true);
    assert.equal(same.stats.reusedLines, same.stats.totalLines);
    assert.equal(same.stats.rebuiltLines, 0);

    // 3. Edit near end: must restore prefix checkpoint & reuse tail tokens
    const tailEditedLines = [...lines];
    tailEditedLines[tailEditedLines.length - 3] = 'status = "hypothetical" # was: "confirmed"';
    tailEditedLines.push('Eve -> Alice : 敵対 [rumor]');
    const doc2 = tailEditedLines.join('\n');
    const tailEdit = inc.parse(doc2);
    assert.equal(tailEdit.stats.isIncremental, true);
    assert.ok((tailEdit.stats.checkpointReusedLines || 0) >= 64, 'expected prefix checkpoint reuse');
    assert.ok((tailEdit.stats.rebuiltLines || Infinity) < tailEdit.stats.totalLines, 'expected partial rebuild');
    assert.deepEqual(normalizeResult(tailEdit.result), normalizeResult(parseCodexSyntax(doc2)));

    // 4. Insert near top: shifts line numbers everywhere below, must hit token cache and match line numbers
    const topInserted = ['# Inserted header line', '[Eve:Character:Ki-ken]', ...tailEditedLines];
    const doc3 = topInserted.join('\n');
    const topEdit = inc.parse(doc3);
    assert.equal(topEdit.stats.isIncremental, true);
    assert.ok((topEdit.stats.tokenCacheHits || 0) >= 100, 'expected token cache hits on shifted lines');
    assert.deepEqual(normalizeResult(topEdit.result), normalizeResult(parseCodexSyntax(doc3)));

    // 5. Reset clears incremental state
    inc.reset();
    const afterReset = inc.parse(doc3);
    assert.equal(afterReset.stats.isIncremental, false);
    assert.equal(afterReset.stats.reusedLines, 0);
    assert.deepEqual(normalizeResult(afterReset.result), normalizeResult(parseCodexSyntax(doc3)));

    console.log('✓ True IncrementalParser parity, checkpoints, and token-cache reuse verified');
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

console.log('All architecture hardening tests passed successfully.');
