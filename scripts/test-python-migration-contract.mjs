import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const exists = async (relativePath) => {
  try {
    await access(path.join(root, relativePath));
    return true;
  } catch {
    return false;
  }
};
const source = async (relativePath) => readFile(path.join(root, relativePath), "utf8");

const packageJson = JSON.parse(await source("package.json"));
assert.equal(packageJson.main, "electron/main.cjs", "Desktop must launch through Electron");
assert.ok(packageJson.scripts["test:python-migration"], "migration contract test must be registered");
assert.ok(
  !Object.values(packageJson.scripts).some((command) => /(^|[;&|]\s*)(python(?:3)?|pyinstaller)\b|\bpyside6\b/i.test(command)),
  "npm scripts must not invoke the legacy Python runtime"
);

for (const legacyPath of ["main.py", "requirements.txt", "core", "ui"]) {
  assert.equal(await exists(legacyPath), false, "legacy runtime path must be archived: " + legacyPath);
}
for (const archivedPath of [
  "legacy/python-reference/main.py",
  "legacy/python-reference/requirements.txt",
  "legacy/python-reference/core/events.py",
  "legacy/python-reference/core/indexer.py",
  "legacy/python-reference/core/linter.py",
  "legacy/python-reference/core/models.py",
  "legacy/python-reference/core/parser.py",
  "legacy/python-reference/core/world_state.py",
  "legacy/python-reference/ui/candidate_panel.py",
  "legacy/python-reference/ui/graph_view.py",
  "legacy/python-reference/ui/linter_panel.py",
  "legacy/python-reference/ui/timeline_panel.py",
]) {
  assert.equal(await exists(archivedPath), true, "archived source must be preserved: " + archivedPath);
}

for (const migratedPath of [
  "src/App.tsx",
  "electron/main.cjs",
  "src/core/events.ts",
  "src/core/indexer.ts",
  "src/core/linter.ts",
  "src/core/models.ts",
  "src/core/parser.ts",
  "src/core/world_state.ts",
  "src/core/incremental-parser.ts",
  "src/core/contradiction-compiler.ts",
  "src/components/CandidatePanel.tsx",
  "src/components/GraphView.tsx",
  "src/components/BottomPanel.tsx",
  "src/components/AddEventModal.tsx",
  "src/components/ConflictModal.tsx",
  "src/components/TimelineBranchModal.tsx",
]) {
  assert.equal(await exists(migratedPath), true, "TypeScript migration target must exist: " + migratedPath);
}

const bottomPanel = await source("src/components/BottomPanel.tsx");
assert.match(bottomPanel, /triggersSnapshot\(ev\)/, "automatic Snapshot Point types must be reflected in the timeline");
assert.match(bottomPanel, /Math\.max\(10, Math\.floor\(\(maxTimestamp - minTimestamp\) \/ 4\) \|\| 10\)/, "timeline range must expand around Event timestamps");
assert.match(bottomPanel, /min=\{timelineRange\.min\}/, "timeline slider must use the computed lower bound");
assert.match(bottomPanel, /max=\{timelineRange\.max\}/, "timeline slider must use the computed upper bound");

const conflictModal = await source("src/components/ConflictModal.tsx");
assert.match(conflictModal, /id="btn-open-diff"/, "conflict resolution must expose Open Diff");
assert.match(conflictModal, /id="conflict-diff-view"/, "Open Diff must render a readable difference view");

const workflow = await source(".github/workflows/web-build.yml");
assert.match(workflow, /npm run test:python-migration/, "migration contract must run in CI");

console.log("Python-to-TypeScript migration contract passed.");
