import appConfig from "@app-config";
import type { Difficulty, Problem, ProblemMetadata, Sheet } from "./sheets";

const GEMINI_KEY_STORAGE = appConfig.geminiKeyStorageName;

export function getStoredGeminiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(GEMINI_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

export function setStoredGeminiKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed = key.trim();
    if (trimmed) window.localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    else window.localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // ignore storage failures
  }
}

export type BackendProblem = Problem & {
  done?: boolean;
  doneAt?: number;
  starred?: boolean;
};

export type BackendSheet = Omit<Sheet, "problems"> & {
  problems: BackendProblem[];
};

export type ExtractedProblem = {
  id: string;
  title: string;
  slug: string;
  topic: string;
  difficulty: Difficulty | null;
  sourceType: "leetcode" | "takeuforward" | "gfg" | "other";
  sourceUrl: string;
  leetcodeUrl: string | null;
  gfgUrl: string | null;
  tufUrl: string | null;
  linkChoice?: "matched" | "original";
  resolvedVia: string;
  metadata?: ProblemMetadata;
};

export type SimilarTufResult = {
  title: string;
  difficulty: Difficulty | null;
  topic: string;
  leetcodeTitle: string | null;
  leetcodeUrl: string | null;
  leetcodeTags?: string[];
  matchConfidence?: "exact" | "close" | "related" | null;
  gfgTitle: string | null;
  gfgUrl: string | null;
  note: string | null;
  resolvedVia: string;
};

export interface LeetCodeProfileStats {
  username: string;
  error?: string;
  solved?: {
    total: number;
    easy: number;
    medium: number;
    hard: number;
  };
  streak?: number;
  totalActiveDays?: number;
  todayCount?: number;
  last7Days?: Array<{ key: string; label: string; count: number }>;
  recentAccepted?: Array<{ title: string; slug: string; timestamp: number }>;
}

export interface GfgProfileStats {
  username: string;
  error?: string;
  solved?: {
    total: number;
    easy: number;
    medium: number;
    hard: number;
  };
  codingScore?: number;
  streak?: number;
  solvedSlugs?: string[];
}

export interface ProfileSyncResponse {
  leetcode: LeetCodeProfileStats | null;
  gfg: GfgProfileStats | null;
  fetchedAt: number;
}

export type CodingPlatform = "leetcode" | "gfg" | "codeforces" | "codechef";

export interface LinkedProfile {
  id: number;
  platform: CodingPlatform;
  username: string;
  label: string;
  stats: {
    username?: string;
    error?: string;
    solved?: { total: number; easy: number; medium: number; hard: number };
    streak?: number;
    todayCount?: number;
    codingScore?: number;
  };
  lastSyncedAt: number | null;
}

export interface AggregatedProfileStats {
  totalSolved: number;
  easy: number;
  medium: number;
  hard: number;
  streak: number;
  todayCount: number;
  last7Days: Array<{ key: string; label: string; count: number }>;
  byPlatform: Record<CodingPlatform, { count: number; solved: number }>;
  recentAccepted: Array<{ title: string; slug: string; timestamp: number }>;
  solvedSlugs: string[];
}

export interface LinkedProfilesResponse {
  profiles: LinkedProfile[];
  aggregate: AggregatedProfileStats;
}

export interface FindGfgCounterpartResult {
  title: string;
  gfgUrl: string | null;
  gfgTitle: string | null;
  difficulty: Difficulty | null;
  topic: string;
  tags: string[];
}

export type PreviewBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PreviewEvent =
  | { type: "loading"; loading: boolean }
  | { type: "error"; message: string }
  | { type: "title"; title: string }
  | { type: "navigated"; url: string }
  | { type: "escape" };

