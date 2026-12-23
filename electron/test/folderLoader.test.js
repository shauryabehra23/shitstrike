import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import appConfig from "../../app.config.js";
import { loadSheetsFromFolders } from "../folderLoader.js";

test("loadSheetsFromFolders loads well-defined JSON and Markdown sheets from shetstrk folder", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "shetstrk-folder-"));
  const folder = path.join(tmpRoot, appConfig.sheetsFolderName);
  fs.mkdirSync(folder, { recursive: true });

  fs.writeFileSync(
    path.join(folder, "custom-graphs.md"),
    `# Graphs\n## Medium\n[Number of Islands](https://leetcode.com/problems/number-of-islands/)\n## Hard\n[Word Ladder](https://leetcode.com/problems/word-ladder/)`,
    "utf8",
  );

  fs.writeFileSync(
    path.join(folder, "sql-mini.json"),
    JSON.stringify({
      name: "SQL Mini",
      kind: "SQL",
      problems: [
        {
          id: "recyclable-low-fat",
          title: "Recyclable and Low Fat Products",
          topic: "Select",
          difficulty: "Easy",
          url: "https://leetcode.com/problems/recyclable-and-low-fat-products/",
        },
      ],
    }),
    "utf8",
  );

  try {
    const sheets = loadSheetsFromFolders([folder]);
    assert.equal(sheets.length, 2);
    const mdSheet = sheets.find((s) => s.id === "custom-graphs");
    const jsonSheet = sheets.find((s) => s.id === "sql-mini");
    assert.ok(mdSheet);
    assert.equal(mdSheet.problems.length, 2);
    assert.equal(mdSheet.problems[0].difficulty, "Medium");
    assert.equal(mdSheet.problems[1].difficulty, "Hard");
    assert.ok(jsonSheet);
    assert.equal(jsonSheet.name, "SQL Mini");
    assert.equal(jsonSheet.problems.length, 1);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
