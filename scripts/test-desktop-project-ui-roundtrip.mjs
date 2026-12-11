import assert from "node:assert/strict";
import electronPath from "electron";
import { _electron as electron } from "playwright";
import { access, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const sharedFixturePath = path.join(root, "tests/fixtures/axral-project-v1.json");
const sharedFixture = JSON.parse(await readFile(sharedFixturePath, "utf8"));
const crossLoadInputPath = process.env.AXRAL_CROSSLOAD_INPUT;
const inputPath = crossLoadInputPath || sharedFixturePath;
const fixture = JSON.parse(await readFile(inputPath, "utf8"));
assert.deepEqual(
  fixture,
  sharedFixture,
  "the Web-produced project must match the shared .axral.json v1 contract fixture"
);

const tempDir = await mkdtemp(path.join(tmpdir(), "axral-electron-project-"));
const outputDir = process.env.AXRAL_CROSSLOAD_OUTPUT_DIR || tempDir;
await mkdir(outputDir, { recursive: true });
const outputPath = path.join(outputDir, "desktop-roundtrip.axral.json");
let electronApp;

async function waitForFile(filePath) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      await access(filePath);
      const content = await readFile(filePath, "utf8");
      if (content.trim()) return content;
    } catch {}
    await delay(100);
  }
  throw new Error(`Electron did not write the project file: ${filePath}`);
}

try {
  electronApp = await electron.launch({
    executablePath: electronPath,
    args: [root, "--no-sandbox", "--disable-gpu"],
    env: {
      ...process.env,
      ELECTRON_DISABLE_SANDBOX: "1",
      AXRAL_TEST_DOWNLOAD_PATH: outputPath,
      AXRAL_TEST_USER_DATA_DIR: path.join(tempDir, "user-data"),
    },
  });
  const page = await electronApp.firstWindow();
  await page.waitForSelector("textarea");
  await page.locator('input[type="file"]').setInputFiles(inputPath);
  await page.waitForFunction((expected) => {
    const input = document.querySelector("textarea");
    return input instanceof HTMLTextAreaElement && input.value === expected;
  }, fixture.text);

  // Save through the desktop renderer; Electron routes the Blob download to a test path.
  await page.locator("#file-menu-button").click();
  await page.locator("#menu-save-project").click();
  const savedContent = await waitForFile(outputPath);
  const savedProject = JSON.parse(savedContent);
  assert.deepEqual(
    savedProject,
    sharedFixture,
    "Electron Desktop must preserve every portable project field from the Web input"
  );

  // Open the Desktop-produced file again to exercise the opposite half of the round trip.
  await page.locator('input[type="file"]').setInputFiles(outputPath);
  await page.waitForFunction((expected) => {
    const input = document.querySelector("textarea");
    return input instanceof HTMLTextAreaElement && input.value === expected;
  }, sharedFixture.text);

  console.log("Electron Desktop project open/save round-trip passed.");
} finally {
  if (electronApp) await electronApp.close();
  await rm(tempDir, { recursive: true, force: true });
}