export interface DesktopBridge {
  health: (geminiKey?: string) => Promise<{
    ok: boolean;
    storagePath?: string;
    geminiConfigured: boolean;
  }>;
  getSheets: () => Promise<{ sheets: BackendSheet[] }>;
  syncBuiltins: (sheets: Sheet[]) => Promise<{ sheets: BackendSheet[] }>;
  extractLinks: (payload: {
    text: string;
    useAi?: boolean;
    geminiKey?: string;
  }) => Promise<{ items: ExtractedProblem[]; geminiConfigured: boolean }>;
  findSimilarForTuf: (payload: {
    url?: string;
    title?: string;
    topic?: string;
    sheetId?: string;
    problemId?: string;
    linkChoice?: "matched" | "original";
    geminiKey?: string;
  }) => Promise<{ result: SimilarTufResult; geminiConfigured: boolean }>;
  bulkAssign: (payload: {
    newSheetName?: string | undefined;
    newSheetTagline?: string | undefined;
    targetSheetIds?: string[] | undefined;
    problems: Array<ExtractedProblem | Problem>;
    replaceExisting?: boolean | undefined;
  }) => Promise<{
    createdSheetId: string | null;
    targetSheetIds: string[];
    addedCount: number;
    sheets: BackendSheet[];
  }>;
  patchProblem: (
    sheetId: string,
    problemId: string,
    patch: Record<string, unknown>,
  ) => Promise<{ problem: BackendProblem | null }>;
  reorderProblems: (sheetId: string, orderedProblemIds: string[]) => Promise<{ ok: boolean }>;
  resetSheet: (sheetId: string) => Promise<{ ok: boolean }>;
  deleteProblem: (sheetId: string, problemId: string) => Promise<{ ok: boolean }>;
  deleteSection: (sheetId: string, topicName: string) => Promise<{ ok: boolean }>;
  deleteSheet: (sheetId: string) => Promise<{ ok: boolean }>;
  redistributeSheet: (payload: {
    sheetId: string;
    sectionTopic?: string;
    geminiKey?: string;
  }) => Promise<{ updatedCount: number; sheets: BackendSheet[] }>;
  redistributeTopics: (payload: {
    problems: Problem[];
    sectionTopic?: string;
    geminiKey?: string;
  }) => Promise<{ problems: Problem[] }>;
  findGfgForProblem: (payload: {
    sheetId?: string;
    problemId?: string;
    url?: string;
    title: string;
    topic?: string;
    difficulty?: Difficulty | null;
  }) => Promise<{ result: FindGfgCounterpartResult }>;
  getProfiles: () => Promise<LinkedProfilesResponse>;
  addProfile: (payload: {
    platform: CodingPlatform;
    username: string;
    label?: string;
  }) => Promise<LinkedProfilesResponse>;
  syncAllProfiles: () => Promise<LinkedProfilesResponse>;
  deleteProfile: (id: number) => Promise<LinkedProfilesResponse>;
  syncSingleProfile: (payload: {
    platform: CodingPlatform;
    username: string;
  }) => Promise<{ stats: Record<string, unknown> }>;
  exportSheetJson: (sheetId: string) => Promise<{ canceled: boolean; filePath?: string }>;
  exportJson: () => Promise<{ canceled: boolean; filePath?: string }>;
  importJson: () => Promise<{ canceled: boolean; filePath?: string; sheetsCount?: number }>;
  syncSheetsFolder: () => Promise<{
    folderPath?: string;
    foundCount: number;
    syncedCount: number;
    sheets: BackendSheet[];
  }>;
  openSheetsFolder: () => Promise<{ folderPath?: string }>;
  previewOpen: (payload: { url: string; bounds: PreviewBounds }) => Promise<{ ok: boolean }>;
  previewResize: (bounds: PreviewBounds) => Promise<{ ok: boolean }>;
  previewClose: () => Promise<{ ok: boolean }>;
  previewOpenExternal: (url: string) => Promise<{ ok: boolean }>;
  onPreviewEvent: (cb: (event: PreviewEvent) => void) => () => void;
  onSheetsUpdated?: (cb: (sheets: BackendSheet[]) => void) => () => void;
}

declare global {
  interface Window {
    sheetStreakApi?: DesktopBridge;
  }
}

