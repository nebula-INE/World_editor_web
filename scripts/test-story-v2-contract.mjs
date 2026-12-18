import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { deflateRawSync } from "node:zlib";

const out = ".tmp-story-v2-contract-test";

try {
  execFileSync(
    "npx",
    [
      "tsc",
      "src/core/story-v2.ts",
      "src/core/story-file.ts",
      "src/core/story-v2-editing.ts",
      "src/core/story-runtime.ts",
      "src/core/scenario-validator.ts",
      "src/core/story-bundle-export.ts",
      "src/core/story-backup.ts",
      "src/core/story-package.ts",
      "--target",
      "ES2020",
      "--module",
      "commonjs",
      "--lib",
      "ES2020,DOM",
      "--skipLibCheck",
      "--outDir",
      out,
    ],
    { stdio: "inherit" }
  );
  writeFileSync(out + "/package.json", JSON.stringify({ type: "commonjs" }));
  const require = createRequire(import.meta.url);

  const {
    parseStoryV2,
    serializeStoryV2,
    parseAnyStory,
    migrateStoryV1ToV2,
    createEmptyStoryV2,
  } = require("../" + out + "/story-v2.js");
  const {
    parseAnyStoryFileText,
    serializeAnyStoryFile,
    storyFilenameForVersion,
    isAnyStoryFilename,
    STORY_V2_FILE_SUFFIX,
  } = require("../" + out + "/story-file.js");
  const {
    addAnyBlock,
    addAnyScene,
    addChoice,
    upsertFlag,
    upsertEnding,
  } = require("../" + out + "/story-v2-editing.js");
  const {
    createRuntimeState,
    advanceStep,
    getAvailableChoices,
    selectChoice,
    stepBackToLastChoice,
  } = require("../" + out + "/story-runtime.js");
  const { validateScenario } = require("../" + out + "/scenario-validator.js");
  const {
    buildZipArchive,
    crc32,
    generateStandalonePlayerHtml,
    buildOfflineZipBundle,
  } = require("../" + out + "/story-bundle-export.js");
  const {
    createV1BackupRecord,
    saveV1BackupRecord,
    listV1Backups,
    markV1BackupDownloaded,
    restoreStoryFromV1Backup,
    deleteV1BackupRecord,
  } = require("../" + out + "/story-backup.js");
  const {
    buildProjectPackageZip,
    parseProjectPackageZip,
    parseZipArchive,
    sanitizeArchivePath,
  } = require("../" + out + "/story-package.js");
  const {
    isStoryPackageFilename,
    storyV1BackupFilename,
    storyPackageFilename,
  } = require("../" + out + "/story-file.js");

  const fixtureV1 = JSON.parse(
    readFileSync(new URL("../tests/fixtures/axral-story-v1.json", import.meta.url), "utf8")
  );
  const fixtureV2 = JSON.parse(
    readFileSync(new URL("../tests/fixtures/axral-story-v2.json", import.meta.url), "utf8")
  );
  const fixtureProject = JSON.parse(
    readFileSync(new URL("../tests/fixtures/axral-project-v1.json", import.meta.url), "utf8")
  );

  // 1. V2 fixture roundtrip + unknown field retention
  const withCustom = { ...structuredClone(fixtureV2), custom_meta: { build: 42 } };
  const roundtripped = JSON.parse(serializeStoryV2(parseStoryV2(withCustom)));
  assert.deepEqual(roundtripped, withCustom);
  assert.equal(roundtripped.custom_meta.build, 42);

  // 1a. Reject malformed schema, duplicate IDs, invalid flag values, and executable condition ops.
  assert.throws(
    () => parseStoryV2({ ...structuredClone(fixtureV2), schema_version: 999 }),
    /schema_version/
  );

  const duplicateIdV2 = structuredClone(fixtureV2);
  duplicateIdV2.choices[0].id = duplicateIdV2.chapters[0].id;
  assert.throws(() => parseStoryV2(duplicateIdV2), /IDが重複/);

  const invalidFlagV2 = structuredClone(fixtureV2);
  invalidFlagV2.flags = [{
    id: "flag_invalid_type",
    name: "不正な初期値",
    type: "boolean",
    initial_value: "true",
    scope: "session",
  }];
  assert.throws(() => parseStoryV2(invalidFlagV2), /initial_value/);

  const invalidConditionV2 = structuredClone(fixtureV2);
  invalidConditionV2.choices[0].condition = {
    op: "execute",
    flag_id: "has_key",
    value: true,
  };
  assert.throws(() => parseStoryV2(invalidConditionV2), /未対応の演算子/);

  // 2. Non-destructive v1 -> v2 migration + file naming
  const v1Before = JSON.stringify(fixtureV1);
  const migrated = migrateStoryV1ToV2(fixtureV1);
  assert.equal(migrated.ok, true);
  assert.equal(JSON.stringify(fixtureV1), v1Before);
  assert.equal(migrated.storyV2.schema_version, 2);
  assert.equal(parseAnyStory(fixtureV1).schema_version, 1);
  assert.equal(parseAnyStory(migrated.storyV2).schema_version, 2);
  assert.ok(storyFilenameForVersion(migrated.storyV2).endsWith(STORY_V2_FILE_SUFFIX));
  assert.equal(isAnyStoryFilename("test.v2.axral-story.json"), true);
  assert.equal(parseAnyStoryFileText(serializeAnyStoryFile(migrated.storyV2)).schema_version, 2);

  // Invalid v1 data must be rejected without mutating the source document.
  const invalidV1 = structuredClone(fixtureV1);
  invalidV1.chapters[0].scenes[0].id = "";
  const invalidV1Before = JSON.stringify(invalidV1);
  const rejectedMigration = migrateStoryV1ToV2(invalidV1);
  assert.equal(rejectedMigration.ok, false);
  assert.equal(JSON.stringify(invalidV1), invalidV1Before);

  // 3. Deterministic runtime: True End path & Normal End path + step-back
  let st = createRuntimeState(fixtureV2);
  assert.equal(st.current_node_id, "scene_intro");
  assert.equal(st.status, "playing");
  st = advanceStep(fixtureV2, st); // blk_intro_02
  st = advanceStep(fixtureV2, st); // awaiting_choice
  assert.equal(st.status, "awaiting_choice");

  // Branch A: Pick key -> Waiting Room -> True End
  let stTrue = selectChoice(fixtureV2, st, "ch_take_key");
  assert.equal(stTrue.current_node_id, "scene_waiting_room");
  assert.equal(stTrue.flag_values.has_key, true);
  assert.equal(stTrue.flag_values.trust_bob, 1);
  stTrue = advanceStep(fixtureV2, stTrue); // awaiting_choice
  const trueChoices = getAvailableChoices(fixtureV2, stTrue);
  assert.equal(trueChoices.find((c) => c.choice.id === "ch_open_vault")?.enabled, true);
  stTrue = selectChoice(fixtureV2, stTrue, "ch_open_vault");
  assert.equal(stTrue.current_node_type, "ending");
  assert.equal(stTrue.current_node_id, "end_truth");
  assert.equal(stTrue.status, "ended");

  // Step-back restores checkpoint before choice
  const backed = stepBackToLastChoice(stTrue);
  assert.equal(backed.current_node_type, "scene");
  assert.equal(backed.current_node_id, "scene_waiting_room");

  // Branch B: Skip key -> Waiting Room -> ch_open_vault disabled, Dawn End works
  let stNormal = selectChoice(fixtureV2, st, "ch_skip_key");
  assert.equal(stNormal.flag_values.has_key, false);
  stNormal = advanceStep(fixtureV2, stNormal);
  const normalChoices = getAvailableChoices(fixtureV2, stNormal);
  const vaultChoice = normalChoices.find((c) => c.choice.id === "ch_open_vault");
  assert.equal(vaultChoice?.visible, true);
  assert.equal(vaultChoice?.enabled, false);
  stNormal = selectChoice(fixtureV2, stNormal, "ch_leave_station");
  assert.equal(stNormal.current_node_id, "end_dawn");
  assert.equal(stNormal.status, "ended");

  // 4. Static Scenario Validator checks
  const baselineIssues = validateScenario(fixtureV2);
  assert.equal(
    baselineIssues.filter((i) => i.severity === "error").length,
    0,
    "Golden v2 fixture should have zero validation errors"
  );

  let broken = createEmptyStoryV2("work_broken", "Broken", "game_scenario");
  broken = addAnyScene(broken, broken.chapters[0].id, "sc_unreachable", "孤立シーン");
  broken = upsertFlag(broken, {
    id: "flag_a",
    name: "フラグA",
    type: "boolean",
    initial_value: false,
    scope: "session",
  });
  broken = upsertEnding(broken, {
    id: "end_ok",
    title: "End",
    blocks: [],
  });
  broken = addChoice(broken, {
    id: "ch_bad",
    scene_id: broken.chapters[0].scenes[0].id,
    label: "壊れた分岐",
    target_type: "scene",
    target_id: "non_existent_scene",
    condition: {
      op: "all",
      conditions: [
        { op: "eq", flag_id: "flag_a", value: true },
        { op: "eq", flag_id: "flag_a", value: false },
      ],
    },
    effects: [{ op: "set", flag_id: "missing_flag", value: 1 }],
  });
  broken.assets.push({
    id: "asset_missing_blob",
    name: "missing.png",
    kind: "background",
    relative_path: "assets/missing.png",
    mime_type: "image/png",
  });
  broken = addAnyBlock(broken, broken.chapters[0].scenes[0].id, {
    id: "blk_cue_blob",
    type: "visual_cue",
    text: "bg missing blob",
    cue: { visual: { action: "show_bg", asset_id: "asset_missing_blob" } },
  });
  broken = addAnyBlock(broken, broken.chapters[0].scenes[0].id, {
    id: "blk_cue_unreg",
    type: "visual_cue",
    text: "bg unregistered",
    cue: { visual: { action: "show_bg", asset_id: "asset_not_registered" } },
  });

  const brokenCodes = new Set(
    validateScenario(broken, { availableAssetBlobIds: new Set() }).map((i) => i.code)
  );
  assert.ok(brokenCodes.has("broken_target"));
  assert.ok(brokenCodes.has("unreachable_node"));
  assert.ok(brokenCodes.has("always_false_condition"));
  assert.ok(brokenCodes.has("undefined_flag"));
  assert.ok(brokenCodes.has("missing_asset_blob"));
  assert.ok(brokenCodes.has("missing_asset_ref"));

  // 5. HTML & ZIP Bundle export verification
  const html = generateStandalonePlayerHtml(fixtureV2, {});
  assert.ok(html.includes("<!doctype html>") || html.includes("<!DOCTYPE html>"));
  assert.ok(html.includes(fixtureV2.title));
  assert.ok(!html.includes("eval("));

  const zip = buildZipArchive([
    { path: "hello.txt", data: new TextEncoder().encode("axral") },
  ]);
  assert.equal(zip[0], 0x50); // 'P'
  assert.equal(zip[1], 0x4b); // 'K'

  const bundleZip = await buildOfflineZipBundle(fixtureV2, {});
  assert.equal(bundleZip[0], 0x50);
  assert.equal(bundleZip[1], 0x4b);

  // 6. v1 -> v2 Migration Backup Vault roundtrip
  const memMap = new Map();
  const mockStorage = {
    getItem: (k) => memMap.get(k) ?? null,
    setItem: (k, v) => memMap.set(k, v),
  };
  const bakRec = createV1BackupRecord(migrated.backupV1Json, {
    downloaded: false,
    id: "bak_test_01",
    createdAt: "2026-12-16T00:00:00.000Z",
  });
  assert.equal(bakRec.filename, storyV1BackupFilename(fixtureV1.title));
  assert.ok(bakRec.filename.endsWith("_v1_backup.axral-story.json"));
  saveV1BackupRecord(bakRec, mockStorage);
  assert.equal(listV1Backups(mockStorage).length, 1);
  assert.equal(listV1Backups(mockStorage)[0].downloaded, false);
  markV1BackupDownloaded("bak_test_01", mockStorage);
  assert.equal(listV1Backups(mockStorage)[0].downloaded, true);
  const restoredV1 = restoreStoryFromV1Backup(listV1Backups(mockStorage)[0]);
  assert.deepEqual(restoredV1, fixtureV1);
  deleteV1BackupRecord("bak_test_01", mockStorage);
  assert.equal(listV1Backups(mockStorage).length, 0);

  // 7. Editable Project Package (.axral-story.zip) roundtrip + WorldCode + Binary Assets + Security
  assert.equal(isStoryPackageFilename("my_story.axral-story.zip"), true);
  assert.equal(isStoryPackageFilename("archive.ZIP"), true);
  assert.ok(storyPackageFilename(fixtureV2.title).endsWith(".axral-story.zip"));

  const storyWithAssets = structuredClone(fixtureV2);
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const audioBytes = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02, 9, 8, 7]);
  storyWithAssets.assets = [
    {
      id: "ast_bg_01",
      name: "夜の駅舎",
      kind: "background",
      relative_path: "assets/backgrounds/night_station.png",
      mime_type: "image/png",
      size_bytes: pngBytes.byteLength,
    },
    {
      id: "ast_bgm_01",
      name: "霧のテーマ",
      kind: "audio_bgm",
      relative_path: "assets/audio/bgm/mist.ogg",
      mime_type: "audio/ogg",
      size_bytes: audioBytes.byteLength,
    },
    {
      id: "ast_missing_01",
      name: "未保存素材",
      kind: "portrait",
      relative_path: "assets/portraits/missing.png",
      mime_type: "image/png",
    },
  ];
  const sampleFsh = [
    {
      id: "fsh_pkg_01",
      title: "鍵の伏線",
      description: "待機室に繋がる鍵",
      status: "open",
      importance: "major",
      setupSceneId: storyWithAssets.chapters[0].scenes[0].id,
      payoffSceneId: null,
    },
  ];

  const builtPkg = await buildProjectPackageZip(
    storyWithAssets,
    { ast_bg_01: pngBytes, ast_bgm_01: audioBytes },
    { worldProject: fixtureProject, foreshadowingItems: sampleFsh }
  );
  assert.equal(builtPkg.includedAssetCount, 2);
  assert.deepEqual(builtPkg.missingAssetIds, ["ast_missing_01"]);
  assert.ok(builtPkg.filename.endsWith(".axral-story.zip"));

  const parsedPkg = await parseProjectPackageZip(builtPkg.zipBytes);
  assert.equal(parsedPkg.sourceFormat, "axral-project-package");
  assert.deepEqual(parsedPkg.story, storyWithAssets);
  assert.deepEqual(parsedPkg.worldProject, fixtureProject);
  assert.deepEqual(parsedPkg.foreshadowingItems, sampleFsh);
  assert.equal(parsedPkg.assetBlobs.length, 2);
  assert.deepEqual(parsedPkg.missingAssetIds, ["ast_missing_01"]);
  assert.deepEqual(
    Array.from(parsedPkg.assetBlobs.find((b) => b.asset.id === "ast_bg_01").bytes),
    Array.from(pngBytes)
  );
  assert.deepEqual(
    Array.from(parsedPkg.assetBlobs.find((b) => b.asset.id === "ast_bgm_01").bytes),
    Array.from(audioBytes)
  );

  // Also test v1 story inside a Project Package
  const builtV1Pkg = await buildProjectPackageZip(fixtureV1, {}, { worldProject: fixtureProject });
  const parsedV1Pkg = await parseProjectPackageZip(builtV1Pkg.zipBytes);
  assert.equal(parsedV1Pkg.story.schema_version, 1);
  assert.deepEqual(parsedV1Pkg.story, fixtureV1);
  assert.deepEqual(parsedV1Pkg.worldProject, fixtureProject);

  // Compatibility fallback: offline bundle ZIP can also be imported as editable package
  const offlineZip = await buildOfflineZipBundle(storyWithAssets, { ast_bg_01: new Blob([pngBytes]) });
  const parsedOfflineAsPkg = await parseProjectPackageZip(offlineZip);
  assert.equal(parsedOfflineAsPkg.sourceFormat, "axral-offline-bundle");
  assert.equal(parsedOfflineAsPkg.assetBlobs.length, 1);

  // Deflate-compressed ZIP (method=8) parsing check
  const plainMsg = new TextEncoder().encode("Axral Deflate Test Payload ".repeat(12));
  const deflated = new Uint8Array(deflateRawSync(plainMsg));
  const nameBytes = new TextEncoder().encode("hello.txt");
  const msgCrc = crc32(plainMsg);
  const localH = new Uint8Array(30 + nameBytes.length);
  const lv = new DataView(localH.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(6, 0x0800, true);
  lv.setUint16(8, 8, true); // deflate
  lv.setUint32(14, msgCrc, true);
  lv.setUint32(18, deflated.length, true);
  lv.setUint32(22, plainMsg.length, true);
  lv.setUint16(26, nameBytes.length, true);
  localH.set(nameBytes, 30);
  const centralH = new Uint8Array(46 + nameBytes.length);
  const cv = new DataView(centralH.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(8, 0x0800, true);
  cv.setUint16(10, 8, true); // deflate
  cv.setUint32(16, msgCrc, true);
  cv.setUint32(20, deflated.length, true);
  cv.setUint32(24, plainMsg.length, true);
  cv.setUint16(28, nameBytes.length, true);
  centralH.set(nameBytes, 46);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, centralH.length, true);
  ev.setUint32(16, localH.length + deflated.length, true);
  const deflateZip = new Uint8Array(localH.length + deflated.length + centralH.length + 22);
  deflateZip.set(localH, 0);
  deflateZip.set(deflated, localH.length);
  deflateZip.set(centralH, localH.length + deflated.length);
  deflateZip.set(eocd, localH.length + deflated.length + centralH.length);
  const unzippedDeflate = await parseZipArchive(deflateZip);
  assert.deepEqual(Array.from(unzippedDeflate.get("hello.txt")), Array.from(plainMsg));

  // Zip Slip / Path traversal rejection & CRC32 tamper detection
  assert.throws(() => sanitizeArchivePath("../secret.txt"));
  assert.throws(() => sanitizeArchivePath("/etc/passwd"));
  assert.throws(() => sanitizeArchivePath("assets\\evil.png"));
  const maliciousZip = buildZipArchive([
    { path: "../evil.txt", data: new TextEncoder().encode("boom") },
  ]);
  await assert.rejects(() => parseZipArchive(maliciousZip));

  const tamperedZip = new Uint8Array(builtPkg.zipBytes);
  tamperedZip[45] ^= 0xff; // Flip byte inside first stored entry payload
  await assert.rejects(() => parseProjectPackageZip(tamperedZip));

  console.log("Axral Interactive Story v2 contract passed.");
} finally {
  rmSync(out, { recursive: true, force: true });
}
