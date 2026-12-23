const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sheetStreakApi", {
  health: (geminiKey) => ipcRenderer.invoke("app:health", { geminiKey }),
  getSheets: () => ipcRenderer.invoke("sheets:get"),
  syncBuiltins: (sheets) => ipcRenderer.invoke("sheets:sync-builtins", { sheets }),
  extractLinks: (payload) => ipcRenderer.invoke("sheets:extract", payload),
  findSimilarForTuf: (payload) => ipcRenderer.invoke("sheets:tuf-similar", payload),
  bulkAssign: (payload) => ipcRenderer.invoke("sheets:bulk-assign", payload),
  patchProblem: (sheetId, problemId, patch) =>
    ipcRenderer.invoke("sheets:patch-problem", { sheetId, problemId, patch }),
  reorderProblems: (sheetId, orderedProblemIds) =>
    ipcRenderer.invoke("sheets:reorder", { sheetId, orderedProblemIds }),
  resetSheet: (sheetId) => ipcRenderer.invoke("sheets:reset", { sheetId }),
  deleteProblem: (sheetId, problemId) =>
    ipcRenderer.invoke("sheets:delete-problem", { sheetId, problemId }),
  deleteSection: (sheetId, topicName) =>
    ipcRenderer.invoke("sheets:delete-section", { sheetId, topicName }),
  deleteSheet: (sheetId) => ipcRenderer.invoke("sheets:delete", { sheetId }),
  redistributeSheet: (payload) => ipcRenderer.invoke("sheets:redistribute", payload),
  redistributeTopics: (payload) => ipcRenderer.invoke("topics:redistribute", payload),
  findGfgForProblem: (payload) => ipcRenderer.invoke("sheets:find-gfg", payload),

  getProfiles: () => ipcRenderer.invoke("profiles:list"),
  addProfile: (payload) => ipcRenderer.invoke("profiles:add", payload),
  syncAllProfiles: () => ipcRenderer.invoke("profiles:sync-all"),
  deleteProfile: (id) => ipcRenderer.invoke("profiles:delete", { id }),
  syncSingleProfile: (payload) => ipcRenderer.invoke("profiles:sync-single", payload),

  exportSheetJson: (sheetId) => ipcRenderer.invoke("data:export-sheet", { sheetId }),
  exportJson: () => ipcRenderer.invoke("data:export-json"),
  importJson: () => ipcRenderer.invoke("data:import-json"),
  syncSheetsFolder: () => ipcRenderer.invoke("sheets:sync-folder"),
  openSheetsFolder: () => ipcRenderer.invoke("sheets:open-folder"),

  previewOpen: (payload) => ipcRenderer.invoke("preview:open", payload),
  previewResize: (bounds) => ipcRenderer.invoke("preview:resize", bounds),
  previewClose: () => ipcRenderer.invoke("preview:close"),
  previewOpenExternal: (url) => ipcRenderer.invoke("preview:open-external", { url }),
  onPreviewEvent: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("preview:event", listener);
    return () => ipcRenderer.removeListener("preview:event", listener);
  },
  onSheetsUpdated: (callback) => {
    const listener = (_event, data) => callback(data?.sheets || []);
    ipcRenderer.on("sheets:updated", listener);
    return () => ipcRenderer.removeListener("sheets:updated", listener);
  },
});