function bridge(): DesktopBridge {
  if (typeof window === "undefined" || !window.sheetStreakApi) {
    throw new Error("Electron desktop bridge is unavailable.");
  }
  return window.sheetStreakApi;
}

export function isDesktopBridgeAvailable(): boolean {
  return typeof window !== "undefined" && Boolean(window.sheetStreakApi);
}

export async function checkApiHealth() {
  return bridge().health(getStoredGeminiKey());
}

export async function syncBuiltInSheets(sheets: Sheet[]): Promise<BackendSheet[]> {
  const res = await bridge().syncBuiltins(sheets);
  return res.sheets;
}

export async function fetchSheetsFromApi(): Promise<BackendSheet[]> {
  const res = await bridge().getSheets();
  return res.sheets;
}

export async function extractLinksFromApi(
  text: string,
  useAi = true,
): Promise<{ items: ExtractedProblem[]; geminiConfigured: boolean }> {
  return bridge().extractLinks({
    text,
    useAi,
    geminiKey: getStoredGeminiKey(),
  });
}

export async function findSimilarForTufInApi(payload: {
  url?: string | undefined;
  title?: string | undefined;
  topic?: string | undefined;
  problemId?: string | undefined;
  linkChoice?: "matched" | "original" | undefined;
  sheetId?: string | undefined;
}): Promise<{ result: SimilarTufResult; geminiConfigured: boolean }> {
  return bridge().findSimilarForTuf({
    ...(payload.url ? { url: payload.url } : {}),
    ...(payload.title ? { title: payload.title } : {}),
    ...(payload.topic ? { topic: payload.topic } : {}),
    ...(payload.sheetId ? { sheetId: payload.sheetId } : {}),
    ...(payload.problemId ? { problemId: payload.problemId } : {}),
    ...(payload.linkChoice ? { linkChoice: payload.linkChoice } : {}),
    geminiKey: getStoredGeminiKey(),
  });
}

export async function bulkAssignToApi(payload: {
  newSheetName?: string | undefined;
  newSheetTagline?: string | undefined;
  targetSheetIds?: string[] | undefined;
  problems: Array<ExtractedProblem | Problem>;
  replaceExisting?: boolean | undefined;
}): Promise<{
  createdSheetId: string | null;
  targetSheetIds: string[];
  addedCount: number;
  sheets: BackendSheet[];
}> {
  return bridge().bulkAssign(payload);
}

export async function patchProblemStateInApi(
  sheetId: string,
  problemId: string,
  patch: {
    done?: boolean;
    starred?: boolean;
    notes?: string;
    sheetNotes?: string;
    topic?: string;
    difficulty?: Difficulty | null;
    title?: string;
    linkChoice?: "matched" | "original";
  },
): Promise<void> {
  await bridge().patchProblem(sheetId, problemId, patch);
}

export async function reorderSheetProblemsInApi(
  sheetId: string,
  orderedProblemIds: string[],
): Promise<void> {
  await bridge().reorderProblems(sheetId, orderedProblemIds);
}

export async function resetSheetInApi(sheetId: string): Promise<void> {
  await bridge().resetSheet(sheetId);
}

export async function deleteSheetInApi(sheetId: string): Promise<void> {
  await bridge().deleteSheet(sheetId);
}

export async function deleteProblemFromSheetInApi(
  sheetId: string,
  problemId: string,
): Promise<void> {
  await bridge().deleteProblem(sheetId, problemId);
}

export async function deleteSectionFromSheetInApi(
  sheetId: string,
  topicName: string,
): Promise<void> {
  await bridge().deleteSection(sheetId, topicName);
}

export async function fetchLinkedProfilesFromApi(): Promise<LinkedProfilesResponse> {
  return bridge().getProfiles();
}

export async function addLinkedProfileInApi(payload: {
  platform: CodingPlatform;
  username: string;
  label?: string;
}): Promise<LinkedProfilesResponse> {
  return bridge().addProfile(payload);
}

