import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, shell, WebContentsView } from "electron";
import appConfig from "../app.config.js";
import { startBridgeServer } from "./bridgeServer.js";
import { getCandidateSheetsFolders, loadSheetsFromFolders } from "./folderLoader.js";
import {
  isGeminiConfigured,
  resolveTakeUForwardBatchWithGemini,
  resolveTakeUForwardWithGemini,
  searchGfgProblem,
} from "./services/gemini.js";
import {
  fetchLeetCodeProblem,
  fetchPageTitle,
} from "./services/leetcode.js";
import { extractLinksFromText } from "./services/linkExtractor.js";
import { aggregateProfileStats, fetchProfileForPlatform } from "./services/profileSync.js";
import {
  findGfgCounterpartForTuf,
  resolveRedistributedTopic,
} from "./services/topicRedistributor.js";
import { createStore } from "./store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnvFile() {
  const envPath = path.join(__dirname, "..", ".env");
  try {
    const text = fs.readFileSync(envPath, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)?\s*$/);
      if (!match) continue;
      const key = match[1];
      let value = (match[2] || "").trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    // .env is optional.
  }
}

loadEnvFile();

let mainWindow = null;
let previewView = null;
let store = null;
let bridgeServer = null;

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function titleFromSlug(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, worker));
  return results;
}

function closePreviewView() {
  if (!previewView) return;
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.contentView.removeChildView(previewView);
    }
    previewView.webContents.close();
  } catch {
    // ignore cleanup errors
  } finally {
    previewView = null;
  }
}

function sendPreviewEvent(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("preview:event", payload);
  }
}

