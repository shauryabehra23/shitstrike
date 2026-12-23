"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import appConfig from "@app-config";
import {
  addLinkedProfileInApi,
  bulkAssignToApi,
  checkApiHealth,
  deleteLinkedProfileInApi,
  deleteProblemFromSheetInApi,
  deleteSectionFromSheetInApi,
  deleteSheetInApi,
  exportJsonBackupInApi,
  exportSheetJsonInApi,
  fetchLinkedProfilesFromApi,
  fetchSheetsFromApi,
  findGfgForSheetProblemInApi,
  findSimilarForTufInApi,
  importJsonBackupInApi,
  openSheetsFolderInApi,
  patchProblemStateInApi,
  redistributeLocalProblemsInApi,
  redistributeSheetTopicsInApi,
  reorderSheetProblemsInApi,
  resetSheetInApi,
  syncAllLinkedProfilesInApi,
  syncBuiltInSheets,
  syncProfilesFromApi,
  syncSheetsFolderInApi,
  type AggregatedProfileStats,
  type BackendSheet,
  type CodingPlatform,
  type ExtractedProblem,
  type FindGfgCounterpartResult,
  type LinkedProfile,
  type ProfileSyncResponse,
  type SimilarTufResult,
} from "@/lib/api";
import { BUILT_IN_SHEETS, slugify, type Difficulty, type Problem, type Sheet } from "@/lib/sheets";
import { EMPTY_STATE, parseCustomProblems, problemKey, type TrackerState } from "@/lib/tracker";

const STORAGE_KEY = `${appConfig.appSlug}:v1`;

type BulkAssignPayload = {
  newSheetName?: string | undefined;
  newSheetTagline?: string | undefined;
  newSheetKind?: "DSA" | "SQL" | "Custom" | undefined;
  targetSheetIds?: string[] | undefined;
  problems: (ExtractedProblem | Problem)[];
  replaceExisting?: boolean | undefined;
};

type BulkAssignResult = {
  createdSheetId: string | null;
  targetSheetIds: string[];
  addedCount: number;
};

type TrackerContext = {
  ready: boolean;
  now: number;
  state: TrackerState;
  sheets: Sheet[];
  backendConnected: boolean;
  geminiConfigured: boolean;
  refreshBackendStatus: () => Promise<void>;
  exportSheetJson: (sheetId: string) => Promise<{ canceled: boolean; filePath?: string }>;
  exportJsonBackup: () => Promise<{ canceled: boolean; filePath?: string }>;
  importJsonBackup: () => Promise<{ canceled: boolean; filePath?: string; sheetsCount?: number }>;
  syncSheetsFolder: () => Promise<{ folderPath?: string; foundCount: number; syncedCount: number }>;
  openSheetsFolder: () => Promise<{ folderPath?: string }>;
  toggleDone: (sheetId: string, problemId: string) => void;
  toggleStar: (sheetId: string, problemId: string) => void;
  resetSheet: (sheetId: string) => void;
  addSheet: (name: string, problemsText: string) => Promise<string | null>;
  removeSheet: (sheetId: string) => void;
  bulkAssignProblems: (payload: BulkAssignPayload) => Promise<BulkAssignResult>;
  enrichProblemWithAi: (sheetId: string, problem: Problem) => Promise<SimilarTufResult>;
  updateProblemNotes: (
    sheetId: string,
    problemId: string,
    payload: { notes?: string; sheetNotes?: string },
  ) => void;
  setProblemLinkChoice: (
    sheetId: string,
    problemId: string,
    linkChoice: "matched" | "original",
  ) => void;
  leetcodeUsername: string;
  gfgUsername: string;
  profileSync: ProfileSyncResponse | null;
  profileSyncing: boolean;
  syncProfiles: (handles?: {
    leetcodeUsername?: string;
    gfgUsername?: string;
  }) => Promise<{ synced: ProfileSyncResponse; autoMarked: number }>;
  linkedProfiles: LinkedProfile[];
  aggregatedStats: AggregatedProfileStats | null;
  addLinkedProfile: (payload: {
    platform: CodingPlatform;
    username: string;
    label?: string;
  }) => Promise<{ autoMarked: number }>;
  syncAllLinkedProfiles: () => Promise<{ autoMarked: number }>;
  removeLinkedProfile: (id: number) => Promise<void>;
  redistributeTopics: (sheetId: string, sectionTopic?: string) => Promise<number>;
  findGfgForProblem: (sheetId: string, problem: Problem) => Promise<FindGfgCounterpartResult>;
  moveSheetProblem: (
    sheetId: string,
    problemId: string,
    update: {
      topic?: string;
      difficulty?: Difficulty | null;
      beforeProblemId?: string | null;
    },
  ) => void;
  removeProblemFromSheet: (sheetId: string, problemId: string) => void;
  removeSectionFromSheet: (sheetId: string, topicName: string) => void;
  sheetTopics: Record<string, string[]>;
  addTopicToSheet: (sheetId: string, topicName: string) => void;
  removeTopicFromSheet: (sheetId: string, topicName: string) => void;
  addQuestionToSheet: (
    sheetId: string,
    input: { url: string; title?: string; topic: string; difficulty: Difficulty },
  ) => Promise<void>;
};

const Ctx = createContext<TrackerContext | null>(null);

