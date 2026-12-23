import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { startBridgeServer } from "../bridgeServer.js";
import { createStore } from "../store.js";

test("bridgeServer serves sheets and adds problems from any coding site", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sheetstreak-bridge-"));
  const store = createStore(tmpDir);
  let updatedCount = 0;

  const server = startBridgeServer({
    store,
    port: 0,
    onSheetsUpdated: () => {
      updatedCount += 1;
    },
  });

  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);

    const postRes = await fetch(`${base}/api/problems`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        newSheetName: "Extension Picks",
        problem: {
          title: "Kadane's Algorithm",
          topic: "Arrays",
          difficulty: "Medium",
          url: "https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1",
        },
      }),
    });
    assert.equal(postRes.status, 200);
    const postJson = await postRes.json();
    assert.equal(postJson.ok, true);
    assert.equal(postJson.addedCount, 1);
    assert.equal(postJson.problem.title, "Kadane's Algorithm");
    assert.equal(postJson.problem.topic, "Arrays");
    assert.equal(postJson.problem.difficulty, "Medium");
    assert.equal(updatedCount, 1);

    const sheetsRes = await fetch(`${base}/api/sheets`);
    assert.equal(sheetsRes.status, 200);
    const sheetsJson = await sheetsRes.json();
    assert.equal(sheetsJson.sheets.length, 1);
    assert.equal(sheetsJson.sheets[0].name, "Extension Picks");
    assert.deepEqual(sheetsJson.sheets[0].topics, ["Arrays"]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
