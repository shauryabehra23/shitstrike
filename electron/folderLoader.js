import fs from "node:fs";
import path from "node:path";
import appConfig from "../app.config.js";
import { slugify, titleFromSlug } from "./db.js";
import { extractLinksFromText } from "./services/linkExtractor.js";

function normalizeJsonSheet(rawObj, fallbackName) {
  const sheet = rawObj?.sheet && typeof rawObj.sheet === "object" ? rawObj.sheet : rawObj;
  if (!sheet || !Array.isArray(sheet.problems)) return null;
  const name = String(sheet.name || fallbackName || "Imported Sheet").trim();
  const id = slugify(sheet.id || name) || "imported-sheet";
  const problems = sheet.problems
    .filter((p) => p && (p.url || p.sourceUrl || p.leetcodeUrl || p.gfgUrl || p.tufUrl))
    .map((p, idx) => {
      const title = String(p.title || titleFromSlug(slugify(p.id || "")) || `Problem ${idx + 1}`).trim();
      const pid = slugify(p.id || title) || `${id}-${idx + 1}`;
      const primaryUrl = p.url || p.leetcodeUrl || p.gfgUrl || p.tufUrl || p.sourceUrl;
      return {
        ...p,
        id: pid,
        title,
        topic: String(p.topic || "Imported").trim() || "Imported",
        ...(p.difficulty ? { difficulty: p.difficulty } : {}),
        ...(primaryUrl ? { url: primaryUrl } : {}),
      };
    });

  return {
    id,
    name,
    kind: sheet.kind === "DSA" || sheet.kind === "SQL" ? sheet.kind : "Custom",
    tagline: String(sheet.tagline || `Loaded from ${appConfig.sheetsFolderName} folder.`),
    problems,
  };
}

function parseTextSheet(content, fileName) {
  const baseName = fileName.replace(/\.(md|markdown|txt|html?)$/i, "");
  const name = titleFromSlug(slugify(baseName)) || baseName;
  const id = slugify(baseName) || "imported-sheet";
  const extracted = extractLinksFromText(content);
  if (extracted.length === 0) return null;

  const usedIds = new Set();
  const problems = extracted.map((item, idx) => {
    const baseId = slugify(item.slug || item.hintTitle) || `${id}-${idx + 1}`;
    let pid = baseId;
    let suffix = 2;
    while (usedIds.has(pid)) pid = `${baseId}-${suffix++}`;
    usedIds.add(pid);

    return {
      id: pid,
      title: item.hintTitle || titleFromSlug(item.slug) || `Problem ${idx + 1}`,
      topic: item.topic || "Imported",
      difficulty: item.hintDifficulty || "Easy",
      url: item.canonicalUrl,
      sourceUrl: item.canonicalUrl,
      ...(item.sourceType === "leetcode" ? { leetcodeUrl: item.canonicalUrl } : {}),
      ...(item.sourceType === "gfg" ? { gfgUrl: item.canonicalUrl } : {}),
      ...(item.sourceType === "takeuforward" ? { tufUrl: item.canonicalUrl } : {}),
      linkChoice: item.sourceType === "leetcode" ? "matched" : "original",
    };
  });

  return {
    id,
    name,
    kind: "Custom",
    tagline: `Loaded from ${appConfig.sheetsFolderName}/${fileName}`,
    problems,
  };
}

export function getCandidateSheetsFolders({ documentsDir, userDataDir, exeDir }) {
  const folders = [];
  if (documentsDir) folders.push(path.join(documentsDir, appConfig.sheetsFolderName));
  if (userDataDir) folders.push(path.join(userDataDir, appConfig.sheetsFolderName));
  if (exeDir) folders.push(path.join(exeDir, appConfig.sheetsFolderName));
  return Array.from(new Set(folders));
}

export function loadSheetsFromFolders(folderPaths) {
  const loaded = [];
  const seenIds = new Set();

  for (const dir of folderPaths) {
    if (!dir || !fs.existsSync(dir)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fullPath = path.join(dir, entry.name);
      try {
        const raw = fs.readFileSync(fullPath, "utf8");
        if (/\.json$/i.test(entry.name)) {
          const parsed = JSON.parse(raw);
          const arr = Array.isArray(parsed?.sheets)
            ? parsed.sheets
            : Array.isArray(parsed?.data?.sheets)
              ? parsed.data.sheets
              : [parsed];
          for (const item of arr) {
            const norm = normalizeJsonSheet(item, entry.name.replace(/\.json$/i, ""));
            if (norm && !seenIds.has(norm.id)) {
              seenIds.add(norm.id);
              loaded.push(norm);
            }
          }
        } else if (/\.(md|markdown|txt|html?)$/i.test(entry.name)) {
          const norm = parseTextSheet(raw, entry.name);
          if (norm && !seenIds.has(norm.id)) {
            seenIds.add(norm.id);
            loaded.push(norm);
          }
        }
      } catch {
        // Ignore malformed sheet files in the folder
      }
    }
  }

  return loaded;
}