function normalizeExtractedToProblem(p: ExtractedProblem | Problem): Problem {
  const diff =
    p.difficulty === "Easy" || p.difficulty === "Medium" || p.difficulty === "Hard"
      ? p.difficulty
      : undefined;
  const linkChoice = p.linkChoice === "original" ? "original" : "matched";
  const primaryUrl =
    linkChoice === "original"
      ? p.sourceUrl ||
        p.tufUrl ||
        p.gfgUrl ||
        ("url" in p && p.url ? p.url : undefined) ||
        p.leetcodeUrl ||
        undefined
      : p.leetcodeUrl ||
        ("url" in p && p.url ? p.url : undefined) ||
        p.sourceUrl ||
        p.gfgUrl ||
        p.tufUrl ||
        undefined;

  return {
    id: p.id || slugify(p.title) || `problem-${Date.now()}`,
    title: p.title,
    topic: p.topic || "Imported",
    ...(diff ? { difficulty: diff } : {}),
    ...(primaryUrl ? { url: primaryUrl } : {}),
    ...(p.sourceUrl ? { sourceUrl: p.sourceUrl } : {}),
    ...(p.leetcodeUrl ? { leetcodeUrl: p.leetcodeUrl } : {}),
    ...(p.gfgUrl ? { gfgUrl: p.gfgUrl } : {}),
    ...(p.tufUrl ? { tufUrl: p.tufUrl } : {}),
    linkChoice,
    ...("notes" in p && typeof p.notes === "string" ? { notes: p.notes } : {}),
    ...("sheetNotes" in p && typeof p.sheetNotes === "string" ? { sheetNotes: p.sheetNotes } : {}),
    ...(p.metadata ? { metadata: p.metadata } : {}),
  };
}

