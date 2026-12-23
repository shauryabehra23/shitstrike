import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createStore } from "../store.js";

test("store persists sheets, progress, notes, and exports/imports JSON backups", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sheetstreak-store-"));
  try {
    const store = createStore(tmpDir);
    store.syncBuiltins([
      {
        id: "blind-75",
        name: "Blind 75",
        kind: "DSA",
        tagline: "Core 75",
        problems: [
          {
            id: "two-sum",
            title: "Two Sum",
            topic: "Arrays",
            difficulty: "Easy",
            url: "https://leetcode.com/problems/two-sum/",
          },
        ],
      },
    ]);

    store.patchProblem("blind-75", "two-sum", {
      done: true,
      starred: true,
      notes: "Use a hash map",
    });

    const backup = store.exportBackup();
    assert.equal(backup.data.sheets.length, 1);
    assert.equal(backup.data.sheets[0].problems[0].done, true);
    assert.equal(backup.data.sheets[0].problems[0].starred, true);
    assert.equal(backup.data.sheets[0].problems[0].notes, "Use a hash map");

    // Import into a fresh store
    const tmpDir2 = fs.mkdtempSync(path.join(os.tmpdir(), "sheetstreak-store2-"));
    const store2 = createStore(tmpDir2);
    store2.importBackup(backup);
    const restored = store2.getSheets();
    assert.equal(restored.length, 1);
    assert.equal(restored[0].problems[0].done, true);
    assert.equal(restored[0].problems[0].notes, "Use a hash map");
    fs.rmSync(tmpDir2, { recursive: true, force: true });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
