import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  CheckSquare,
  ChevronDown,
  Download,
  FolderTree,
  GripVertical,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Star,
  Trash2,
} from "lucide-react";
import { Suspense, useRef, useState, type DragEvent } from "react";
import { CopyProblemsToSheetsDialog, PasteLinksDialog } from "@/components/paste-links-dialog";
import { EmbeddableLink } from "@/components/iframe-link-modal";
import { ProblemNotesDialog } from "@/components/problem-notes-dialog";
import { DifficultyBadge, ProgressBar, ProgressRing } from "@/components/progress-bits";
import { useTracker } from "@/components/tracker-provider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SimilarTufResult } from "@/lib/api";
import { type Difficulty, type Problem } from "@/lib/sheets";
import { problemKey, sheetProgress } from "@/lib/tracker";
import { cn } from "@/lib/utils";

type Status = "todo" | "done" | "starred";
type SortMode = "default" | "diff-asc" | "diff-desc" | "title" | "todo-first";
type SheetSearch = { status?: Status; diff?: Difficulty; topic?: string; sort?: SortMode; q?: string };

const DIFF_ORDER: Record<string, number> = { Easy: 1, Medium: 2, Hard: 3 };

function cleanSearch(input: {
  status?: string | null | undefined;
  diff?: string | null | undefined;
  topic?: string | null | undefined;
  sort?: string | null | undefined;
  q?: string | null | undefined;
}): SheetSearch {
  const out: SheetSearch = {};
  if (input.status === "todo" || input.status === "done" || input.status === "starred")
    out.status = input.status;
  if (input.diff === "Easy" || input.diff === "Medium" || input.diff === "Hard")
    out.diff = input.diff;
  if (input.topic && input.topic !== "all") out.topic = input.topic;
  if (
    input.sort === "diff-asc" ||
    input.sort === "diff-desc" ||
    input.sort === "title" ||
    input.sort === "todo-first"
  ) {
    out.sort = input.sort;
  }
  if (input.q) out.q = input.q;
  return out;
}

const STATUS_TABS: { value: Status | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "todo", label: "To do" },
  { value: "done", label: "Done" },
  { value: "starred", label: "Starred" },
];

export default function SheetPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading your sheet…</p>}>
      <SheetPageContent />
    </Suspense>
  );
}