export function TrackerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TrackerState>(EMPTY_STATE);
  const [serverSheets, setServerSheets] = useState<Sheet[] | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [leetcodeUsername, setLeetcodeUsername] = useState("");
  const [gfgUsername, setGfgUsername] = useState("");
  const [profileSync, setProfileSync] = useState<ProfileSyncResponse | null>(null);
  const [profileSyncing, setProfileSyncing] = useState(false);
  const [linkedProfiles, setLinkedProfiles] = useState<LinkedProfile[]>([]);
  const [aggregatedStats, setAggregatedStats] = useState<AggregatedProfileStats | null>(null);
  const [sheetTopics, setSheetTopics] = useState<Record<string, string[]>>({});
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(0);

  const hydrateFromBackendSheets = useCallback((apiSheets: BackendSheet[]) => {
    const done: Record<string, number> = {};
    const starred: Record<string, boolean> = {};
    const notes: Record<string, string> = {};
    const sheetNotes: Record<string, string> = {};
    const normalizedSheets: Sheet[] = apiSheets.map((s) => {
      const problems: Problem[] = s.problems.map((p) => {
        const key = problemKey(s.id, p.id);
        if (p.doneAt) done[key] = p.doneAt;
        if (p.starred) starred[key] = true;
        if (p.notes) notes[p.id] = p.notes;
        if (p.sheetNotes) sheetNotes[key] = p.sheetNotes;
        const { doneAt: _doneAt, starred: _starred, ...cleanProblem } = p;
        return cleanProblem;
      });
      return {
        id: s.id,
        name: s.name,
        tagline: s.tagline,
        kind: (s.kind === "DSA" || s.kind === "SQL" ? s.kind : "Custom") as Sheet["kind"],
        custom: Boolean(s.custom),
        problems,
      };
    });

    setServerSheets(normalizedSheets);
    setState((prev) => ({
      done: { ...prev.done, ...done },
      starred: { ...prev.starred, ...starred },
      notes: { ...(prev.notes ?? {}), ...notes },
      sheetNotes: { ...(prev.sheetNotes ?? {}), ...sheetNotes },
      custom: normalizedSheets.filter((s) => s.custom),
    }));
  }, []);

  const refreshBackendStatus = useCallback(async () => {
    try {
      const health = await checkApiHealth();
      setBackendConnected(Boolean(health.ok));
      setGeminiConfigured(Boolean(health.geminiConfigured));
    } catch {
      setBackendConnected(false);
    }
  }, []);

  const exportSheetJson = useCallback(async (sheetId: string) => {
    return exportSheetJsonInApi(sheetId);
  }, []);

  const exportJsonBackup = useCallback(async () => {
    return exportJsonBackupInApi();
  }, []);

  const importJsonBackup = useCallback(async () => {
    const res = await importJsonBackupInApi();
    if (!res.canceled) {
      const [allSheets, profRes] = await Promise.all([
        fetchSheetsFromApi(),
        fetchLinkedProfilesFromApi().catch(() => null),
      ]);
      hydrateFromBackendSheets(allSheets);
      if (profRes) {
        setLinkedProfiles(profRes.profiles);
        setAggregatedStats(profRes.aggregate);
      }
    }
    return res;
  }, [hydrateFromBackendSheets]);

  const syncSheetsFolder = useCallback(async () => {
    const res = await syncSheetsFolderInApi();
    hydrateFromBackendSheets(res.sheets);
    return {
      ...(res.folderPath ? { folderPath: res.folderPath } : {}),
      foundCount: res.foundCount,
      syncedCount: res.syncedCount,
    };
  }, [hydrateFromBackendSheets]);

  const openSheetsFolder = useCallback(async () => {
    return openSheetsFolderInApi();
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TrackerState>;
        setState({
          done: parsed.done ?? {},
          starred: parsed.starred ?? {},
          notes: parsed.notes ?? {},
          sheetNotes: parsed.sheetNotes ?? {},
          custom: parsed.custom ?? [],
        });
      }
    } catch {
      // unreadable saved data: start fresh
    }
    setNow(Date.now());
    setReady(true);
    try {
      const savedProfiles = localStorage.getItem("sheetstreak:profiles:v1");
      if (savedProfiles) {
        const parsed = JSON.parse(savedProfiles) as {
          leetcodeUsername?: string;
          gfgUsername?: string;
          profileSync?: ProfileSyncResponse | null;
        };
        if (parsed.leetcodeUsername) setLeetcodeUsername(parsed.leetcodeUsername);
        if (parsed.gfgUsername) setGfgUsername(parsed.gfgUsername);
        if (parsed.profileSync) setProfileSync(parsed.profileSync);
      }
      const savedTopics = localStorage.getItem("sheetstreak:topics:v1");
      if (savedTopics) {
        setSheetTopics(JSON.parse(savedTopics) as Record<string, string[]>);
      }
    } catch {
      // ignore storage parse errors
    }

    // Sync with Electron main-process local JSON store
    void (async () => {
      try {
        const health = await checkApiHealth();
        setBackendConnected(Boolean(health.ok));
        setGeminiConfigured(Boolean(health.geminiConfigured));
        if (health.ok) {
          const synced = await syncBuiltInSheets(BUILT_IN_SHEETS);
          hydrateFromBackendSheets(synced);
          fetchLinkedProfilesFromApi()
            .then((res) => {
              setLinkedProfiles(res.profiles);
              setAggregatedStats(res.aggregate);
            })
            .catch(() => {});
        }
      } catch {
        setBackendConnected(false);
      }
    })();
  }, [hydrateFromBackendSheets]);

  useEffect(() => {
    const unsubscribe = window.sheetStreakApi?.onSheetsUpdated?.((updatedSheets) => {
      if (Array.isArray(updatedSheets)) {
        hydrateFromBackendSheets(updatedSheets);
      }
    });
    return () => unsubscribe?.();
  }, [hydrateFromBackendSheets]);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // storage full or blocked: progress stays for this visit only
    }
  }, [state, ready]);

  const toggleDone = useCallback(
    (sheetId: string, problemId: string) => {
      const key = problemKey(sheetId, problemId);
      const stamp = Date.now();
      setNow(stamp);
      let nextDone = false;
      setState((s) => {
        const done = { ...s.done };
        if (done[key] === undefined) {
          done[key] = stamp;
          nextDone = true;
        } else {
          delete done[key];
          nextDone = false;
        }
        return { ...s, done };
      });
      if (backendConnected) {
        void patchProblemStateInApi(sheetId, problemId, { done: nextDone }).catch(() => {});
      }
    },
    [backendConnected],
  );

  const toggleStar = useCallback(
    (sheetId: string, problemId: string) => {
      const key = problemKey(sheetId, problemId);
      let nextStarred = false;
      setState((s) => {
        const starred = { ...s.starred };
        if (starred[key]) {
          delete starred[key];
          nextStarred = false;
        } else {
          starred[key] = true;
          nextStarred = true;
        }
        return { ...s, starred };
      });
      if (backendConnected) {
        void patchProblemStateInApi(sheetId, problemId, { starred: nextStarred }).catch(() => {});
      }
    },
    [backendConnected],
  );

  const dropSheetKeys = (record: Record<string, number | boolean>, sheetId: string) =>
    Object.fromEntries(Object.entries(record).filter(([k]) => !k.startsWith(`${sheetId}::`)));

  const resetSheet = useCallback(
    (sheetId: string) => {
      setState((s) => ({
        ...s,
        done: dropSheetKeys(s.done, sheetId) as Record<string, number>,
        starred: dropSheetKeys(s.starred, sheetId) as Record<string, boolean>,
      }));
      if (backendConnected) {
        void resetSheetInApi(sheetId).catch(() => {});
      }
    },
    [backendConnected],
  );

  const sheets = useMemo(
    () => serverSheets ?? [...BUILT_IN_SHEETS, ...state.custom],
    [serverSheets, state.custom],
  );

  const bulkAssignProblems = useCallback(
    async (payload: BulkAssignPayload): Promise<BulkAssignResult> => {
      if (backendConnected) {
        const res = await bulkAssignToApi(payload);
        hydrateFromBackendSheets(res.sheets);
        return {
          createdSheetId: res.createdSheetId,
          targetSheetIds: res.targetSheetIds,
          addedCount: res.addedCount,
        };
      }

      // Local fallback if Postgres API is unreachable
      const seenIds = new Set<string>();
      const normalized = payload.problems.map((raw) => {
        const base = normalizeExtractedToProblem(raw);
        let uid = base.id;
        let suffix = 2;
        while (seenIds.has(uid)) uid = `${base.id}-${suffix++}`;
        seenIds.add(uid);
        return uid === base.id ? base : { ...base, id: uid };
      });
      let createdSheetId: string | null = null;
      const targetIds = payload.targetSheetIds ?? [];
      let addedCount = 0;

      setState((s) => {
        const nextCustom = [...s.custom];
        if (payload.newSheetName?.trim()) {
          const trimmed = payload.newSheetName.trim();
          const taken = new Set([...BUILT_IN_SHEETS, ...nextCustom].map((sh) => sh.id));
          let id = `my-${slugify(trimmed) || "sheet"}`;
          while (taken.has(id)) id = `${id}-2`;
          createdSheetId = id;
          nextCustom.push({
            id,
            name: trimmed,
            tagline: payload.newSheetTagline || "Imported from pasted links.",
            kind: payload.newSheetKind || "Custom",
            problems: normalized,
            custom: true,
          });
          addedCount += normalized.length;
        }

        for (let i = 0; i < nextCustom.length; i++) {
          const sh = nextCustom[i]!;
          if (targetIds.includes(sh.id)) {
            const existingIds = new Set(sh.problems.map((p) => p.id));
            const toAdd = normalized.filter((p) => !existingIds.has(p.id));
            addedCount += toAdd.length;
            nextCustom[i] = { ...sh, problems: [...sh.problems, ...toAdd] };
          }
        }

        return { ...s, custom: nextCustom };
      });

      return { createdSheetId, targetSheetIds: targetIds, addedCount };
    },
    [backendConnected, hydrateFromBackendSheets],
  );

  const addSheet = useCallback(
    async (name: string, problemsText: string) => {
      const problems = parseCustomProblems(problemsText);
      const trimmed = name.trim();
      if (!trimmed || problems.length === 0) return null;

      if (backendConnected) {
        try {
          const res = await bulkAssignToApi({
            newSheetName: trimmed,
            newSheetTagline: "Your own sheet.",
            problems,
          });
          hydrateFromBackendSheets(res.sheets);
          return res.createdSheetId;
        } catch {
          // fallback to local below
        }
      }

      const taken = new Set(sheets.map((s) => s.id));
      let id = `my-${slugify(trimmed) || "sheet"}`;
      while (taken.has(id)) id = `${id}-2`;
      const sheet: Sheet = {
        id,
        name: trimmed,
        tagline: "Your own sheet.",
        kind: "Custom",
        problems,
        custom: true,
      };
      setState((s) => ({ ...s, custom: [...s.custom, sheet] }));
      setServerSheets((prev) => (prev ? [...prev, sheet] : prev));
      return id;
    },
    [backendConnected, hydrateFromBackendSheets, sheets],
  );

  const removeSheet = useCallback(
    (sheetId: string) => {
      setState((s) => ({
        done: dropSheetKeys(s.done, sheetId) as Record<string, number>,
        starred: dropSheetKeys(s.starred, sheetId) as Record<string, boolean>,
        custom: s.custom.filter((c) => c.id !== sheetId),
      }));
      setServerSheets((prev) => (prev ? prev.filter((s) => s.id !== sheetId) : prev));
      if (backendConnected) {
        void deleteSheetInApi(sheetId).catch(() => {});
      }
    },
    [backendConnected],
  );

  const enrichProblemWithAi = useCallback(
    async (_sheetId: string, problem: Problem): Promise<SimilarTufResult> => {
      const { result, geminiConfigured: configured } = await findSimilarForTufInApi({
        url: problem.tufUrl || problem.sourceUrl || problem.url,
        title: problem.title,
        topic: problem.topic,
        problemId: problem.id,
      });
      setGeminiConfigured(configured);

      const updateProblem = (p: Problem): Problem => {
        if (p.id !== problem.id) return p;
        const nextDiff = result.difficulty || p.difficulty;
        const nextLc = result.leetcodeUrl || p.leetcodeUrl;
        const nextGfg = result.gfgUrl || p.gfgUrl;
        const choice = p.linkChoice || "matched";
        const nextUrl =
          choice === "original"
            ? p.sourceUrl || p.tufUrl || p.gfgUrl || p.url || nextLc
            : nextLc || p.url;
        return {
          ...p,
          ...(nextDiff ? { difficulty: nextDiff } : {}),
          ...(nextUrl ? { url: nextUrl } : {}),
          ...(nextLc ? { leetcodeUrl: nextLc } : {}),
          ...(nextGfg ? { gfgUrl: nextGfg } : {}),
          metadata: {
            ...p.metadata,
            leetcodeTitle: result.leetcodeTitle,
            leetcodeTags: result.leetcodeTags || [],
            matchConfidence: result.matchConfidence || null,
            gfgTitle: result.gfgTitle,
            aiNote: result.note,
          },
        };
      };

      setServerSheets((prev) =>
        prev ? prev.map((s) => ({ ...s, problems: s.problems.map(updateProblem) })) : prev,
      );
      setState((s) => ({
        ...s,
        custom: s.custom.map((sh) => ({ ...sh, problems: sh.problems.map(updateProblem) })),
      }));
      return result;
    },
    [],
  );

  const updateProblemNotes = useCallback(
    (sheetId: string, problemId: string, payload: { notes?: string; sheetNotes?: string }) => {
      const key = problemKey(sheetId, problemId);
      setState((s) => ({
        ...s,
        notes:
          typeof payload.notes === "string"
            ? { ...(s.notes ?? {}), [problemId]: payload.notes }
            : (s.notes ?? {}),
        sheetNotes:
          typeof payload.sheetNotes === "string"
            ? { ...(s.sheetNotes ?? {}), [key]: payload.sheetNotes }
            : (s.sheetNotes ?? {}),
        custom: s.custom.map((sh) => ({
          ...sh,
          problems: sh.problems.map((p) => {
            if (p.id !== problemId) return p;
            return {
              ...p,
              ...(typeof payload.notes === "string" ? { notes: payload.notes } : {}),
              ...(sh.id === sheetId && typeof payload.sheetNotes === "string"
                ? { sheetNotes: payload.sheetNotes }
                : {}),
            };
          }),
        })),
      }));

      setServerSheets((prev) =>
        prev
          ? prev.map((sh) => ({
              ...sh,
              problems: sh.problems.map((p) => {
                if (p.id !== problemId) return p;
                return {
                  ...p,
                  ...(typeof payload.notes === "string" ? { notes: payload.notes } : {}),
                  ...(sh.id === sheetId && typeof payload.sheetNotes === "string"
                    ? { sheetNotes: payload.sheetNotes }
                    : {}),
                };
              }),
            }))
          : prev,
      );

      if (backendConnected) {
        void patchProblemStateInApi(sheetId, problemId, payload).catch(() => {});
      }
    },
    [backendConnected],
  );

  const setProblemLinkChoice = useCallback(
    (sheetId: string, problemId: string, linkChoice: "matched" | "original") => {
      const applyChoice = (p: Problem): Problem => {
        if (p.id !== problemId) return p;
        const nextUrl =
          linkChoice === "original"
            ? p.sourceUrl || p.tufUrl || p.gfgUrl || p.url || p.leetcodeUrl
            : p.leetcodeUrl || p.url || p.sourceUrl || p.gfgUrl || p.tufUrl;
        return {
          ...p,
          linkChoice,
          ...(nextUrl ? { url: nextUrl } : {}),
        };
      };

      setServerSheets((prev) =>
        prev ? prev.map((sh) => ({ ...sh, problems: sh.problems.map(applyChoice) })) : prev,
      );
      setState((s) => ({
        ...s,
        custom: s.custom.map((sh) => ({ ...sh, problems: sh.problems.map(applyChoice) })),
      }));

      if (backendConnected) {
        void patchProblemStateInApi(sheetId, problemId, { linkChoice }).catch(() => {});
      }
    },
    [backendConnected],
  );

  const autoMarkSolvedSlugs = useCallback(
    (
      recentAccepted: Array<{ slug: string; timestamp?: number }> = [],
      solvedSlugsList: string[] = [],
    ): number => {
      const lcSlugs = new Map<string, number>();
      for (const ac of recentAccepted) {
        if (ac.slug) lcSlugs.set(ac.slug.toLowerCase(), ac.timestamp || Date.now());
      }
      const gfgSlugs = new Set<string>(solvedSlugsList.map((s) => s.toLowerCase()));

      const newlyDone: Array<{ sheetId: string; problemId: string; timestamp: number }> = [];
      for (const sheet of sheets) {
        for (const p of sheet.problems) {
          const key = problemKey(sheet.id, p.id);
          if (state.done[key] !== undefined) continue;
          const lcMatch = (p.leetcodeUrl || p.url || p.sourceUrl || "").match(
            /leetcode\.com\/problems\/([^/?#]+)/i,
          );
          const lcSlug = lcMatch?.[1]?.toLowerCase() || p.id.toLowerCase();
          const gfgMatch = (p.gfgUrl || p.url || p.sourceUrl || "").match(
            /geeksforgeeks\.org\/problems\/([^/?#]+)/i,
          );
          const gfgSlug = gfgMatch?.[1]?.toLowerCase();

          if (lcSlugs.has(lcSlug)) {
            newlyDone.push({
              sheetId: sheet.id,
              problemId: p.id,
              timestamp: lcSlugs.get(lcSlug) || Date.now(),
            });
          } else if (gfgSlug && gfgSlugs.has(gfgSlug)) {
            newlyDone.push({ sheetId: sheet.id, problemId: p.id, timestamp: Date.now() });
          }
        }
      }

      if (newlyDone.length > 0) {
        setState((prev) => {
          const nextDone = { ...prev.done };
          for (const item of newlyDone) {
            nextDone[problemKey(item.sheetId, item.problemId)] = item.timestamp;
          }
          return { ...prev, done: nextDone };
        });
        if (backendConnected) {
          for (const item of newlyDone) {
            void patchProblemStateInApi(item.sheetId, item.problemId, { done: true }).catch(
              () => {},
            );
          }
        }
      }

      return newlyDone.length;
    },
    [backendConnected, sheets, state.done],
  );

  const syncProfiles = useCallback(
    async (handles?: { leetcodeUsername?: string; gfgUsername?: string }) => {
      const nextLc = (handles?.leetcodeUsername ?? leetcodeUsername).trim();
      const nextGfg = (handles?.gfgUsername ?? gfgUsername).trim();
      setLeetcodeUsername(nextLc);
      setGfgUsername(nextGfg);

      if (!nextLc && !nextGfg) {
        setProfileSync(null);
        try {
          localStorage.setItem(
            "sheetstreak:profiles:v1",
            JSON.stringify({ leetcodeUsername: "", gfgUsername: "", profileSync: null }),
          );
        } catch {
          // ignore
        }
        return { synced: { leetcode: null, gfg: null, fetchedAt: Date.now() }, autoMarked: 0 };
      }

      setProfileSyncing(true);
      try {
        const synced = await syncProfilesFromApi({
          ...(nextLc ? { leetcodeUsername: nextLc } : {}),
          ...(nextGfg ? { gfgUsername: nextGfg } : {}),
        });
        setProfileSync(synced);
        try {
          localStorage.setItem(
            "sheetstreak:profiles:v1",
            JSON.stringify({ leetcodeUsername: nextLc, gfgUsername: nextGfg, profileSync: synced }),
          );
        } catch {
          // ignore
        }

        const autoMarked = autoMarkSolvedSlugs(
          synced.leetcode?.recentAccepted || [],
          synced.gfg?.solvedSlugs || [],
        );
        return { synced, autoMarked };
      } finally {
        setProfileSyncing(false);
      }
    },
    [autoMarkSolvedSlugs, gfgUsername, leetcodeUsername],
  );

  const addLinkedProfile = useCallback(
    async (payload: { platform: CodingPlatform; username: string; label?: string }) => {
      setProfileSyncing(true);
      try {
        const res = await addLinkedProfileInApi(payload);
        setLinkedProfiles(res.profiles);
        setAggregatedStats(res.aggregate);
        const autoMarked = autoMarkSolvedSlugs(
          res.aggregate.recentAccepted,
          res.aggregate.solvedSlugs,
        );
        return { autoMarked };
      } finally {
        setProfileSyncing(false);
      }
    },
    [autoMarkSolvedSlugs],
  );

  const syncAllLinkedProfiles = useCallback(async () => {
    setProfileSyncing(true);
    try {
      const res = await syncAllLinkedProfilesInApi();
      setLinkedProfiles(res.profiles);
      setAggregatedStats(res.aggregate);
      const autoMarked = autoMarkSolvedSlugs(
        res.aggregate.recentAccepted,
        res.aggregate.solvedSlugs,
      );
      return { autoMarked };
    } finally {
      setProfileSyncing(false);
    }
  }, [autoMarkSolvedSlugs]);

  const removeLinkedProfile = useCallback(async (id: number) => {
    const res = await deleteLinkedProfileInApi(id);
    setLinkedProfiles(res.profiles);
    setAggregatedStats(res.aggregate);
  }, []);

  const redistributeTopics = useCallback(
    async (sheetId: string, sectionTopic?: string): Promise<number> => {
      if (backendConnected) {
        try {
          const res = await redistributeSheetTopicsInApi(sheetId, sectionTopic);
          if (res.sheets.some((s) => s.id === sheetId)) {
            hydrateFromBackendSheets(res.sheets);
            return res.updatedCount;
          }
        } catch {
          // fall through to local redistribution helper
        }
      }

      const targetSheet = sheets.find((s) => s.id === sheetId);
      if (!targetSheet) return 0;

      const { problems: updatedProblems } = await redistributeLocalProblemsInApi(
        targetSheet.problems,
        sectionTopic,
      );
      let changed = 0;
      targetSheet.problems.forEach((p, idx) => {
        if (updatedProblems[idx] && updatedProblems[idx]!.topic !== p.topic) changed++;
      });

      setState((prev) => ({
        ...prev,
        custom: prev.custom.map((sh) =>
          sh.id === sheetId ? { ...sh, problems: updatedProblems } : sh,
        ),
      }));
      setServerSheets((prev) =>
        prev
          ? prev.map((sh) => (sh.id === sheetId ? { ...sh, problems: updatedProblems } : sh))
          : prev,
      );
      return changed;
    },
    [backendConnected, hydrateFromBackendSheets, sheets],
  );

  const findGfgForProblem = useCallback(
    async (sheetId: string, problem: Problem): Promise<FindGfgCounterpartResult> => {
      const tufUrl = problem.tufUrl || problem.sourceUrl || problem.url;
      const { result } = await findGfgForSheetProblemInApi(sheetId, problem.id, {
        ...(tufUrl ? { url: tufUrl } : {}),
        title: problem.title,
        topic: problem.topic,
        ...(problem.difficulty ? { difficulty: problem.difficulty } : {}),
      });

      const applyPatch = (sh: Sheet): Sheet => {
        if (sh.id !== sheetId) return sh;
        return {
          ...sh,
          problems: sh.problems.map((p) => {
            if (p.id !== problem.id) return p;
            const nextDiff = p.difficulty ?? (result.difficulty || undefined);
            const nextTopic =
              p.topic === "Imported" && result.topic ? result.topic : p.topic;
            const nextGfg = result.gfgUrl || p.gfgUrl;
            if (result.gfgUrl) {
              const { tufUrl: _tuf, leetcodeUrl: _lc, ...rest } = p;
              return {
                ...rest,
                topic: nextTopic,
                ...(nextDiff ? { difficulty: nextDiff } : {}),
                url: result.gfgUrl,
                sourceUrl: result.gfgUrl,
                gfgUrl: result.gfgUrl,
                linkChoice: "matched" as const,
                metadata: {
                  ...p.metadata,
                  ...(result.gfgTitle ? { gfgTitle: result.gfgTitle } : {}),
                },
              };
            }
            return {
              ...p,
              topic: nextTopic,
              ...(nextDiff ? { difficulty: nextDiff } : {}),
              ...(nextGfg ? { gfgUrl: nextGfg } : {}),
              metadata: {
                ...p.metadata,
                ...(result.gfgTitle ? { gfgTitle: result.gfgTitle } : {}),
                ...(result.tags?.length ? { tags: result.tags } : {}),
              },
            };
          }),
        };
      };

      setState((prev) => ({ ...prev, custom: prev.custom.map(applyPatch) }));
      setServerSheets((prev) => (prev ? prev.map(applyPatch) : prev));
      return result;
    },
    [],
  );

  const addTopicToSheet = useCallback((sheetId: string, topicName: string) => {
    const trimmed = topicName.trim();
    if (!trimmed) return;
    setSheetTopics((prev) => {
      const existing = prev[sheetId] ?? [];
      if (existing.includes(trimmed)) return prev;
      const next = { ...prev, [sheetId]: [...existing, trimmed] };
      try {
        localStorage.setItem("sheetstreak:topics:v1", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const removeTopicFromSheet = useCallback((sheetId: string, topicName: string) => {
    setSheetTopics((prev) => {
      const existing = prev[sheetId] ?? [];
      const filtered = existing.filter((t) => t !== topicName);
      const next = { ...prev, [sheetId]: filtered };
      try {
        localStorage.setItem("sheetstreak:topics:v1", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const addQuestionToSheet = useCallback(
    async (
      sheetId: string,
      input: { url: string; title?: string; topic: string; difficulty: Difficulty },
    ) => {
      const cleanUrl = input.url.trim();
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(cleanUrl);
      } catch {
        throw new Error("Enter a valid http/https link.");
      }
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new Error("Link must start with http:// or https://.");
      }

      const cleanTopic = input.topic.trim();
      if (!cleanTopic) {
        throw new Error("Topic is required.");
      }

      const lcMatch = parsedUrl.pathname.match(/\/problems\/([^/?#]+)/i);
      const segments = parsedUrl.pathname.split("/").filter(Boolean);
      const rawSlug =
        lcMatch?.[1] ||
        (segments[segments.length - 1] ?? "").replace(/\.html?$/i, "").replace(/-\d{5,}$/, "") ||
        "problem";
      const baseSlug = slugify(rawSlug) || `question-${Date.now()}`;
      const derivedTitle = baseSlug
        .split("-")
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");

      const finalTitle = (input.title || "").trim() || derivedTitle || "Untitled Question";
      const host = parsedUrl.hostname.toLowerCase();
      const isLc = host.includes("leetcode.");
      const isGfg = host.includes("geeksforgeeks.org");
      const isTuf = host.includes("takeuforward.org");

      const targetSheet = sheets.find((s) => s.id === sheetId);
      const existingIds = new Set((targetSheet?.problems ?? []).map((p) => p.id));
      let uniqueId = slugify(finalTitle) || baseSlug;
      let suffix = 2;
      while (existingIds.has(uniqueId)) {
        uniqueId = `${slugify(finalTitle) || baseSlug}-${suffix++}`;
      }

      addTopicToSheet(sheetId, cleanTopic);

      await bulkAssignProblems({
        targetSheetIds: [sheetId],
        problems: [
          {
            id: uniqueId,
            title: finalTitle,
            topic: cleanTopic,
            difficulty: input.difficulty,
            url: cleanUrl,
            sourceUrl: cleanUrl,
            ...(isLc ? { leetcodeUrl: cleanUrl } : {}),
            ...(isGfg ? { gfgUrl: cleanUrl } : {}),
            ...(isTuf ? { tufUrl: cleanUrl } : {}),
            linkChoice: "matched",
          },
        ],
      });
    },
    [addTopicToSheet, bulkAssignProblems, sheets],
  );

  const moveSheetProblem = useCallback(
    (
      sheetId: string,
      problemId: string,
      update: {
        topic?: string;
        difficulty?: Difficulty | null;
        beforeProblemId?: string | null;
      },
    ) => {
      let nextOrder: string[] | null = null;
      const existingProblem = sheets
        .find((s) => s.id === sheetId)
        ?.problems.find((p) => p.id === problemId);
      if (existingProblem?.topic) {
        addTopicToSheet(sheetId, existingProblem.topic);
      }
      if (update.topic?.trim()) {
        addTopicToSheet(sheetId, update.topic.trim());
      }

      const transformSheet = (sh: Sheet): Sheet => {
        if (sh.id !== sheetId) return sh;
        const idx = sh.problems.findIndex((p) => p.id === problemId);
        if (idx === -1) return sh;

        const orig = sh.problems[idx]!;
        let updated: Problem = { ...orig };
        if (update.topic !== undefined && update.topic.trim()) {
          updated = { ...updated, topic: update.topic.trim() };
        }
        if (update.difficulty !== undefined) {
          if (update.difficulty === null) {
            const { difficulty: _dropped, ...rest } = updated;
            updated = rest;
          } else {
            updated = { ...updated, difficulty: update.difficulty };
          }
        }

        let nextProblems = [...sh.problems];
        if (update.beforeProblemId !== undefined && update.beforeProblemId !== problemId) {
          nextProblems.splice(idx, 1);
          if (update.beforeProblemId) {
            const targetIdx = nextProblems.findIndex((p) => p.id === update.beforeProblemId);
            if (targetIdx !== -1) {
              nextProblems.splice(targetIdx, 0, updated);
            } else {
              nextProblems.push(updated);
            }
          } else {
            nextProblems.push(updated);
          }
          nextOrder = nextProblems.map((p) => p.id);
        } else {
          nextProblems[idx] = updated;
        }

        return { ...sh, problems: nextProblems };
      };

      setState((prev) => ({ ...prev, custom: prev.custom.map(transformSheet) }));
      setServerSheets((prev) => (prev ? prev.map(transformSheet) : prev));

      if (backendConnected) {
        const patch: { topic?: string; difficulty?: Difficulty | null } = {};
        if (update.topic !== undefined && update.topic.trim()) {
          patch.topic = update.topic.trim();
        }
        if (update.difficulty !== undefined) {
          patch.difficulty = update.difficulty;
        }
        if (Object.keys(patch).length > 0) {
          void patchProblemStateInApi(sheetId, problemId, patch).catch(() => {});
        }
        if (nextOrder) {
          void reorderSheetProblemsInApi(sheetId, nextOrder).catch(() => {});
        }
      }
    },
    [addTopicToSheet, backendConnected, sheets],
  );

  const removeProblemFromSheet = useCallback(
    (sheetId: string, problemId: string) => {
      const existingProblem = sheets
        .find((s) => s.id === sheetId)
        ?.problems.find((p) => p.id === problemId);
      if (existingProblem?.topic) {
        // Keep the topic alive even when its last question is deleted
        addTopicToSheet(sheetId, existingProblem.topic);
      }
      const key = problemKey(sheetId, problemId);
      setState((prev) => {
        const { [key]: _d, ...restDone } = prev.done;
        const { [key]: _s, ...restStarred } = prev.starred;
        const { [key]: _n, ...restSheetNotes } = prev.sheetNotes ?? {};
        return {
          ...prev,
          done: restDone,
          starred: restStarred,
          sheetNotes: restSheetNotes,
          custom: prev.custom.map((sh) =>
            sh.id === sheetId
              ? { ...sh, problems: sh.problems.filter((p) => p.id !== problemId) }
              : sh,
          ),
        };
      });
      setServerSheets((prev) =>
        prev
          ? prev.map((sh) =>
              sh.id === sheetId
                ? { ...sh, problems: sh.problems.filter((p) => p.id !== problemId) }
                : sh,
            )
          : prev,
      );
      if (backendConnected) {
        void deleteProblemFromSheetInApi(sheetId, problemId).catch(() => {});
      }
    },
    [addTopicToSheet, backendConnected, sheets],
  );

  const removeSectionFromSheet = useCallback(
    (sheetId: string, topicName: string) => {
      setSheetTopics((prev) => ({
        ...prev,
        [sheetId]: (prev[sheetId] ?? []).filter((t) => t !== topicName),
      }));
      setState((prev) => ({
        ...prev,
        custom: prev.custom.map((sh) =>
          sh.id === sheetId
            ? { ...sh, problems: sh.problems.filter((p) => p.topic !== topicName) }
            : sh,
        ),
      }));
      setServerSheets((prev) =>
        prev
          ? prev.map((sh) =>
              sh.id === sheetId
                ? { ...sh, problems: sh.problems.filter((p) => p.topic !== topicName) }
                : sh,
            )
          : prev,
      );
      if (backendConnected) {
        void deleteSectionFromSheetInApi(sheetId, topicName).catch(() => {});
      }
    },
    [backendConnected],
  );

  const value = useMemo(
    () => ({
      ready,
      now,
      state,
      sheets,
      backendConnected,
      geminiConfigured,
      refreshBackendStatus,
      exportSheetJson,
      exportJsonBackup,
      importJsonBackup,
      syncSheetsFolder,
      openSheetsFolder,
      toggleDone,
      toggleStar,
      resetSheet,
      addSheet,
      removeSheet,
      bulkAssignProblems,
      enrichProblemWithAi,
      updateProblemNotes,
      setProblemLinkChoice,
      leetcodeUsername,
      gfgUsername,
      profileSync,
      profileSyncing,
      syncProfiles,
      linkedProfiles,
      aggregatedStats,
      addLinkedProfile,
      syncAllLinkedProfiles,
      removeLinkedProfile,
      redistributeTopics,
      findGfgForProblem,
      moveSheetProblem,
      removeProblemFromSheet,
      removeSectionFromSheet,
      sheetTopics,
      addTopicToSheet,
      removeTopicFromSheet,
      addQuestionToSheet,
    }),
    [
      ready,
      now,
      state,
      sheets,
      backendConnected,
      geminiConfigured,
      refreshBackendStatus,
      exportSheetJson,
      exportJsonBackup,
      importJsonBackup,
      syncSheetsFolder,
      openSheetsFolder,
      toggleDone,
      toggleStar,
      resetSheet,
      addSheet,
      removeSheet,
      bulkAssignProblems,
      enrichProblemWithAi,
      updateProblemNotes,
      setProblemLinkChoice,
      leetcodeUsername,
      gfgUsername,
      profileSync,
      profileSyncing,
      syncProfiles,
      linkedProfiles,
      aggregatedStats,
      addLinkedProfile,
      syncAllLinkedProfiles,
      removeLinkedProfile,
      redistributeTopics,
      findGfgForProblem,
      moveSheetProblem,
      removeProblemFromSheet,
      removeSectionFromSheet,
      sheetTopics,
      addTopicToSheet,
      removeTopicFromSheet,
      addQuestionToSheet,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTracker(): TrackerContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTracker must be used inside TrackerProvider");
  return ctx;
}