export async function syncAllLinkedProfilesInApi(): Promise<LinkedProfilesResponse> {
  return bridge().syncAllProfiles();
}

export async function deleteLinkedProfileInApi(id: number): Promise<LinkedProfilesResponse> {
  return bridge().deleteProfile(id);
}

export async function syncProfilesFromApi(payload: {
  leetcodeUsername?: string;
  gfgUsername?: string;
}): Promise<ProfileSyncResponse> {
  const lcName = payload.leetcodeUsername?.trim();
  const gfgName = payload.gfgUsername?.trim();
  let leetcode: LeetCodeProfileStats | null = null;
  let gfg: GfgProfileStats | null = null;

  if (lcName) {
    try {
      const res = await bridge().syncSingleProfile({ platform: "leetcode", username: lcName });
      const s = res.stats as Partial<LeetCodeProfileStats>;
      leetcode = {
        username: lcName,
        ...(s.solved ? { solved: s.solved } : {}),
        ...(typeof s.streak === "number" ? { streak: s.streak } : {}),
        ...(typeof s.todayCount === "number" ? { todayCount: s.todayCount } : {}),
        ...(Array.isArray(s.last7Days) ? { last7Days: s.last7Days } : {}),
        ...(Array.isArray(s.recentAccepted) ? { recentAccepted: s.recentAccepted } : {}),
      };
    } catch (err) {
      leetcode = {
        username: lcName,
        error: err instanceof Error ? err.message : "Failed to sync LeetCode",
      };
    }
  }

  if (gfgName) {
    try {
      const res = await bridge().syncSingleProfile({ platform: "gfg", username: gfgName });
      const s = res.stats as Partial<GfgProfileStats>;
      gfg = {
        username: gfgName,
        ...(s.solved ? { solved: s.solved } : {}),
        ...(typeof s.streak === "number" ? { streak: s.streak } : {}),
        ...(Array.isArray(s.solvedSlugs) ? { solvedSlugs: s.solvedSlugs } : {}),
      };
    } catch (err) {
      gfg = {
        username: gfgName,
        error: err instanceof Error ? err.message : "Failed to sync GFG",
      };
    }
  }

  return { leetcode, gfg, fetchedAt: Date.now() };
}

export async function redistributeSheetTopicsInApi(
  sheetId: string,
  sectionTopic?: string,
): Promise<{ updatedCount: number; sheets: BackendSheet[] }> {
  return bridge().redistributeSheet({
    sheetId,
    ...(sectionTopic ? { sectionTopic } : {}),
    geminiKey: getStoredGeminiKey(),
  });
}

export async function redistributeLocalProblemsInApi(
  problems: Problem[],
  sectionTopic?: string,
): Promise<{ problems: Problem[] }> {
  return bridge().redistributeTopics({
    problems,
    ...(sectionTopic ? { sectionTopic } : {}),
    geminiKey: getStoredGeminiKey(),
  });
}

export async function findGfgForSheetProblemInApi(
  sheetId: string,
  problemId: string,
  payload: {
    url?: string;
    title: string;
    topic?: string;
    difficulty?: Difficulty | null;
  },
): Promise<{ result: FindGfgCounterpartResult }> {
  return bridge().findGfgForProblem({
    sheetId,
    problemId,
    ...payload,
  });
}

export async function exportSheetJsonInApi(
  sheetId: string,
): Promise<{ canceled: boolean; filePath?: string }> {
  return bridge().exportSheetJson(sheetId);
}

export async function exportJsonBackupInApi(): Promise<{ canceled: boolean; filePath?: string }> {
  return bridge().exportJson();
}

export async function importJsonBackupInApi(): Promise<{
  canceled: boolean;
  filePath?: string;
  sheetsCount?: number;
}> {
  return bridge().importJson();
}

export async function syncSheetsFolderInApi() {
  return bridge().syncSheetsFolder();
}

export async function openSheetsFolderInApi() {
  return bridge().openSheetsFolder();
}
