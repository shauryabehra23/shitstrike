import fs from "node:fs";
import path from "node:path";
import appConfig from "../app.config.js";

const DEFAULT_DATA = {
  version: 1,
  sheets: [],
  profiles: [],
  problemCache: {},
};

export function createStore(userDataDir) {
  const filePath = path.join(userDataDir, appConfig.dataFileName);
  let memoryCache = null;

  function load() {
    if (memoryCache) return memoryCache;
    try {
      if (!fs.existsSync(filePath)) {
        memoryCache = structuredClone(DEFAULT_DATA);
        return memoryCache;
      }
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      memoryCache = {
        version: 1,
        sheets: Array.isArray(parsed.sheets) ? parsed.sheets : [],
        profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
        problemCache:
          parsed.problemCache && typeof parsed.problemCache === "object" ? parsed.problemCache : {},
      };
      return memoryCache;
    } catch {
      memoryCache = structuredClone(DEFAULT_DATA);
      return memoryCache;
    }
  }

  function save(data) {
    memoryCache = data;
    fs.mkdirSync(userDataDir, { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmpPath, filePath);
  }

  function getSheets() {
    return load().sheets;
  }

  function syncBuiltins(builtins) {
    const data = load();
    const byId = new Map(data.sheets.map((s) => [s.id, s]));

    for (const sheet of builtins || []) {
      const existing = byId.get(sheet.id);
      if (!existing) {
        data.sheets.push({
          id: sheet.id,
          name: sheet.name,
          kind: sheet.kind || "Sheet",
          tagline: sheet.tagline || "",
          isBuiltin: true,
          problems: (sheet.problems || []).map((p, idx) => ({
            ...p,
            position: idx,
            done: false,
            starred: false,
          })),
        });
      } else {
        existing.name = sheet.name;
        existing.kind = sheet.kind || existing.kind;
        existing.tagline = sheet.tagline || existing.tagline;
        existing.isBuiltin = true;
        const existingProbMap = new Map((existing.problems || []).map((p) => [p.id, p]));
        for (const p of sheet.problems || []) {
          if (!existingProbMap.has(p.id)) {
            existing.problems.push({
              ...p,
              position: existing.problems.length,
              done: false,
              starred: false,
            });
          }
        }
      }
    }

    save(data);
    return data.sheets;
  }

  function bulkAssign({
    newSheetName,
    newSheetTagline,
    targetSheetIds = [],
    problems = [],
    replaceExisting = false,
  }) {
    const data = load();
    const destIds = new Set(Array.isArray(targetSheetIds) ? targetSheetIds : []);
    let createdSheetId = null;

    if (newSheetName && String(newSheetName).trim()) {
      const name = String(newSheetName).trim();
      const baseSlug =
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "sheet";
      let candidate = baseSlug;
      let suffix = 2;
      while (data.sheets.some((s) => s.id === candidate)) {
        candidate = `${baseSlug}-${suffix++}`;
      }
      createdSheetId = candidate;
      data.sheets.push({
        id: candidate,
        name,
        kind: "Custom",
        tagline: String(newSheetTagline || "Replicated from pasted links.").trim(),
        isBuiltin: false,
        custom: true,
        problems: [],
      });
      destIds.add(candidate);
    }

    let insertedCount = 0;
    for (const sheetId of destIds) {
      const sheet = data.sheets.find((s) => s.id === sheetId);
      if (!sheet) continue;
      if (!Array.isArray(sheet.problems)) sheet.problems = [];

      if (replaceExisting && sheetId !== createdSheetId) {
        const prevById = new Map(sheet.problems.map((p) => [p.id, p]));
        sheet.problems = problems.map((prob, idx) => {
          const prev = prevById.get(prob.id);
          return {
            ...prob,
            position: idx,
            done: prev?.done ?? false,
            ...(prev?.doneAt ? { doneAt: prev.doneAt } : {}),
            starred: prev?.starred ?? false,
            ...(prev?.notes ? { notes: prev.notes } : {}),
            ...(prev?.sheetNotes ? { sheetNotes: prev.sheetNotes } : {}),
          };
        });
        insertedCount += sheet.problems.length;
      } else {
        for (const prob of problems) {
          const primaryUrl = prob.leetcodeUrl || prob.gfgUrl || prob.sourceUrl || prob.tufUrl || prob.url;
          const existingIdx = sheet.problems.findIndex(
            (p) =>
              p.id === prob.id ||
              (primaryUrl && (p.leetcodeUrl === primaryUrl || p.sourceUrl === primaryUrl || p.url === primaryUrl)),
          );
          if (existingIdx !== -1) {
            sheet.problems[existingIdx] = {
              ...sheet.problems[existingIdx],
              ...prob,
              id: sheet.problems[existingIdx].id,
              done: sheet.problems[existingIdx].done,
              doneAt: sheet.problems[existingIdx].doneAt,
              starred: sheet.problems[existingIdx].starred,
              notes: sheet.problems[existingIdx].notes,
              sheetNotes: sheet.problems[existingIdx].sheetNotes,
            };
          } else {
            sheet.problems.push({
              ...prob,
              position: sheet.problems.length,
              done: false,
              starred: false,
            });
            insertedCount++;
          }
        }
      }

      for (const prob of problems) {
        if (prob.sourceUrl && (prob.leetcodeUrl || prob.gfgUrl || prob.difficulty)) {
          data.problemCache[prob.sourceUrl] = {
            id: prob.id,
            title: prob.title,
            slug: prob.slug,
            difficulty: prob.difficulty,
            sourceUrl: prob.sourceUrl,
            leetcodeUrl: prob.leetcodeUrl,
            gfgUrl: prob.gfgUrl,
            tufUrl: prob.tufUrl,
            linkChoice: prob.linkChoice,
            metadata: prob.metadata || {},
          };
        }
      }
    }

    save(data);
    return {
      createdSheetId,
      targetSheetIds: Array.from(destIds),
      insertedCount,
    };
  }

  function patchProblem(sheetId, problemId, patch) {
    const data = load();
    const sheet = data.sheets.find((s) => s.id === sheetId);
    if (!sheet) return null;
    const idx = (sheet.problems || []).findIndex((p) => p.id === problemId);
    if (idx === -1) return null;

    const current = sheet.problems[idx];
    const next = { ...current };

    if (typeof patch.done === "boolean") {
      next.done = patch.done;
      next.doneAt = patch.done ? Date.now() : undefined;
    }
    if (typeof patch.starred === "boolean") next.starred = patch.starred;
    if (typeof patch.notes === "string") next.notes = patch.notes;
    if (typeof patch.sheetNotes === "string") next.sheetNotes = patch.sheetNotes;
    if (typeof patch.topic === "string") next.topic = patch.topic;
    if (patch.difficulty !== undefined) next.difficulty = patch.difficulty;
    if (typeof patch.title === "string") next.title = patch.title;
    if (patch.url !== undefined) next.url = patch.url;
    if (patch.sourceUrl !== undefined) next.sourceUrl = patch.sourceUrl;
    if (patch.leetcodeUrl !== undefined) next.leetcodeUrl = patch.leetcodeUrl;
    if (patch.gfgUrl !== undefined) next.gfgUrl = patch.gfgUrl;
    if (patch.tufUrl !== undefined) next.tufUrl = patch.tufUrl;
    if (patch.linkChoice === "matched" || patch.linkChoice === "original") {
      next.linkChoice = patch.linkChoice;
    }
    if (patch.metadata && typeof patch.metadata === "object") {
      next.metadata = { ...(current.metadata || {}), ...patch.metadata };
    }

    sheet.problems[idx] = next;

    // Sync shared notes across sheets for the same problemId
    if (typeof patch.notes === "string") {
      for (const s of data.sheets) {
        for (const p of s.problems || []) {
          if (p.id === problemId) p.notes = patch.notes;
        }
      }
    }

    save(data);
    return next;
  }

  function reorderProblems(sheetId, orderedProblemIds) {
    const data = load();
    const sheet = data.sheets.find((s) => s.id === sheetId);
    if (!sheet) return false;
    const byId = new Map((sheet.problems || []).map((p) => [p.id, p]));
    const reordered = [];
    for (const id of orderedProblemIds || []) {
      const p = byId.get(id);
      if (p) {
        reordered.push({ ...p, position: reordered.length });
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) {
      reordered.push({ ...leftover, position: reordered.length });
    }
    sheet.problems = reordered;
    save(data);
    return true;
  }

  function resetSheet(sheetId) {
    const data = load();
    const sheet = data.sheets.find((s) => s.id === sheetId);
    if (!sheet) return false;
    for (const p of sheet.problems || []) {
      p.done = false;
      delete p.doneAt;
      p.starred = false;
    }
    save(data);
    return true;
  }

  function deleteProblem(sheetId, problemId) {
    const data = load();
    const sheet = data.sheets.find((s) => s.id === sheetId);
    if (!sheet) return false;
    sheet.problems = (sheet.problems || []).filter((p) => p.id !== problemId);
    save(data);
    return true;
  }

  function deleteSection(sheetId, topicName) {
    const data = load();
    const sheet = data.sheets.find((s) => s.id === sheetId);
    if (!sheet) return false;
    sheet.problems = (sheet.problems || []).filter((p) => p.topic !== topicName);
    save(data);
    return true;
  }

  function deleteSheet(sheetId) {
    const data = load();
    data.sheets = data.sheets.filter((s) => s.id !== sheetId);
    save(data);
    return true;
  }

  function getProfiles() {
    return load().profiles;
  }

  function upsertProfile(profile) {
    const data = load();
    const idx = data.profiles.findIndex(
      (p) => p.platform === profile.platform && p.username.toLowerCase() === profile.username.toLowerCase(),
    );
    const saved = {
      ...profile,
      id: idx !== -1 ? data.profiles[idx].id : Date.now(),
    };
    if (idx !== -1) data.profiles[idx] = saved;
    else data.profiles.push(saved);
    save(data);
    return saved;
  }

  function replaceProfiles(nextProfiles) {
    const data = load();
    data.profiles = nextProfiles;
    save(data);
    return data.profiles;
  }

  function deleteProfile(id) {
    const data = load();
    data.profiles = data.profiles.filter((p) => Number(p.id) !== Number(id));
    save(data);
    return true;
  }

  function getCachedByUrl(url) {
    return load().problemCache[url] || null;
  }

  function cacheExtractedItems(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    const data = load();
    let changed = false;
    for (const prob of items) {
      if (prob?.sourceUrl && (prob.leetcodeUrl || prob.gfgUrl || prob.difficulty)) {
        data.problemCache[prob.sourceUrl] = {
          id: prob.id,
          title: prob.title,
          slug: prob.slug,
          difficulty: prob.difficulty,
          sourceUrl: prob.sourceUrl,
          leetcodeUrl: prob.leetcodeUrl,
          gfgUrl: prob.gfgUrl,
          tufUrl: prob.tufUrl,
          linkChoice: prob.linkChoice,
          metadata: prob.metadata || {},
        };
        changed = true;
      }
    }
    if (changed) save(data);
  }

  function exportSheet(sheetId) {
    const data = load();
    const sheet = data.sheets.find((s) => s.id === sheetId);
    if (!sheet) throw new Error("Sheet not found");
    return {
      version: 1,
      type: "sheet",
      appName: appConfig.appName,
      exportedAt: new Date().toISOString(),
      sheet,
    };
  }

  function syncFolderSheets(folderSheets) {
    if (!Array.isArray(folderSheets) || folderSheets.length === 0) return 0;
    const data = load();
    const byId = new Map(data.sheets.map((s) => [s.id, s]));
    let syncedCount = 0;

    for (const sheet of folderSheets) {
      if (!sheet?.id || !sheet?.name) continue;
      const existing = byId.get(sheet.id);
      if (!existing) {
        data.sheets.push({
          id: sheet.id,
          name: sheet.name,
          kind: sheet.kind || "Custom",
          tagline: sheet.tagline || `Loaded from ${appConfig.sheetsFolderName} folder.`,
          isBuiltin: false,
          custom: true,
          problems: (sheet.problems || []).map((p, idx) => ({
            ...p,
            position: idx,
            done: false,
            starred: false,
          })),
        });
        syncedCount++;
      } else {
        existing.name = sheet.name;
        if (sheet.tagline) existing.tagline = sheet.tagline;
        const existingProbMap = new Map((existing.problems || []).map((p) => [p.id, p]));
        existing.problems = (sheet.problems || []).map((p, idx) => {
          const prev = existingProbMap.get(p.id);
          return {
            ...p,
            position: idx,
            done: prev?.done ?? false,
            ...(prev?.doneAt ? { doneAt: prev.doneAt } : {}),
            starred: prev?.starred ?? false,
            ...(prev?.notes ? { notes: prev.notes } : {}),
            ...(prev?.sheetNotes ? { sheetNotes: prev.sheetNotes } : {}),
          };
        });
        syncedCount++;
      }
    }

    if (syncedCount > 0) save(data);
    return syncedCount;
  }

  function exportBackup() {
    const data = load();
    return {
      version: 1,
      appName: appConfig.appName,
      exportedAt: new Date().toISOString(),
      data,
    };
  }

  function importBackup(payload) {
    if (!payload || typeof payload !== "object") {
      throw new Error("Invalid backup JSON file.");
    }
    const source = payload.data && typeof payload.data === "object" ? payload.data : payload;

    // Support single-sheet JSON imports ({ type: "sheet", sheet: {...} } or { name, problems: [...] })
    const singleSheet =
      source.sheet && typeof source.sheet === "object"
        ? source.sheet
        : !Array.isArray(source.sheets) && Array.isArray(source.problems) && source.name
          ? source
          : null;

    if (singleSheet) {
      const data = load();
      const name = String(singleSheet.name || "Imported Sheet").trim();
      const baseSlug =
        String(singleSheet.id || "")
          .trim() ||
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") ||
        "imported-sheet";
      const existingIdx = data.sheets.findIndex((s) => s.id === baseSlug);
      const normalizedSheet = {
        id: baseSlug,
        name,
        kind: singleSheet.kind || "Custom",
        tagline: singleSheet.tagline || "Imported from JSON.",
        isBuiltin: false,
        custom: true,
        problems: Array.isArray(singleSheet.problems) ? singleSheet.problems : [],
      };
      if (existingIdx !== -1) {
        const existingProbMap = new Map(
          (data.sheets[existingIdx].problems || []).map((p) => [p.id, p]),
        );
        normalizedSheet.problems = normalizedSheet.problems.map((p, idx) => {
          const prev = existingProbMap.get(p.id);
          return prev ? { ...p, ...prev, position: idx } : { ...p, position: idx };
        });
        data.sheets[existingIdx] = normalizedSheet;
      } else {
        data.sheets.push(normalizedSheet);
      }
      save(data);
      return data;
    }

    if (!Array.isArray(source.sheets)) {
      throw new Error("Backup file is missing a valid sheets array.");
    }
    const nextData = {
      version: 1,
      sheets: source.sheets,
      profiles: Array.isArray(source.profiles) ? source.profiles : [],
      problemCache:
        source.problemCache && typeof source.problemCache === "object" ? source.problemCache : {},
    };
    save(nextData);
    return nextData;
  }

  return {
    filePath,
    load,
    save,
    getSheets,
    syncBuiltins,
    bulkAssign,
    patchProblem,
    reorderProblems,
    resetSheet,
    deleteProblem,
    deleteSection,
    deleteSheet,
    getProfiles,
    upsertProfile,
    replaceProfiles,
    deleteProfile,
    getCachedByUrl,
    cacheExtractedItems,
    exportSheet,
    syncFolderSheets,
    exportBackup,
    importBackup,
  };
}