function SheetPageContent() {
  const params = useParams<{ sheetId: string }>();
  const sheetId = params.sheetId;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const search = cleanSearch({
    status: searchParams.get("status"),
    diff: searchParams.get("diff"),
    topic: searchParams.get("topic"),
    sort: searchParams.get("sort"),
    q: searchParams.get("q"),
  });

  const {
    sheets,
    state,
    ready,
    toggleDone,
    toggleStar,
    resetSheet,
    removeSheet,
    enrichProblemWithAi,
    setProblemLinkChoice,
    redistributeTopics,
    findGfgForProblem,
    moveSheetProblem,
    removeProblemFromSheet,
    removeSectionFromSheet,
    sheetTopics,
    addTopicToSheet,
    removeTopicFromSheet,
    addQuestionToSheet,
    exportSheetJson,
  } = useTracker();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [openDiffs, setOpenDiffs] = useState<Record<string, boolean>>({});
  const [groupBy, setGroupBy] = useState<"topic" | "difficulty">("topic");
  const [addingTopic, setAddingTopic] = useState(false);
  const [newTopicInput, setNewTopicInput] = useState("");
  const [addQOpen, setAddQOpen] = useState(false);
  const [addQUrl, setAddQUrl] = useState("");
  const [addQTitle, setAddQTitle] = useState("");
  const [addQTopic, setAddQTopic] = useState("");
  const [addQDifficulty, setAddQDifficulty] = useState<Difficulty>("Easy");
  const [addQSaving, setAddQSaving] = useState(false);
  const [addQError, setAddQError] = useState("");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverSection, setDragOverSection] = useState<string | null>(null);
  const [dragOverDiff, setDragOverDiff] = useState<string | null>(null);
  const [dragOverProblemId, setDragOverProblemId] = useState<string | null>(null);
  const [enrichingId, setEnrichingId] = useState<string | null>(null);
  const [redistributingKey, setRedistributingKey] = useState<string | null>(null);
  const [selectedTufIds, setSelectedTufIds] = useState<Record<string, boolean>>({});
  const [gfgLookupProgress, setGfgLookupProgress] = useState<{
    current: number;
    total: number;
    found: number;
    currentTitle: string;
  } | null>(null);
  const stopGfgLookupRef = useRef(false);
  const [matchPreview, setMatchPreview] = useState<{
    problem: Problem;
    result: SimilarTufResult;
  } | null>(null);

  const sheet = sheets.find((s) => s.id === sheetId);

  if (!sheet) {
    if (!ready) return <p className="text-muted-foreground">Loading your sheet…</p>;
    return (
      <div className="rounded-3xl border bg-card p-10 text-center">
        <h1 className="text-3xl font-bold">Sheet not found</h1>
        <p className="mt-2 text-muted-foreground">It may have been deleted.</p>
        <Button asChild className="mt-6 rounded-full">
          <Link to="/dashboard">Back to overview</Link>
        </Button>
      </div>
    );
  }

  const setSearch = (patch: {
    status?: string;
    diff?: string;
    topic?: string;
    sort?: string;
    q?: string;
  }) => {
    const next = cleanSearch({ ...search, ...patch });
    const sp = new URLSearchParams();
    if (next.status) sp.set("status", next.status);
    if (next.diff) sp.set("diff", next.diff);
    if (next.topic) sp.set("topic", next.topic);
    if (next.sort) sp.set("sort", next.sort);
    if (next.q) sp.set("q", next.q);
    const qs = sp.toString();
    navigate(qs ? `/dashboard/${sheet.id}?${qs}` : `/dashboard/${sheet.id}`, {
      replace: true,
    });
  };

  const hasProblemLink = (p: Problem) =>
    Boolean(p.url || p.sourceUrl || p.leetcodeUrl || p.gfgUrl || p.tufUrl);

  const linkedProblems = sheet.problems.filter(hasProblemLink);
  const isDone = (p: Problem) => state.done[problemKey(sheet.id, p.id)] !== undefined;
  const isStarred = (p: Problem) => Boolean(state.starred[problemKey(sheet.id, p.id)]);
  const progress = sheetProgress({ ...sheet, problems: linkedProblems }, state.done);
  const hasDifficulty = linkedProblems.some((p) => p.difficulty);
  const query = (search.q ?? "").toLowerCase();

  const visible = linkedProblems.filter((p) => {
    if (search.status === "todo" && isDone(p)) return false;
    if (search.status === "done" && !isDone(p)) return false;
    if (search.status === "starred" && !isStarred(p)) return false;
    if (search.diff && p.difficulty !== search.diff) return false;
    if (search.topic && p.topic !== search.topic) return false;
    if (query && !p.title.toLowerCase().includes(query) && !p.topic.toLowerCase().includes(query))
      return false;
    return true;
  });

  const sortProblems = (list: Problem[]) => {
    const mode = search.sort ?? "default";
    if (mode === "default") return list;
    return [...list].sort((a, b) => {
      if (mode === "diff-asc") {
        return (DIFF_ORDER[a.difficulty ?? ""] ?? 99) - (DIFF_ORDER[b.difficulty ?? ""] ?? 99);
      }
      if (mode === "diff-desc") {
        return (DIFF_ORDER[b.difficulty ?? ""] ?? 0) - (DIFF_ORDER[a.difficulty ?? ""] ?? 0);
      }
      if (mode === "title") {
        return a.title.localeCompare(b.title);
      }
      if (mode === "todo-first") {
        return Number(isDone(a)) - Number(isDone(b));
      }
      return 0;
    });
  };

  const persistedTopics = sheetTopics[sheet.id] ?? [];
  const allTopicNames = Array.from(
    new Set([...linkedProblems.map((p) => p.topic), ...persistedTopics]),
  );

  const sections: { name: string; all: Problem[]; shown: Problem[] }[] = [];
  if (groupBy === "difficulty") {
    const buckets = ["Easy", "Medium", "Hard", "Unrated"] as const;
    for (const b of buckets) {
      sections.push({ name: b, all: [], shown: [] });
    }
    for (const p of linkedProblems) {
      const bucketName = p.difficulty ?? "Unrated";
      const sec = sections.find((s) => s.name === bucketName)!;
      sec.all.push(p);
      if (visible.includes(p)) sec.shown.push(p);
    }
  } else {
    for (const p of linkedProblems) {
      let t = sections.find((x) => x.name === p.topic);
      if (!t) {
        t = { name: p.topic, all: [], shown: [] };
        sections.push(t);
      }
      t.all.push(p);
      if (visible.includes(p)) t.shown.push(p);
    }
    for (const savedTopic of persistedTopics) {
      if (!sections.some((s) => s.name === savedTopic)) {
        sections.push({ name: savedTopic, all: [], shown: [] });
      }
    }
  }
  for (const s of sections) {
    s.shown = sortProblems(s.shown);
  }

  const openAddQuestionDialog = (defaults?: { topic?: string; difficulty?: Difficulty }) => {
    setAddQUrl("");
    setAddQTitle("");
    setAddQTopic(defaults?.topic || allTopicNames[0] || "Arrays");
    setAddQDifficulty(defaults?.difficulty || "Easy");
    setAddQError("");
    setAddQOpen(true);
  };

  const handleCreateQuestion = async () => {
    if (!addQUrl.trim()) {
      setAddQError("Question link is required.");
      return;
    }
    if (!addQTopic.trim()) {
      setAddQError("Topic is required.");
      return;
    }
    setAddQError("");
    setAddQSaving(true);
    try {
      await addQuestionToSheet(sheet.id, {
        url: addQUrl,
        ...(addQTitle.trim() ? { title: addQTitle.trim() } : {}),
        topic: addQTopic,
        difficulty: addQDifficulty,
      });
      setAddQOpen(false);
    } catch (err) {
      setAddQError(err instanceof Error ? err.message : "Failed to add question.");
    } finally {
      setAddQSaving(false);
    }
  };

  const applySectionDrop = (
    sectionName: string,
    beforeProblemId?: string | null,
    targetDifficulty?: Difficulty | null,
  ) => {
    if (!draggingId) return;
    if (groupBy === "difficulty") {
      const nextDiff: Difficulty | null =
        sectionName === "Easy" || sectionName === "Medium" || sectionName === "Hard"
          ? sectionName
          : null;
      moveSheetProblem(sheet.id, draggingId, {
        difficulty: nextDiff,
        ...(beforeProblemId !== undefined ? { beforeProblemId } : {}),
      });
    } else {
      moveSheetProblem(sheet.id, draggingId, {
        topic: sectionName,
        ...(targetDifficulty !== undefined ? { difficulty: targetDifficulty } : {}),
        ...(beforeProblemId !== undefined ? { beforeProblemId } : {}),
      });
    }
    setDraggingId(null);
    setDragOverSection(null);
    setDragOverDiff(null);
    setDragOverProblemId(null);
  };

  const handleAddTopicSection = () => {
    const trimmed = newTopicInput.trim();
    if (trimmed) {
      addTopicToSheet(sheet.id, trimmed);
    }
    setNewTopicInput("");
    setAddingTopic(false);
  };

  const handleEnrich = async (p: Problem) => {
    setEnrichingId(p.id);
    try {
      const result = await enrichProblemWithAi(sheet.id, p);
      if (result.leetcodeUrl) {
        setMatchPreview({ problem: p, result });
      }
    } finally {
      setEnrichingId(null);
    }
  };

  const handleRedistribute = async (sectionTopic?: string) => {
    const key = sectionTopic ?? "__all__";
    setRedistributingKey(key);
    try {
      await redistributeTopics(sheet.id, sectionTopic);
    } finally {
      setRedistributingKey(null);
    }
  };

  const isTufProblem = (p: Problem) =>
    Boolean(
      p.tufUrl ||
        p.sourceUrl?.includes("takeuforward.org") ||
        p.url?.includes("takeuforward.org"),
    );

  const tufProblems = sheet.problems.filter(isTufProblem);
  const selectedTufList = tufProblems.filter((p) => selectedTufIds[p.id]);
  const allTufSelected = tufProblems.length > 0 && selectedTufList.length === tufProblems.length;

  const toggleSelectAllTuf = () => {
    if (allTufSelected) {
      setSelectedTufIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const p of tufProblems) next[p.id] = true;
      setSelectedTufIds(next);
    }
  };

  const handleFindGfgInChunks = async () => {
    const targets = selectedTufList.length > 0 ? selectedTufList : tufProblems;
    if (targets.length === 0) return;

    stopGfgLookupRef.current = false;
    let found = 0;
    const CHUNK_SIZE = 10;
    for (let start = 0; start < targets.length; start += CHUNK_SIZE) {
      if (stopGfgLookupRef.current) break;
      const chunk = targets.slice(start, start + CHUNK_SIZE);
      setGfgLookupProgress({
        current: Math.min(start + chunk.length, targets.length),
        total: targets.length,
        found,
        currentTitle: `${chunk[0]?.title ?? ""} (${chunk.length} in parallel)`,
      });
      const results = await Promise.allSettled(
        chunk.map((p) => findGfgForProblem(sheet.id, p)),
      );
      for (let j = 0; j < results.length; j++) {
        const res = results[j];
        const p = chunk[j];
        if (res?.status === "fulfilled" && res.value.gfgUrl && p) {
          found++;
          setSelectedTufIds((prev) => {
            const next = { ...prev };
            delete next[p.id];
            return next;
          });
        }
      }
      setGfgLookupProgress({
        current: Math.min(start + chunk.length, targets.length),
        total: targets.length,
        found,
        currentTitle: chunk[chunk.length - 1]?.title ?? "",
      });
    }
    setGfgLookupProgress(null);
  };

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-6 rounded-3xl border bg-card p-6 sm:flex-row sm:items-center sm:p-8">
        <ProgressRing percent={progress.percent} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate">{sheet.kind}</p>
          <h1 className="mt-1 text-4xl font-semibold">{sheet.name}</h1>
          <p className="mt-2 text-muted-foreground">{sheet.tagline}</p>
          <p className="mt-3 font-mono text-sm tabular-nums" data-testid="sheet-count">
            {progress.solved} / {progress.total} solved
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-end">
          <PasteLinksDialog
            defaultTargetSheetId={sheet.id}
            triggerLabel="Paste links here"
            variant="default"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openAddQuestionDialog()}
            className="rounded-full"
          >
            <Plus className="size-4" /> Add question
          </Button>
          <CopyProblemsToSheetsDialog sourceSheetId={sheet.id} problems={visible} />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void exportSheetJson(sheet.id)}
            className="rounded-full"
          >
            <Download className="size-4" /> Export sheet
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={redistributingKey !== null}
            onClick={() => void handleRedistribute()}
            className="rounded-full"
          >
            {redistributingKey === "__all__" ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Redistributing…
              </>
            ) : (
              <>
                <FolderTree className="size-4" /> Redistribute topics
              </>
            )}
          </Button>
          <div className="flex flex-wrap gap-2">
            <ConfirmButton
              label="Reset progress"
              icon={<RotateCcw />}
              title={`Reset ${sheet.name}?`}
              description="This clears every tick and star on this sheet. It can't be undone."
              onConfirm={() => resetSheet(sheet.id)}
            />
            <ConfirmButton
              label="Delete sheet"
              icon={<Trash2 />}
              title={`Delete ${sheet.name}?`}
              description="The sheet and its progress will be deleted."
              onConfirm={() => {
                removeSheet(sheet.id);
                navigate("/dashboard");
              }}
            />
          </div>
        </div>
      </section>

      {tufProblems.length > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border bg-card px-5 py-3.5">
          <div className="text-xs sm:text-sm">
            <span className="font-semibold">{tufProblems.length} TakeUForward links</span>
            <span className="ml-2 text-muted-foreground">
              {selectedTufList.length > 0
                ? `${selectedTufList.length} selected for GFG lookup`
                : "Select TUF links to look up GFG counterparts & TUF difficulty/topics one by one."}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={gfgLookupProgress !== null}
              onClick={toggleSelectAllTuf}
              className="h-8 rounded-full text-xs"
            >
              {allTufSelected ? (
                <>
                  <CheckSquare className="size-3.5 text-clay" /> Deselect all TUF
                </>
              ) : (
                <>
                  <Square className="size-3.5" /> Select all TUF links ({tufProblems.length})
                </>
              )}
            </Button>

            {gfgLookupProgress ? (
              <div className="inline-flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 font-mono text-xs">
                  <Loader2 className="size-3.5 animate-spin text-clay" />
                  GFG {gfgLookupProgress.current}/{gfgLookupProgress.total} ({gfgLookupProgress.found} found):{" "}
                  <span className="max-w-44 truncate">{gfgLookupProgress.currentTitle}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    stopGfgLookupRef.current = true;
                  }}
                  className="h-8 rounded-full text-xs"
                >
                  Stop
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={selectedTufList.length === 0}
                onClick={() => void handleFindGfgInChunks()}
                className="h-8 rounded-full text-xs"
              >
                <Sparkles className="size-3.5" /> Replace with GFG
                {selectedTufList.length > 0 ? ` (${selectedTufList.length})` : ""}
              </Button>
            )}
          </div>
        </section>
      )}

      <section className="flex flex-wrap items-center gap-3">
        <div
          className="flex rounded-full border bg-card p-1"
          role="group"
          aria-label="Filter by status"
        >
          {STATUS_TABS.map((tab) => {
            const active = (search.status ?? "all") === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                aria-pressed={active}
                onClick={() => setSearch({ status: tab.value })}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
                  active ? "bg-ink text-cream" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {hasDifficulty && (
          <Select value={search.diff ?? "all"} onValueChange={(v) => setSearch({ diff: v })}>
            <SelectTrigger className="w-40 rounded-full bg-card" aria-label="Filter by difficulty">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All difficulties</SelectItem>
              <SelectItem value="Easy">Easy</SelectItem>
              <SelectItem value="Medium">Medium</SelectItem>
              <SelectItem value="Hard">Hard</SelectItem>
            </SelectContent>
          </Select>
        )}
        {allTopicNames.length > 1 && (
          <Select value={search.topic ?? "all"} onValueChange={(v) => setSearch({ topic: v })}>
            <SelectTrigger className="w-44 rounded-full bg-card" aria-label="Filter by topic">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All topics</SelectItem>
              {allTopicNames.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select value={groupBy} onValueChange={(v) => setGroupBy(v as "topic" | "difficulty")}>
          <SelectTrigger className="w-44 rounded-full bg-card" aria-label="Group problems by">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="topic">Group: Topic</SelectItem>
            <SelectItem value="difficulty">Group: Difficulty</SelectItem>
          </SelectContent>
        </Select>
        <Select value={search.sort ?? "default"} onValueChange={(v) => setSearch({ sort: v })}>
          <SelectTrigger className="w-48 rounded-full bg-card" aria-label="Sort problems">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">Sort: Sheet order</SelectItem>
            <SelectItem value="diff-asc">Difficulty: Easy → Hard</SelectItem>
            <SelectItem value="diff-desc">Difficulty: Hard → Easy</SelectItem>
            <SelectItem value="todo-first">Status: To do first</SelectItem>
            <SelectItem value="title">Title: A → Z</SelectItem>
          </SelectContent>
        </Select>
        {groupBy === "topic" &&
          (addingTopic ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddTopicSection();
              }}
              className="inline-flex items-center gap-1.5"
            >
              <Input
                value={newTopicInput}
                onChange={(e) => setNewTopicInput(e.target.value)}
                placeholder="New topic name"
                className="h-9 w-36 rounded-full bg-card text-xs"
                autoFocus
              />
              <Button type="submit" size="sm" className="h-9 rounded-full text-xs">
                Add
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setAddingTopic(false);
                  setNewTopicInput("");
                }}
                className="h-9 rounded-full text-xs"
              >
                Cancel
              </Button>
            </form>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAddingTopic(true)}
              className="h-9 rounded-full text-xs"
            >
              <Plus className="size-3.5" /> New topic
            </Button>
          ))}
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search.q ?? ""}
            onChange={(e) => setSearch({ q: e.target.value })}
            placeholder="Search problems"
            aria-label="Search problems"
            className="rounded-full bg-card pl-10"
          />
        </div>
      </section>

      {visible.length === 0 && (
        <p className="rounded-3xl border border-dashed p-10 text-center text-muted-foreground">
          No problems match these filters.
        </p>
      )}

      <div className="space-y-4">
        {sections
          .filter((s) => {
            if (s.shown.length > 0 || draggingId !== null) return true;
            // Keep empty topic sections visible instead of deleting them when their questions reach 0
            if (
              groupBy === "topic" &&
              s.all.length === 0 &&
              !search.status &&
              !search.diff &&
              !query &&
              (!search.topic || search.topic === s.name)
            ) {
              return true;
            }
            return false;
          })
          .map((topic) => {
            const done = topic.all.filter(isDone).length;
            const isOpen = Boolean(openSections[topic.name]);
            const isDropTarget = dragOverSection === topic.name;
            const pct = topic.all.length ? Math.round((done / topic.all.length) * 100) : 0;
            return (
              <section
                key={topic.name}
                onDragOver={(e: DragEvent<HTMLElement>) => {
                  if (!draggingId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverSection !== topic.name) setDragOverSection(topic.name);
                }}
                onDragLeave={(e: DragEvent<HTMLElement>) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDragOverSection((prev) => (prev === topic.name ? null : prev));
                  }
                }}
                onDrop={(e: DragEvent<HTMLElement>) => {
                  if (!draggingId) return;
                  e.preventDefault();
                  applySectionDrop(topic.name);
                }}
                className={cn(
                  "overflow-hidden rounded-3xl border bg-card transition-shadow",
                  isDropTarget && "ring-2 ring-clay bg-clay/5",
                )}
              >
                <div className="flex w-full items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-muted/20 sm:px-6">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-label={`Toggle ${topic.name} section`}
                    onClick={() =>
                      setOpenSections((prev) => ({ ...prev, [topic.name]: !isOpen }))
                    }
                    className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full border bg-muted/50 text-muted-foreground transition-colors group-hover:bg-muted group-hover:text-foreground">
                      <ChevronDown
                        className={cn(
                          "size-4 transition-transform duration-150 ease-out",
                          !isOpen && "-rotate-90",
                        )}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate text-lg font-bold">{topic.name}</h2>
                        {isDropTarget && (
                          <span className="rounded-full bg-clay/15 px-2 py-0.5 font-mono text-[11px] font-medium text-clay">
                            Drop to move here
                          </span>
                        )}
                      </div>
                      <ProgressBar percent={pct} className="mt-2 h-1.5 max-w-xs" />
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        openAddQuestionDialog(
                          groupBy === "difficulty"
                            ? {
                                ...(topic.name === "Easy" ||
                                topic.name === "Medium" ||
                                topic.name === "Hard"
                                  ? { difficulty: topic.name }
                                  : {}),
                              }
                            : { topic: topic.name },
                        )
                      }
                      className="h-7 rounded-full px-2.5 text-xs"
                    >
                      <Plus className="size-3" /> Add question
                    </Button>
                    {groupBy === "topic" &&
                      (topic.all.length === 0 ? (
                        <button
                          type="button"
                          title={`Delete ${topic.name} section`}
                          aria-label={`Delete ${topic.name} section`}
                          onClick={() => removeSectionFromSheet(sheet.id, topic.name)}
                          className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      ) : (
                        <ConfirmButton
                          label="Delete section"
                          icon={<Trash2 />}
                          title={`Delete ${topic.name} section?`}
                          description={`This removes the ${topic.name} section and all ${topic.all.length} questions in it.`}
                          onConfirm={() => removeSectionFromSheet(sheet.id, topic.name)}
                        />
                      ))}
                    {groupBy === "topic" && topic.all.length > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={redistributingKey !== null}
                        onClick={() => void handleRedistribute(topic.name)}
                        className="h-7 rounded-full px-2.5 text-xs"
                      >
                        {redistributingKey === topic.name ? (
                          <>
                            <Loader2 className="size-3 animate-spin" /> Dividing…
                          </>
                        ) : (
                          <>
                            <FolderTree className="size-3" /> Divide into topics
                          </>
                        )}
                      </Button>
                    )}
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={`Toggle ${topic.name} section`}
                      onClick={() =>
                        setOpenSections((prev) => ({ ...prev, [topic.name]: !isOpen }))
                      }
                      className="rounded-full px-2.5 py-1 font-mono text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                    >
                      {done}/{topic.all.length}
                    </button>
                  </div>
                </div>
                {isOpen && (
                  <div className="animate-in fade-in-0 slide-in-from-top-1 duration-150">
                {(() => {
                  const renderProblemRow = (
                    p: Problem,
                    pIdx: number,
                    targetDifficulty?: Difficulty | null,
                  ) => {
                    const checked = isDone(p);
                    const starred = isStarred(p);
                    const linkChoice = p.linkChoice || "matched";
                    const primaryUrl =
                      linkChoice === "original"
                        ? p.sourceUrl || p.tufUrl || p.gfgUrl || p.url || p.leetcodeUrl
                        : p.leetcodeUrl || p.gfgUrl || p.url || p.sourceUrl || p.tufUrl;
                    const isTuf = isTufProblem(p);
                    const isTufSelected = Boolean(selectedTufIds[p.id]);
                    const hasOriginalNonLc = Boolean(
                      (p.sourceUrl && !p.sourceUrl.includes("leetcode.com")) ||
                      p.tufUrl ||
                      p.gfgUrl,
                    );
                    const hasExtraBadges = Boolean(
                      p.gfgUrl || p.tufUrl || (hasOriginalNonLc && p.leetcodeUrl),
                    );
                    const sharedNote = state.notes?.[p.id] ?? p.notes ?? "";
                    const sheetNote =
                      state.sheetNotes?.[problemKey(sheet.id, p.id)] ?? p.sheetNotes ?? "";
                    const notePreview = sharedNote.trim() || sheetNote.trim();

                    return (
                      <li
                        key={`${p.id}-${pIdx}`}
                        draggable
                        onDragStart={(e: DragEvent<HTMLLIElement>) => {
                          setDraggingId(p.id);
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", p.id);
                        }}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDragOverSection(null);
                          setDragOverDiff(null);
                          setDragOverProblemId(null);
                        }}
                        onDragOver={(e: DragEvent<HTMLLIElement>) => {
                          if (!draggingId || draggingId === p.id) return;
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = "move";
                          setDragOverSection(topic.name);
                          if (targetDifficulty !== undefined) {
                            setDragOverDiff(`${topic.name}::${targetDifficulty ?? "Unrated"}`);
                          }
                          if (dragOverProblemId !== p.id) setDragOverProblemId(p.id);
                        }}
                        onDrop={(e: DragEvent<HTMLLIElement>) => {
                          if (!draggingId) return;
                          e.preventDefault();
                          e.stopPropagation();
                          applySectionDrop(topic.name, p.id, targetDifficulty);
                        }}
                        className={cn(
                          "grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:px-6 transition-colors duration-150 hover:bg-muted/25",
                          draggingId === p.id && "opacity-40",
                          dragOverProblemId === p.id && "border-t-2 border-t-clay bg-clay/5",
                        )}
                      >
                        <span
                          title="Drag to move to another topic or difficulty section"
                          className="cursor-grab text-muted-foreground/60 hover:text-foreground active:cursor-grabbing"
                        >
                          <GripVertical className="size-4" />
                        </span>
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleDone(sheet.id, p.id)}
                          aria-label={`Mark ${p.title} as solved`}
                          className="size-5"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {primaryUrl ? (
                              <EmbeddableLink
                                href={primaryUrl}
                                modalTitle={p.title}
                                className={cn(
                                  "group inline-flex min-w-0 items-center gap-1 text-sm font-medium hover:text-clay",
                                  checked && "text-muted-foreground line-through",
                                )}
                              >
                                <span className="truncate">{p.title}</span>
                                <ArrowUpRight className="size-3.5 shrink-0 opacity-0 group-hover:opacity-100" />
                              </EmbeddableLink>
                            ) : (
                              <span
                                className={cn(
                                  "truncate text-sm font-medium",
                                  checked && "text-muted-foreground line-through",
                                )}
                              >
                                {p.title}
                              </span>
                            )}

                            {hasExtraBadges && (
                              <span className="inline-flex flex-wrap items-center gap-1">
                                {p.leetcodeUrl && (
                                  <EmbeddableLink
                                    href={p.leetcodeUrl}
                                    modalTitle={p.metadata?.leetcodeTitle || p.title}
                                    title={p.metadata?.leetcodeTitle || "Open on LeetCode"}
                                    className="inline-flex items-center gap-0.5 rounded-full bg-amber/30 px-2 py-0.5 font-mono text-[11px] font-medium text-ink hover:bg-amber/50"
                                  >
                                    LC <ArrowUpRight className="size-2.5" />
                                  </EmbeddableLink>
                                )}
                                {p.gfgUrl && (
                                  <EmbeddableLink
                                    href={p.gfgUrl}
                                    modalTitle={p.metadata?.gfgTitle || p.title}
                                    title={p.metadata?.gfgTitle || "Open on GeeksforGeeks"}
                                    className="inline-flex items-center gap-0.5 rounded-full bg-sage/35 px-2 py-0.5 font-mono text-[11px] font-medium text-ink hover:bg-sage/55"
                                  >
                                    GFG <ArrowUpRight className="size-2.5" />
                                  </EmbeddableLink>
                                )}
                                {p.tufUrl && (
                                  <EmbeddableLink
                                    href={p.tufUrl}
                                    modalTitle={p.title}
                                    title="Open TakeUForward article"
                                    className="inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground"
                                  >
                                    TUF <ArrowUpRight className="size-2.5" />
                                  </EmbeddableLink>
                                )}
                              </span>
                            )}

                            {hasOriginalNonLc && (p.leetcodeUrl || p.gfgUrl) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setProblemLinkChoice(
                                    sheet.id,
                                    p.id,
                                    linkChoice === "original" ? "matched" : "original",
                                  )
                                }
                                title="Switch between matched link and original TUF link"
                                className="inline-flex items-center gap-1 rounded-full border bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground"
                              >
                                {linkChoice === "original"
                                  ? "Keeping original"
                                  : p.leetcodeUrl
                                    ? "Using LC match"
                                    : "Using GFG match"}
                              </button>
                            )}

                            {isTuf && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedTufIds((prev) => ({
                                    ...prev,
                                    [p.id]: !prev[p.id],
                                  }))
                                }
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] transition-colors",
                                  isTufSelected
                                    ? "border-clay bg-clay/15 font-medium text-clay"
                                    : "text-muted-foreground hover:text-foreground",
                                )}
                              >
                                {isTufSelected ? "Selected (TUF)" : "Select TUF"}
                              </button>
                            )}

                            {(isTuf || hasOriginalNonLc) && (
                              <button
                                type="button"
                                disabled={enrichingId === p.id}
                                onClick={() => void handleEnrich(p)}
                                title="Query Gemini AI for closest LeetCode & GeeksforGeeks match"
                                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] text-clay hover:bg-muted"
                              >
                                {enrichingId === p.id ? (
                                  <Loader2 className="size-2.5 animate-spin" />
                                ) : (
                                  <Sparkles className="size-2.5" />
                                )}
                                {p.leetcodeUrl ? "Re-match AI" : "Find LC match"}
                              </button>
                            )}
                          </div>

                          {p.metadata?.aiNote && (
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {p.metadata.aiNote}
                            </p>
                          )}
                          {notePreview && (
                            <p className="mt-0.5 truncate text-xs text-clay">
                              Note: {notePreview}
                            </p>
                          )}
                        </div>

                        <span className="flex items-center gap-1">
                          {p.difficulty && <DifficultyBadge difficulty={p.difficulty} />}
                          <ProblemNotesDialog sheetId={sheet.id} problem={p} />
                          <button
                            type="button"
                            aria-pressed={starred}
                            aria-label={`Star ${p.title} for revision`}
                            onClick={() => toggleStar(sheet.id, p.id)}
                            className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                          >
                            <Star className={cn("size-4", starred && "fill-amber text-clay")} />
                          </button>
                          <button
                            type="button"
                            title={`Delete ${p.title} from sheet`}
                            aria-label={`Delete ${p.title} from sheet`}
                            onClick={() => removeProblemFromSheet(sheet.id, p.id)}
                            className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </span>
                      </li>
                    );
                  };

                  if (topic.shown.length === 0 && groupBy !== "topic") {
                    return (
                      <ul className="divide-y border-t">
                        <li className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 text-xs text-muted-foreground">
                          <span>
                            No questions in <span className="font-semibold">{topic.name}</span> yet.
                            Drag &amp; drop a question here or add one.
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              openAddQuestionDialog(
                                topic.name === "Easy" ||
                                  topic.name === "Medium" ||
                                  topic.name === "Hard"
                                  ? { difficulty: topic.name }
                                  : undefined,
                              )
                            }
                            className="h-7 rounded-full px-2.5 text-xs"
                          >
                            <Plus className="size-3" /> Add question
                          </Button>
                        </li>
                      </ul>
                    );
                  }

                  if (groupBy === "difficulty") {
                    return (
                      <ul className="divide-y border-t">
                        {topic.shown.map((p, pIdx) => renderProblemRow(p, pIdx))}
                      </ul>
                    );
                  }

                  if (topic.shown.length === 0 && draggingId === null) {
                    return (
                      <ul className="divide-y border-t">
                        <li className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 text-xs text-muted-foreground">
                          <span>
                            No questions in <span className="font-semibold">{topic.name}</span> yet.
                            Drag &amp; drop a question here or add one.
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openAddQuestionDialog({ topic: topic.name })}
                            className="h-7 rounded-full px-2.5 text-xs"
                          >
                            <Plus className="size-3" /> Add question
                          </Button>
                        </li>
                      </ul>
                    );
                  }

                  const diffBuckets = (["Easy", "Medium", "Hard", "Unrated"] as const).filter(
                    (bucket) => {
                      const hasShown = topic.shown.some(
                        (p) => (p.difficulty ?? "Unrated") === bucket,
                      );
                      return hasShown || (draggingId !== null && bucket !== "Unrated");
                    },
                  );

                  return (
                    <div className="divide-y border-t">
                      {diffBuckets.map((bucket) => {
                        const bucketAll = topic.all.filter(
                          (p) => (p.difficulty ?? "Unrated") === bucket,
                        );
                        const bucketShown = topic.shown.filter(
                          (p) => (p.difficulty ?? "Unrated") === bucket,
                        );
                        const bucketDone = bucketAll.filter(isDone).length;
                        const diffKey = `${topic.name}::${bucket}`;
                        const isDiffOpen = Boolean(openDiffs[diffKey]);
                        const isDiffDropTarget = dragOverDiff === diffKey;
                        const targetDiff: Difficulty | null =
                          bucket === "Unrated" ? null : bucket;

                        return (
                          <div
                            key={diffKey}
                            onDragOver={(e: DragEvent<HTMLDivElement>) => {
                              if (!draggingId) return;
                              e.preventDefault();
                              e.stopPropagation();
                              e.dataTransfer.dropEffect = "move";
                              if (dragOverSection !== topic.name) setDragOverSection(topic.name);
                              if (dragOverDiff !== diffKey) setDragOverDiff(diffKey);
                            }}
                            onDragLeave={(e: DragEvent<HTMLDivElement>) => {
                              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                setDragOverDiff((prev) => (prev === diffKey ? null : prev));
                              }
                            }}
                            onDrop={(e: DragEvent<HTMLDivElement>) => {
                              if (!draggingId) return;
                              e.preventDefault();
                              e.stopPropagation();
                              applySectionDrop(topic.name, undefined, targetDiff);
                            }}
                            className={cn(isDiffDropTarget && "bg-clay/5")}
                          >
                            <div className="flex items-center justify-between gap-2 bg-muted/25 px-5 py-2.5 transition-colors hover:bg-muted/40 sm:px-6">
                              <button
                                type="button"
                                aria-expanded={isDiffOpen}
                                aria-label={`Toggle ${bucket} questions in ${topic.name}`}
                                onClick={() =>
                                  setOpenDiffs((prev) => ({
                                    ...prev,
                                    [diffKey]: !isDiffOpen,
                                  }))
                                }
                                className="flex min-w-0 flex-1 items-center gap-2.5 text-left active:scale-[0.99] transition-transform duration-150"
                              >
                                <ChevronDown
                                  className={cn(
                                    "size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out",
                                    !isDiffOpen && "-rotate-90",
                                  )}
                                />
                                {bucket === "Unrated" ? (
                                  <span className="rounded-full border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                                    Unrated
                                  </span>
                                ) : (
                                  <DifficultyBadge difficulty={bucket} />
                                )}
                                <span className="font-mono text-xs text-muted-foreground">
                                  {bucketDone}/{bucketAll.length}
                                </span>
                                {isDiffDropTarget && (
                                  <span className="rounded-full bg-clay/15 px-2 py-0.5 font-mono text-[11px] font-medium text-clay">
                                    Drop to set {bucket}
                                  </span>
                                )}
                              </button>
                              {bucket !== "Unrated" && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    openAddQuestionDialog({
                                      topic: topic.name,
                                      difficulty: bucket,
                                    })
                                  }
                                  className="h-7 rounded-full px-2 text-xs text-muted-foreground hover:text-foreground"
                                >
                                  <Plus className="size-3" /> Add {bucket}
                                </Button>
                              )}
                            </div>
                            {isDiffOpen && (
                              <ul className="divide-y border-t animate-in fade-in-0 slide-in-from-top-1 duration-150">
                                {bucketShown.length === 0 ? (
                                  <li className="px-6 py-3 text-xs text-muted-foreground">
                                    Drop a question here to move it to {topic.name} ({bucket}).
                                  </li>
                                ) : (
                                  bucketShown.map((p, pIdx) =>
                                    renderProblemRow(p, pIdx, targetDiff),
                                  )
                                )}
                              </ul>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                  </div>
                )}
              </section>
            );
          })}
      </div>

      <Dialog open={Boolean(matchPreview)} onOpenChange={(open) => !open && setMatchPreview(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-clay" />
              Closest LeetCode Match Found
            </DialogTitle>
            <DialogDescription>
              Choose whether to replace the primary link for{" "}
              <span className="font-medium text-foreground">{matchPreview?.problem.title}</span>{" "}
              with this LeetCode match, or leave the original link as it is.
            </DialogDescription>
          </DialogHeader>
          {matchPreview && (
            <div className="space-y-3 text-sm">
              <div className="rounded-2xl border bg-muted/35 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a
                    href={matchPreview.result.leetcodeUrl || "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-clay hover:underline"
                  >
                    {matchPreview.result.leetcodeTitle || matchPreview.result.title}
                    <ArrowUpRight className="size-3.5" />
                  </a>
                  {matchPreview.result.matchConfidence && (
                    <span className="rounded-full bg-clay/15 px-2 py-0.5 font-mono text-[11px] text-clay">
                      {matchPreview.result.matchConfidence} match
                    </span>
                  )}
                </div>
                {(matchPreview.result.leetcodeTags?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {matchPreview.result.leetcodeTags?.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border bg-card px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                {matchPreview.result.note && (
                  <p className="text-xs text-muted-foreground">{matchPreview.result.note}</p>
                )}
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => {
                if (matchPreview) {
                  setProblemLinkChoice(sheet.id, matchPreview.problem.id, "original");
                }
                setMatchPreview(null);
              }}
            >
              Keep original link
            </Button>
            <Button
              type="button"
              className="rounded-full"
              onClick={() => {
                if (matchPreview) {
                  setProblemLinkChoice(sheet.id, matchPreview.problem.id, "matched");
                }
                setMatchPreview(null);
              }}
            >
              Replace with LeetCode
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addQOpen} onOpenChange={setAddQOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add question</DialogTitle>
            <DialogDescription>
              Every question requires a valid link, a topic, and a difficulty rating.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleCreateQuestion();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="add-q-url">Question link *</Label>
              <Input
                id="add-q-url"
                type="url"
                required
                value={addQUrl}
                onChange={(e) => setAddQUrl(e.target.value)}
                placeholder="https://leetcode.com/problems/two-sum/"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="add-q-title">Title (optional — derived from link if blank)</Label>
              <Input
                id="add-q-title"
                value={addQTitle}
                onChange={(e) => setAddQTitle(e.target.value)}
                placeholder="e.g. Two Sum"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="add-q-topic">Topic *</Label>
                <Input
                  id="add-q-topic"
                  list="sheet-topics-list"
                  required
                  value={addQTopic}
                  onChange={(e) => setAddQTopic(e.target.value)}
                  placeholder="e.g. Arrays"
                />
                <datalist id="sheet-topics-list">
                  {allTopicNames.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1.5">
                <Label>Difficulty *</Label>
                <Select
                  value={addQDifficulty}
                  onValueChange={(v) => setAddQDifficulty(v as Difficulty)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Easy">Easy</SelectItem>
                    <SelectItem value="Medium">Medium</SelectItem>
                    <SelectItem value="Hard">Hard</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {addQError && <p className="text-xs text-destructive">{addQError}</p>}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddQOpen(false)}
                className="rounded-full"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={addQSaving} className="rounded-full">
                {addQSaving ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> Adding…
                  </>
                ) : (
                  <>
                    <Plus className="size-4" /> Add question
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ConfirmButton(props: {
  label: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" className="rounded-full">
          {props.icon} {props.label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={props.onConfirm}>{props.label}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
