import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, rmSync } from "node:fs";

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
    generateStandalonePlayerHtml,
    buildOfflineZipBundle,
  } = require("../" + out + "/story-bundle-export.js");

  const fixtureV1 = JSON.parse(
    readFileSync(new URL("../tests/fixtures/axral-story-v1.json", import.meta.url), "utf8")
  );
  const fixtureV2 = JSON.parse(
    readFileSync(new URL("../tests/fixtures/axral-story-v2.json", import.meta.url), "utf8")
  );

  // 1. V2 fixture roundtrip + unknown field retention
  const withCustom = { ...structuredClone(fixtureV2), custom_meta: { build: 42 } };
  const roundtripped = JSON.parse(serializeStoryV2(parseStoryV2(withCustom)));
  assert.deepEqual(roundtripped, withCustom);
  assert.equal(roundtripped.custom_meta.build, 42);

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

  console.log("Axral Interactive Story v2 contract passed.");
} finally {
  rmSync(out, { recursive: true, force: true });
}