function normalizeBounds(bounds) {
  return {
    x: Math.max(0, Math.round(Number(bounds?.x) || 0)),
    y: Math.max(0, Math.round(Number(bounds?.y) || 0)),
    width: Math.max(100, Math.round(Number(bounds?.width) || 400)),
    height: Math.max(100, Math.round(Number(bounds?.height) || 300)),
  };
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    title: appConfig.appName,
    icon: path.join(__dirname, "assets", process.platform === "win32" ? "icon.ico" : "icon.png"),
    width: appConfig.window.width,
    height: appConfig.window.height,
    minWidth: appConfig.window.minWidth,
    minHeight: appConfig.window.minHeight,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (!app.isPackaged && process.env.ELECTRON_USE_DIST !== "1") {
    mainWindow.loadURL(appConfig.devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  mainWindow.on("closed", () => {
    closePreviewView();
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle("app:health", async (_event, { geminiKey } = {}) => ({
    ok: true,
    storagePath: store.filePath,
    geminiConfigured: isGeminiConfigured(geminiKey),
  }));

  ipcMain.handle("sheets:get", async () => ({
    sheets: store.getSheets(),
  }));

  ipcMain.handle("sheets:sync-builtins", async (_event, { sheets } = {}) => {
    store.syncBuiltins(sheets);
    const folders = getCandidateSheetsFolders({
      documentsDir: app.getPath("documents"),
      userDataDir: app.getPath("userData"),
      exeDir: path.dirname(app.getPath("exe")),
    });
    const folderSheets = loadSheetsFromFolders(folders);
    if (folderSheets.length > 0) {
      store.syncFolderSheets(folderSheets);
    }
    return { sheets: store.getSheets() };
  });

  ipcMain.handle("sheets:sync-folder", async () => {
    const folders = getCandidateSheetsFolders({
      documentsDir: app.getPath("documents"),
      userDataDir: app.getPath("userData"),
      exeDir: path.dirname(app.getPath("exe")),
    });
    const primaryFolder = folders[0];
    if (primaryFolder) fs.mkdirSync(primaryFolder, { recursive: true });
    const folderSheets = loadSheetsFromFolders(folders);
    const syncedCount = store.syncFolderSheets(folderSheets);
    return {
      folderPath: primaryFolder,
      foundCount: folderSheets.length,
      syncedCount,
      sheets: store.getSheets(),
    };
  });

  ipcMain.handle("sheets:open-folder", async () => {
    const primaryFolder = path.join(app.getPath("documents"), appConfig.sheetsFolderName);
    fs.mkdirSync(primaryFolder, { recursive: true });
    await shell.openPath(primaryFolder);
    return { folderPath: primaryFolder };
  });

  ipcMain.handle("sheets:extract", async (_event, { text, useAi = true, geminiKey } = {}) => {
    if (!text || !String(text).trim()) {
      throw new Error("text is required");
    }

    const extracted = extractLinksFromText(String(text));
    if (extracted.length === 0) {
      return { items: [], geminiConfigured: isGeminiConfigured(geminiKey) };
    }

    const geminiActive = isGeminiConfigured(geminiKey);
    const batchState = { geminiFailed: false, consecutiveFailures: 0 };
    const tufBatchMap = new Map();

    if (useAi) {
      const pendingTuf = extracted.filter((item) => {
        if (item.sourceType !== "takeuforward") return false;
        const cached = store.getCachedByUrl(item.canonicalUrl);
        const cachedHasError =
          (typeof cached?.metadata?.aiNote === "string" &&
            cached.metadata.aiNote.includes("Gemini lookup error")) ||
          (typeof cached?.gfgUrl === "string" && cached.gfgUrl.includes("geeksforgeeks.org/explore"));
        if (
          cached &&
          cached.leetcodeUrl &&
          cached.gfgUrl &&
          cached.difficulty &&
          (!geminiActive || (cached.metadata?.aiNote && !cachedHasError))
        ) {
          return false;
        }
        return true;
      });

      const BATCH_SIZE = 20;
      for (let start = 0; start < pendingTuf.length; start += BATCH_SIZE) {
        const slice = pendingTuf.slice(start, start + BATCH_SIZE).map((it) => ({
          url: it.canonicalUrl,
          slug: it.slug,
          hintTitle: it.hintTitle,
          topic: it.topic,
        }));
        const results = await resolveTakeUForwardBatchWithGemini(slice, {
          apiKeyOverride: geminiKey,
        });
        results.forEach((resItem, idx) => {
          const src = slice[idx];
          if (src && resItem) tufBatchMap.set(src.url, resItem);
        });
      }
    }

    const resolved = await mapWithConcurrency(extracted, 10, async (item, index) => {
      const cached = store.getCachedByUrl(item.canonicalUrl);

      if (item.sourceType === "leetcode") {
        if (cached && cached.title && cached.difficulty) {
          return {
            ...cached,
            topic: item.topic || "Imported",
            difficulty: item.hintDifficulty || cached.difficulty,
            sourceType: "leetcode",
            sourceUrl: item.canonicalUrl,
            resolvedVia: "local-cache",
          };
        }
        const lc = await fetchLeetCodeProblem(item.slug);
        return {
          id: lc?.slug || item.slug || slugify(item.hintTitle) || `lc-${index + 1}`,
          title: lc?.title || item.hintTitle,
          slug: lc?.slug || item.slug || slugify(item.hintTitle),
          topic: item.topic || "Imported",
          difficulty: item.hintDifficulty || lc?.difficulty || null,
          sourceType: "leetcode",
          sourceUrl: item.canonicalUrl,
          leetcodeUrl: lc?.leetcodeUrl || item.canonicalUrl,
          gfgUrl: null,
          tufUrl: null,
          resolvedVia: lc?.resolvedVia || "slug-fallback",
          metadata: lc?.tags?.length ? { tags: lc.tags } : {},
        };
      }

      if (item.sourceType === "takeuforward") {
        const cachedHasError =
          (typeof cached?.metadata?.aiNote === "string" &&
            cached.metadata.aiNote.includes("Gemini lookup error")) ||
          (typeof cached?.gfgUrl === "string" && cached.gfgUrl.includes("geeksforgeeks.org/explore"));
        if (
          cached &&
          cached.leetcodeUrl &&
          cached.gfgUrl &&
          cached.difficulty &&
          (!geminiActive || (cached.metadata?.aiNote && !cachedHasError))
        ) {
          return {
            ...cached,
            topic: item.topic,
            sourceType: "takeuforward",
            sourceUrl: item.canonicalUrl,
            tufUrl: item.canonicalUrl,
            linkChoice: cached.linkChoice === "original" ? "original" : "matched",
            resolvedVia: "local-cache",
          };
        }

        const aiResult = useAi
          ? tufBatchMap.get(item.canonicalUrl) ||
            (await resolveTakeUForwardWithGemini({
              url: item.canonicalUrl,
              slug: item.slug,
              hintTitle: item.hintTitle,
              topic: item.topic,
              apiKeyOverride: geminiKey,
              batchState,
            }))
          : {
              title: item.hintTitle || titleFromSlug(item.slug),
              difficulty: null,
              topic: item.topic,
              leetcodeTitle: null,
              leetcodeUrl: null,
              leetcodeTags: [],
              matchConfidence: null,
              gfgTitle: null,
              gfgUrl: null,
              note: "AI lookup disabled.",
              resolvedVia: "ai-disabled",
            };

        const slug = slugify(aiResult.title || item.slug || item.hintTitle);
        return {
          id: slug || `tuf-${Date.now()}-${index}`,
          title: aiResult.title,
          slug,
          topic: item.topic || "Imported",
          difficulty: item.hintDifficulty || aiResult.difficulty,
          sourceType: "takeuforward",
          sourceUrl: item.canonicalUrl,
          leetcodeUrl: aiResult.leetcodeUrl,
          gfgUrl: aiResult.gfgUrl,
          tufUrl: item.canonicalUrl,
          linkChoice: aiResult.leetcodeUrl ? "matched" : "original",
          resolvedVia: aiResult.resolvedVia,
          metadata: {
            leetcodeTitle: aiResult.leetcodeTitle,
            leetcodeTags: aiResult.leetcodeTags || [],
            matchConfidence: aiResult.matchConfidence || null,
            gfgTitle: aiResult.gfgTitle,
            aiNote: aiResult.note,
          },
        };
      }

      const fetchedTitle =
        cached?.title || (useAi ? await fetchPageTitle(item.canonicalUrl) : null);
      const title = fetchedTitle || item.hintTitle;
      const slug = item.slug || slugify(title);
      if (useAi && (!cached?.leetcodeUrl || !cached?.difficulty)) {
        const aiResult = await resolveTakeUForwardWithGemini({
          url: item.canonicalUrl,
          slug,
          hintTitle: title,
          topic: item.topic,
          apiKeyOverride: geminiKey,
          batchState,
        });
        return {
          id: cached?.id || slugify(aiResult.title || slug) || `ext-${Date.now()}-${index}`,
          title: aiResult.title || title,
          slug: slugify(aiResult.title || slug) || slug,
          topic: item.topic || "Imported",
          difficulty: item.hintDifficulty || aiResult.difficulty || cached?.difficulty || null,
          sourceType: item.sourceType,
          sourceUrl: item.canonicalUrl,
          leetcodeUrl: aiResult.leetcodeUrl || cached?.leetcodeUrl || null,
          gfgUrl: item.sourceType === "gfg" ? item.canonicalUrl : aiResult.gfgUrl || cached?.gfgUrl || null,
          tufUrl: null,
          linkChoice: aiResult.leetcodeUrl ? "matched" : "original",
          resolvedVia: aiResult.resolvedVia,
          metadata: {
            ...(cached?.metadata || {}),
            leetcodeTitle: aiResult.leetcodeTitle,
            leetcodeTags: aiResult.leetcodeTags || [],
            matchConfidence: aiResult.matchConfidence || null,
            gfgTitle: aiResult.gfgTitle,
            aiNote: aiResult.note,
          },
        };
      }

      const gfgInfo =
        useAi && item.sourceType === "gfg" && !cached?.difficulty && !item.hintDifficulty
          ? await searchGfgProblem(title)
          : null;
      return {
        id: cached?.id || slug || `ext-${Date.now()}-${index}`,
        title: gfgInfo?.title || title,
        slug,
        topic: item.topic || "Imported",
        difficulty: item.hintDifficulty || cached?.difficulty || gfgInfo?.difficulty || null,
        sourceType: item.sourceType,
        sourceUrl: item.canonicalUrl,
        leetcodeUrl: cached?.leetcodeUrl || null,
        gfgUrl: item.sourceType === "gfg" ? item.canonicalUrl : cached?.gfgUrl || null,
        tufUrl: null,
        linkChoice: cached?.linkChoice || (cached?.leetcodeUrl ? "matched" : "original"),
        resolvedVia: cached ? "local-cache" : fetchedTitle ? "page-title" : "slug-fallback",
        metadata: cached?.metadata || {},
      };
    });

    const usedIds = new Set();
    for (const item of resolved) {
      if (!item) continue;
      const baseId = item.id || slugify(item.title) || "problem";
      let uniqueId = baseId;
      let suffix = 2;
      while (usedIds.has(uniqueId)) uniqueId = `${baseId}-${suffix++}`;
      item.id = uniqueId;
      usedIds.add(uniqueId);
    }

    store.cacheExtractedItems(resolved);
    return { items: resolved, geminiConfigured: geminiActive };
  });

  ipcMain.handle(
    "sheets:tuf-similar",
    async (_event, { url, title, topic, sheetId, problemId, linkChoice, geminiKey } = {}) => {
      const targetUrl = String(url || "").trim();
      const targetTitle = String(title || "").trim();
      if (!targetUrl && !targetTitle) {
        throw new Error("url or title is required");
      }
      const slug = slugify(targetTitle || targetUrl);
      const aiResult = await resolveTakeUForwardWithGemini({
        url: targetUrl,
        slug,
        hintTitle: targetTitle,
        topic: topic || "Imported",
        apiKeyOverride: geminiKey,
      });

      if (sheetId && problemId) {
        store.patchProblem(sheetId, problemId, {
          leetcodeUrl: aiResult.leetcodeUrl,
          gfgUrl: aiResult.gfgUrl,
          difficulty: aiResult.difficulty,
          linkChoice: linkChoice === "original" ? "original" : "matched",
          metadata: {
            leetcodeTitle: aiResult.leetcodeTitle,
            leetcodeTags: aiResult.leetcodeTags || [],
            matchConfidence: aiResult.matchConfidence || null,
            gfgTitle: aiResult.gfgTitle,
            aiNote: aiResult.note,
          },
        });
      }

      return {
        result: aiResult,
        geminiConfigured: isGeminiConfigured(geminiKey),
      };
    },
  );

  ipcMain.handle("sheets:bulk-assign", async (_event, payload = {}) => {
    const res = store.bulkAssign(payload);
    return {
      createdSheetId: res.createdSheetId,
      targetSheetIds: res.targetSheetIds,
      addedCount: res.insertedCount,
      sheets: store.getSheets(),
    };
  });

  ipcMain.handle("sheets:patch-problem", async (_event, { sheetId, problemId, patch } = {}) => {
    const updated = store.patchProblem(sheetId, problemId, patch || {});
    return { problem: updated };
  });

  ipcMain.handle("sheets:reorder", async (_event, { sheetId, orderedProblemIds } = {}) => ({
    ok: store.reorderProblems(sheetId, orderedProblemIds),
  }));

  ipcMain.handle("sheets:reset", async (_event, { sheetId } = {}) => ({
    ok: store.resetSheet(sheetId),
  }));

  ipcMain.handle("sheets:delete-problem", async (_event, { sheetId, problemId } = {}) => ({
    ok: store.deleteProblem(sheetId, problemId),
  }));

  ipcMain.handle("sheets:delete-section", async (_event, { sheetId, topicName } = {}) => ({
    ok: store.deleteSection(sheetId, topicName),
  }));

  ipcMain.handle("sheets:delete", async (_event, { sheetId } = {}) => ({
    ok: store.deleteSheet(sheetId),
  }));

  ipcMain.handle("sheets:redistribute", async (_event, { sheetId, sectionTopic } = {}) => {
    const sheets = store.getSheets();
    const sheet = sheets.find((s) => s.id === sheetId);
    if (!sheet) throw new Error("Sheet not found");
    const targetProblems = sectionTopic
      ? (sheet.problems || []).filter((p) => p.topic === sectionTopic)
      : sheet.problems || [];
    let updatedCount = 0;
    for (const p of targetProblems) {
      const nextTopic = await resolveRedistributedTopic(p, {
        divideSection: sectionTopic || null,
      });
      if (nextTopic && nextTopic !== p.topic) {
        store.patchProblem(sheetId, p.id, { topic: nextTopic });
        updatedCount++;
      }
    }
    return { updatedCount, sheets: store.getSheets() };
  });

  ipcMain.handle("topics:redistribute", async (_event, { problems = [], sectionTopic } = {}) => {
    const updatedProblems = [];
    for (const p of problems) {
      const nextTopic = await resolveRedistributedTopic(p, {
        divideSection: sectionTopic || null,
      });
      updatedProblems.push(nextTopic && nextTopic !== p.topic ? { ...p, topic: nextTopic } : p);
    }
    return { problems: updatedProblems };
  });

  ipcMain.handle(
    "sheets:find-gfg",
    async (_event, { sheetId, problemId, title, url, topic, difficulty } = {}) => {
      const result = await findGfgCounterpartForTuf({
        url,
        title,
        currentTopic: topic,
        currentDifficulty: difficulty,
      });
      if (result?.gfgUrl && sheetId && problemId) {
        store.patchProblem(sheetId, problemId, {
          gfgUrl: result.gfgUrl,
          url: result.gfgUrl,
          sourceUrl: result.gfgUrl,
          tufUrl: null,
          leetcodeUrl: null,
          linkChoice: "matched",
          metadata: { gfgTitle: result.gfgTitle || result.title },
        });
      }
      return { result };
    },
  );

  ipcMain.handle("profiles:list", async () => {
    const profiles = store.getProfiles();
    return { profiles, aggregate: aggregateProfileStats(profiles) };
  });

  ipcMain.handle("profiles:add", async (_event, { platform, username, label } = {}) => {
    const stats = await fetchProfileForPlatform(platform, username);
    store.upsertProfile({ platform, username, label: label || "", stats, lastSyncedAt: Date.now() });
    const profiles = store.getProfiles();
    return { profiles, aggregate: aggregateProfileStats(profiles) };
  });

  ipcMain.handle("profiles:sync-all", async () => {
    const existing = store.getProfiles();
    const synced = [];
    for (const prof of existing) {
      try {
        const fresh = await fetchProfileForPlatform(prof.platform, prof.username);
        synced.push({ ...prof, stats: fresh, lastSyncedAt: Date.now() });
      } catch {
        synced.push(prof);
      }
    }
    store.replaceProfiles(synced);
    return { profiles: synced, aggregate: aggregateProfileStats(synced) };
  });

  ipcMain.handle("profiles:delete", async (_event, { id } = {}) => {
    store.deleteProfile(id);
    const profiles = store.getProfiles();
    return { profiles, aggregate: aggregateProfileStats(profiles) };
  });

  ipcMain.handle("profiles:sync-single", async (_event, { platform, username } = {}) => {
    const stats = await fetchProfileForPlatform(platform, username);
    return { stats };
  });

  ipcMain.handle("data:export-sheet", async (_event, { sheetId } = {}) => {
    const exported = store.exportSheet(sheetId);
    const slug = slugify(exported.sheet.name) || "sheet";
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: `Export Sheet: ${exported.sheet.name}`,
      defaultPath: `${appConfig.appSlug}-${slug}.json`,
      filters: [{ name: "JSON Sheet", extensions: ["json"] }],
    });
    if (canceled || !filePath) return { canceled: true };
    fs.writeFileSync(filePath, JSON.stringify(exported, null, 2), "utf8");
    return { canceled: false, filePath };
  });

  ipcMain.handle("data:export-json", async () => {
    const backup = store.exportBackup();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: `Export ${appConfig.appName} Data`,
      defaultPath: `${appConfig.exportFilePrefix}-${dateStamp}.json`,
      filters: [{ name: "JSON Backup", extensions: ["json"] }],
    });
    if (canceled || !filePath) return { canceled: true };
    fs.writeFileSync(filePath, JSON.stringify(backup, null, 2), "utf8");
    return { canceled: false, filePath };
  });

  ipcMain.handle("data:import-json", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: `Import ${appConfig.appName} Backup`,
      properties: ["openFile"],
      filters: [{ name: "JSON Backup", extensions: ["json"] }],
    });
    if (canceled || !filePaths?.[0]) return { canceled: true };
    const raw = fs.readFileSync(filePaths[0], "utf8");
    const parsed = JSON.parse(raw);
    const restored = store.importBackup(parsed);
    return { canceled: false, filePath: filePaths[0], sheetsCount: restored.sheets.length };
  });

  // WebContentsView in-app browser preview
  ipcMain.handle("preview:open", async (_event, { url, bounds } = {}) => {
    if (!mainWindow || mainWindow.isDestroyed() || !url) return { ok: false };
    closePreviewView();

    previewView = new WebContentsView({
      webPreferences: {
        partition: "persist:preview",
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    mainWindow.contentView.addChildView(previewView);
    previewView.setBounds(normalizeBounds(bounds));

    previewView.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
      if (nextUrl) void shell.openExternal(nextUrl);
      return { action: "deny" };
    });

    previewView.webContents.on("did-start-loading", () => {
      sendPreviewEvent({ type: "loading", loading: true });
    });
    previewView.webContents.on("did-stop-loading", () => {
      sendPreviewEvent({ type: "loading", loading: false });
    });
    previewView.webContents.on("did-fail-load", (_e, errorCode, errorDescription) => {
      if (errorCode === -3) return; // Ignore aborted navigations
      sendPreviewEvent({ type: "error", message: errorDescription || "Failed to load page" });
    });
    previewView.webContents.on("page-title-updated", (_e, pageTitle) => {
      sendPreviewEvent({ type: "title", title: pageTitle });
    });
    previewView.webContents.on("did-navigate", (_e, navigatedUrl) => {
      sendPreviewEvent({ type: "navigated", url: navigatedUrl });
    });
    previewView.webContents.on("before-input-event", (_e, input) => {
      if (input.type === "keyDown" && input.key === "Escape") {
        sendPreviewEvent({ type: "escape" });
      }
    });

    void previewView.webContents.loadURL(url);
    return { ok: true };
  });

  ipcMain.handle("preview:resize", async (_event, bounds) => {
    if (previewView && bounds) {
      previewView.setBounds(normalizeBounds(bounds));
    }
    return { ok: true };
  });

  ipcMain.handle("preview:close", async () => {
    closePreviewView();
    return { ok: true };
  });

  ipcMain.handle("preview:open-external", async (_event, { url } = {}) => {
    if (url) await shell.openExternal(url);
    return { ok: true };
  });
}

app.whenReady().then(() => {
  app.setName(appConfig.appName);
  store = createStore(app.getPath("userData"));
  registerIpcHandlers();
  bridgeServer = startBridgeServer({
    store,
    onSheetsUpdated: (sheets) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("sheets:updated", { sheets });
      }
    },
  });
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  closePreviewView();
  if (bridgeServer) {
    bridgeServer.close();
    bridgeServer = null;
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});
