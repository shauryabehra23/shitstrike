import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Flame, Plus } from "lucide-react";
import { useState } from "react";
import { PasteLinksDialog } from "@/components/paste-links-dialog";
import { ProfileSyncBar } from "@/components/profile-sync-bar";
import { ProgressBar } from "@/components/progress-bits";
import { useTracker } from "@/components/tracker-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { computeStreak, dayKey, lastDays, sheetProgress } from "@/lib/tracker";

export default function DashboardOverviewPage() {
  const { sheets, state, now, ready, profileSync, linkedProfiles, aggregatedStats } = useTracker();
  const stamps = Object.values(state.done);
  const progress = sheets.map((sheet) => ({ sheet, ...sheetProgress(sheet, state.done) }));
  const sheetSolved = progress.reduce((n, p) => n + p.solved, 0);
  const total = progress.reduce((n, p) => n + p.total, 0);
  const percent = total === 0 ? 0 : Math.round((sheetSolved / total) * 100);

  const hasLinkedProfiles = linkedProfiles.length > 0 && Boolean(aggregatedStats);
  const lcProfile = profileSync?.leetcode && !profileSync.leetcode.error ? profileSync.leetcode : null;
  const gfgProfile = profileSync?.gfg && !profileSync.gfg.error ? profileSync.gfg : null;
  const hasSyncedProfile = hasLinkedProfiles || Boolean(lcProfile || gfgProfile);

  const streak = ready
    ? hasLinkedProfiles
      ? aggregatedStats!.streak
      : hasSyncedProfile
        ? Math.max(lcProfile?.streak ?? 0, gfgProfile?.streak ?? 0)
        : computeStreak(stamps, now)
    : 0;
  const today = ready
    ? hasLinkedProfiles
      ? aggregatedStats!.todayCount
      : lcProfile?.todayCount ?? stamps.filter((t) => dayKey(t) === dayKey(now)).length
    : 0;
  const week = ready
    ? hasLinkedProfiles
      ? aggregatedStats!.last7Days
      : lcProfile?.last7Days ?? lastDays(stamps, now)
    : [];
  const peak = Math.max(1, ...week.map((d) => d.count));

  const profileSolvedTotal = hasLinkedProfiles
    ? aggregatedStats!.totalSolved
    : (lcProfile?.solved?.total ?? 0) + (gfgProfile?.solved?.total ?? 0);

  const profileSolvedHint = hasLinkedProfiles
    ? (
        [
          aggregatedStats!.byPlatform.leetcode.count > 0
            ? `LC ${aggregatedStats!.byPlatform.leetcode.solved}`
            : null,
          aggregatedStats!.byPlatform.gfg.count > 0
            ? `GFG ${aggregatedStats!.byPlatform.gfg.solved}`
            : null,
          aggregatedStats!.byPlatform.codeforces.count > 0
            ? `CF ${aggregatedStats!.byPlatform.codeforces.solved}`
            : null,
          aggregatedStats!.byPlatform.codechef.count > 0
            ? `CC ${aggregatedStats!.byPlatform.codechef.solved}`
            : null,
        ].filter(Boolean) as string[]
      ).join(" · ")
    : [
        lcProfile?.solved
          ? `LC ${lcProfile.solved.total} (${lcProfile.solved.easy}/${lcProfile.solved.medium}/${lcProfile.solved.hard})`
          : null,
        gfgProfile?.solved ? `GFG ${gfgProfile.solved.total}` : null,
      ]
        .filter(Boolean)
        .join(" · ");

  const stats = [
    {
      label: "Solved",
      value: String(hasSyncedProfile ? profileSolvedTotal : sheetSolved),
      hint: hasSyncedProfile ? profileSolvedHint || "across linked profiles" : `of ${total} problems`,
    },
    {
      label: "Sheets",
      value: `${percent}%`,
      hint: `${sheetSolved} / ${total} in sheets`,
    },
    {
      label: "Today",
      value: String(today),
      hint: hasSyncedProfile
        ? "submissions across profiles"
        : today === 0
          ? "solve one to keep going"
          : "nice work",
    },
  ];

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl font-semibold">Your sheets</h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <PasteLinksDialog />
          <AddSheetDialog variant="outline" />
        </div>
      </div>

      <ProfileSyncBar compact />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl bg-ink p-6 text-cream">
          <p className="inline-flex items-center gap-2 text-sm text-cream/75">
            <Flame className="size-4 text-amber" /> Streak
          </p>
          <p className="mt-3 font-mono text-5xl font-semibold text-amber" data-testid="streak">
            {streak}
          </p>
          <p className="mt-1 text-sm text-cream/75">
            {streak === 1 ? "day" : "days"} in a row
            {hasSyncedProfile ? " · from profile" : ""}
          </p>
        </div>
        {stats.map((s) => (
          <div key={s.label} className="rounded-3xl border bg-card p-6">
            <p className="text-sm text-muted-foreground">{s.label}</p>
            <p className="mt-3 font-mono text-5xl font-semibold" data-testid={`stat-${s.label}`}>
              {s.value}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{s.hint}</p>
          </div>
        ))}
      </section>

      <section className="rounded-3xl border bg-card p-6">
        <h2 className="text-xl font-bold">Last 7 days</h2>
        <div className="mt-6 flex h-32 items-end gap-3">
          {week.map((d) => (
            <div key={d.key} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
              <span className="font-mono text-xs text-muted-foreground">{d.count || ""}</span>
              <div
                className={d.count ? "w-full rounded-lg bg-clay" : "w-full rounded-lg bg-muted"}
                style={{ height: `${Math.max(6, (d.count / peak) * 100)}%` }}
              />
              <span className="text-xs text-muted-foreground">{d.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {progress.map(({ sheet, solved: s, total: t, percent: pct }) => (
          <Link
            key={sheet.id}
            to={`/dashboard/${sheet.id}`}
            className="group rounded-3xl border bg-card p-6 transition-shadow hover:shadow-soft"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate">{sheet.kind}</p>
                <h3 className="mt-1 truncate text-2xl font-semibold">{sheet.name}</h3>
              </div>
              <span className="shrink-0 font-mono text-2xl font-semibold tabular-nums text-clay">
                {pct}%
              </span>
            </div>
            <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{sheet.tagline}</p>
            <ProgressBar percent={pct} className="mt-5" />
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="font-mono text-muted-foreground">
                {s} / {t} solved
              </span>
              <span className="inline-flex items-center gap-1 font-medium">
                {s === 0 ? "Start" : s === t ? "Review" : "Continue"}
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </Link>
        ))}
      </section>
    </div>
  );
}

function AddSheetDialog({ variant = "default" }: { variant?: "default" | "outline" }) {
  const { addSheet } = useTracker();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const id = await addSheet(name, text);
      if (!id) {
        setError("Give the sheet a name and at least one problem.");
        return;
      }
      setOpen(false);
      setName("");
      setText("");
      setError("");
      navigate(`/dashboard/${id}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} className="rounded-full">
          <Plus /> Add plain sheet
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Add your own sheet</DialogTitle>
            <DialogDescription>
              One problem title per line. Start a line with # to begin a new topic. (Use
              &ldquo;Paste links &amp; import&rdquo; to extract LeetCode &amp; TakeUForward URLs
              automatically.)
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="sheet-name">Sheet name</Label>
            <Input
              id="sheet-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Striver A2Z"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sheet-problems">Problems</Label>
            <Textarea
              id="sheet-problems"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              className="font-mono text-sm"
              placeholder={
                "# Arrays\nLargest Element\nSecond Largest Element\n# Sorting\nBubble Sort"
              }
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={submitting} className="rounded-full">
              {submitting ? "Creating…" : "Create sheet"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
