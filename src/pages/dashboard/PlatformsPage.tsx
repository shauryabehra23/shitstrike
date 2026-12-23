import { Link } from "react-router-dom";
import { ArrowUpRight, Code2, Search, Star } from "lucide-react";
import { useMemo, useState } from "react";
import { EmbeddableLink } from "@/components/iframe-link-modal";
import { PasteLinksDialog } from "@/components/paste-links-dialog";
import { ProblemNotesDialog } from "@/components/problem-notes-dialog";
import { ProfileSyncBar } from "@/components/profile-sync-bar";
import { DifficultyBadge, ProgressBar } from "@/components/progress-bits";
import { useTracker } from "@/components/tracker-provider";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Difficulty, Problem } from "@/lib/sheets";
import { problemKey } from "@/lib/tracker";
import { cn } from "@/lib/utils";

type PlatformFilter = "all" | "leetcode" | "gfg";
type StatusFilter = "all" | "todo" | "done" | "starred";

type PlatformProblemItem = {
  sheetId: string;
  sheetName: string;
  problem: Problem;
  hasLeetCode: boolean;
  hasGfg: boolean;
  leetcodeUrl?: string;
  gfgUrl?: string;
};

export default function PlatformsTrackerPage() {
  const { sheets, state, toggleDone, toggleStar, profileSync } = useTracker();

  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [diff, setDiff] = useState<"all" | Difficulty>("all");
  const [query, setQuery] = useState("");

  const items = useMemo<PlatformProblemItem[]>(() => {
    const list: PlatformProblemItem[] = [];
    for (const sheet of sheets) {
      for (const p of sheet.problems) {
        const lc =
          p.leetcodeUrl ||
          (p.url?.includes("leetcode.com") ? p.url : undefined) ||
          (p.sourceUrl?.includes("leetcode.com") ? p.sourceUrl : undefined);
        const gfg =
          p.gfgUrl ||
          (p.url?.includes("geeksforgeeks.org") ? p.url : undefined) ||
          (p.sourceUrl?.includes("geeksforgeeks.org") ? p.sourceUrl : undefined);

        if (!lc && !gfg) continue;
        list.push({
          sheetId: sheet.id,
          sheetName: sheet.name,
          problem: p,
          hasLeetCode: Boolean(lc),
          hasGfg: Boolean(gfg),
          ...(lc ? { leetcodeUrl: lc } : {}),
          ...(gfg ? { gfgUrl: gfg } : {}),
        });
      }
    }
    return list;
  }, [sheets]);

  const isDone = (item: PlatformProblemItem) =>
    state.done[problemKey(item.sheetId, item.problem.id)] !== undefined;
  const isStarred = (item: PlatformProblemItem) =>
    Boolean(state.starred[problemKey(item.sheetId, item.problem.id)]);

  const lcItems = items.filter((i) => i.hasLeetCode);
  const gfgItems = items.filter((i) => i.hasGfg);
  const lcSolved = lcItems.filter(isDone).length;
  const gfgSolved = gfgItems.filter(isDone).length;
  const lcPercent = lcItems.length ? Math.round((lcSolved / lcItems.length) * 100) : 0;
  const gfgPercent = gfgItems.length ? Math.round((gfgSolved / gfgItems.length) * 100) : 0;

  const q = query.trim().toLowerCase();
  const visible = items.filter((item) => {
    if (platform === "leetcode" && !item.hasLeetCode) return false;
    if (platform === "gfg" && !item.hasGfg) return false;
    if (status === "todo" && isDone(item)) return false;
    if (status === "done" && !isDone(item)) return false;
    if (status === "starred" && !isStarred(item)) return false;
    if (diff !== "all" && item.problem.difficulty !== diff) return false;
    if (
      q &&
      !item.problem.title.toLowerCase().includes(q) &&
      !item.problem.topic.toLowerCase().includes(q) &&
      !item.sheetName.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold">LeetCode &amp; GeeksforGeeks</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            All your LeetCode and GFG problems across every sheet, saved locally.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <PasteLinksDialog triggerLabel="Add LC / GFG links" />
        </div>
      </div>

      <section className="rounded-3xl border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-full bg-accent text-ink">
            <Code2 className="size-5" />
          </span>
          <div>
            <p className="font-semibold">Local-first profile tracker</p>
            <p className="text-xs text-muted-foreground">
              Link your coding handles below to sync solved counts and activity locally.
            </p>
          </div>
        </div>
        <ProfileSyncBar />
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-3xl border bg-card p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-clay">
                LeetCode
                {profileSync?.leetcode && !profileSync.leetcode.error
                  ? ` · @${profileSync.leetcode.username}`
                  : ""}
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold tabular-nums">
                {profileSync?.leetcode?.solved ? (
                  <>
                    {profileSync.leetcode.solved.total}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      solved on profile ({lcSolved}/{lcItems.length} in sheets)
                    </span>
                  </>
                ) : (
                  <>
                    {lcSolved} <span className="text-lg text-muted-foreground">/ {lcItems.length}</span>
                  </>
                )}
              </p>
              {profileSync?.leetcode?.solved && (
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  Easy {profileSync.leetcode.solved.easy} · Medium{" "}
                  {profileSync.leetcode.solved.medium} · Hard {profileSync.leetcode.solved.hard} ·
                  Streak {profileSync.leetcode.streak ?? 0}d
                </p>
              )}
            </div>
            <span className="font-mono text-2xl font-semibold tabular-nums text-clay">
              {lcPercent}%
            </span>
          </div>
          <ProgressBar percent={lcPercent} className="mt-4" />
        </div>

        <div className="rounded-3xl border bg-card p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate">
                GeeksforGeeks
                {profileSync?.gfg && !profileSync.gfg.error ? ` · @${profileSync.gfg.username}` : ""}
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold tabular-nums">
                {profileSync?.gfg?.solved ? (
                  <>
                    {profileSync.gfg.solved.total}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      solved on profile ({gfgSolved}/{gfgItems.length} in sheets)
                    </span>
                  </>
                ) : (
                  <>
                    {gfgSolved}{" "}
                    <span className="text-lg text-muted-foreground">/ {gfgItems.length}</span>
                  </>
                )}
              </p>
              {profileSync?.gfg?.solved && (
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  Score {profileSync.gfg.codingScore ?? 0} · POTD Streak{" "}
                  {profileSync.gfg.streak ?? 0}d
                </p>
              )}
            </div>
            <span className="font-mono text-2xl font-semibold tabular-nums text-clay">
              {gfgPercent}%
            </span>
          </div>
          <ProgressBar percent={gfgPercent} className="mt-4" />
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-full border bg-card p-1" role="group" aria-label="Platform">
          {(
            [
              { value: "all", label: "All platforms" },
              { value: "leetcode", label: "LeetCode" },
              { value: "gfg", label: "GeeksforGeeks" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setPlatform(tab.value)}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
                platform === tab.value
                  ? "bg-ink text-cream"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex rounded-full border bg-card p-1" role="group" aria-label="Status">
          {(
            [
              { value: "all", label: "All" },
              { value: "todo", label: "To do" },
              { value: "done", label: "Done" },
              { value: "starred", label: "Starred" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setStatus(tab.value)}
              className={cn(
                "rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                status === tab.value
                  ? "bg-ink text-cream"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Select value={diff} onValueChange={(v) => setDiff(v as "all" | Difficulty)}>
          <SelectTrigger className="w-36 rounded-full bg-card" aria-label="Filter by difficulty">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All difficulties</SelectItem>
            <SelectItem value="Easy">Easy</SelectItem>
            <SelectItem value="Medium">Medium</SelectItem>
            <SelectItem value="Hard">Hard</SelectItem>
          </SelectContent>
        </Select>

        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search problem, topic, or sheet"
            aria-label="Search problems"
            className="rounded-full bg-card pl-10"
          />
        </div>
      </section>

      <section className="overflow-hidden rounded-3xl border bg-card">
        {visible.length === 0 ? (
          <p className="p-10 text-center text-muted-foreground">
            No LeetCode or GeeksforGeeks problems match these filters.
          </p>
        ) : (
          <ul className="divide-y">
            {visible.map((item) => {
              const checked = isDone(item);
              const starred = isStarred(item);
              const primaryUrl = item.leetcodeUrl || item.gfgUrl;
              return (
                <li
                  key={`${item.sheetId}:${item.problem.id}`}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3.5 sm:px-6"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggleDone(item.sheetId, item.problem.id)}
                    aria-label={`Mark ${item.problem.title} as solved`}
                    className="size-5"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {primaryUrl ? (
                        <EmbeddableLink
                          href={primaryUrl}
                          modalTitle={item.problem.title}
                          className={cn(
                            "group inline-flex min-w-0 items-center gap-1 text-sm font-medium hover:text-clay",
                            checked && "text-muted-foreground line-through",
                          )}
                        >
                          <span className="truncate">{item.problem.title}</span>
                          <ArrowUpRight className="size-3.5 shrink-0 opacity-0 group-hover:opacity-100" />
                        </EmbeddableLink>
                      ) : (
                        <span className="truncate text-sm font-medium">{item.problem.title}</span>
                      )}

                      {item.leetcodeUrl && (
                        <EmbeddableLink
                          href={item.leetcodeUrl}
                          modalTitle={item.problem.title}
                          className="inline-flex items-center gap-0.5 rounded-full bg-amber/30 px-2 py-0.5 font-mono text-[11px] font-medium text-ink hover:bg-amber/50"
                        >
                          LC <ArrowUpRight className="size-2.5" />
                        </EmbeddableLink>
                      )}
                      {item.gfgUrl && (
                        <EmbeddableLink
                          href={item.gfgUrl}
                          modalTitle={item.problem.title}
                          className="inline-flex items-center gap-0.5 rounded-full bg-sage/35 px-2 py-0.5 font-mono text-[11px] font-medium text-ink hover:bg-sage/55"
                        >
                          GFG <ArrowUpRight className="size-2.5" />
                        </EmbeddableLink>
                      )}

                      <Link
                        to={`/dashboard/${item.sheetId}`}
                        className="rounded-full border px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        {item.sheetName} · {item.problem.topic}
                      </Link>
                    </div>
                  </div>
                  <span className="flex items-center gap-1.5">
                    {item.problem.difficulty && (
                      <DifficultyBadge difficulty={item.problem.difficulty} />
                    )}
                    <ProblemNotesDialog sheetId={item.sheetId} problem={item.problem} />
                    <button
                      type="button"
                      aria-pressed={starred}
                      aria-label={`Star ${item.problem.title} for revision`}
                      onClick={() => toggleStar(item.sheetId, item.problem.id)}
                      className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                    >
                      <Star className={cn("size-4", starred && "fill-amber text-clay")} />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
