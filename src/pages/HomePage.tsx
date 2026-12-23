import { Link } from "react-router-dom";
import { ArrowRight, Check, Flame, ListChecks, Star } from "lucide-react";
import { Logo } from "@/components/logo";
import { ProgressBar } from "@/components/progress-bits";
import { DotGrid } from "@/components/react-bits/dot-grid";
import { Button } from "@/components/ui/button";
import { BUILT_IN_SHEETS } from "@/lib/sheets";

const PREVIEW_ROWS = [
  { title: "Recyclable and Low Fat Products", done: true, tag: "Easy" },
  { title: "Managers with at Least 5 Direct Reports", done: true, tag: "Medium" },
  { title: "Confirmation Rate", done: true, tag: "Medium" },
  { title: "Monthly Transactions I", done: false, tag: "Medium" },
  { title: "Department Top Three Salaries", done: false, tag: "Hard" },
];

const FEATURES = [
  {
    icon: ListChecks,
    title: "Every sheet, one checklist",
    body: "Problems are grouped by topic with difficulty and a direct link, so you always know what's next.",
  },
  {
    icon: Flame,
    title: "A streak that keeps you honest",
    body: "Solve at least one problem a day and watch the streak and your weekly activity grow.",
  },
  {
    icon: Star,
    title: "Star what to revise",
    body: "Mark the problems that tripped you up and filter down to just those before an interview.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <a
            href="#sheets"
            className="hidden rounded-full px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground sm:inline-block"
          >
            Sheets
          </a>
          <Button asChild className="rounded-full">
            <Link to="/dashboard">Open dashboard</Link>
          </Button>
        </nav>
      </header>

      <main>
        <section className="relative overflow-hidden">
          <DotGrid
            dotSize={3}
            gap={26}
            baseColor="#cfc6b9"
            activeColor="#c96a3b"
            proximity={150}
            shockRadius={220}
            shockStrength={6}
            className="mask-[radial-gradient(ellipse_at_top,black_30%,transparent_78%)]"
          />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-5 pb-20 pt-12 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pt-20">
            <div>
              <h1 className="text-5xl font-semibold leading-[1.04] sm:text-6xl lg:text-7xl">
                Finish the sheet,
                <br />
                <span className="text-clay">not just start it.</span>
              </h1>
              <p className="mt-6 max-w-lg text-lg text-muted-foreground">
                SheetStreak is a tracker for interview prep sheets. Tick problems off, see progress
                topic by topic, and keep the streak alive.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg" className="rounded-full px-7">
                  <Link to="/dashboard">
                    Start tracking <ArrowRight />
                  </Link>
                </Button>
                <span className="text-sm text-muted-foreground">
                  No sign-up. Saved in your browser.
                </span>
              </div>
            </div>

            <div className="relative">
              <div className="rounded-3xl border bg-card p-6 shadow-soft">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">SQL · 12 day streak</p>
                    <h2 className="mt-0.5 text-2xl font-semibold">SQL 50</h2>
                  </div>
                  <span className="font-mono text-3xl font-semibold tabular-nums text-clay">
                    62%
                  </span>
                </div>
                <ProgressBar percent={62} className="mt-4" />
                <ul className="mt-5 divide-y">
                  {PREVIEW_ROWS.map((row) => (
                    <li key={row.title} className="flex items-center gap-3 py-3">
                      <span
                        className={
                          row.done
                            ? "grid size-5 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground"
                            : "size-5 shrink-0 rounded-md border-2 border-input"
                        }
                      >
                        {row.done && <Check className="size-3.5" />}
                      </span>
                      <span
                        className={
                          row.done
                            ? "min-w-0 flex-1 truncate text-sm text-muted-foreground line-through"
                            : "min-w-0 flex-1 truncate text-sm font-medium"
                        }
                      >
                        {row.title}
                      </span>
                      <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs">
                        {row.tag}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="sheets" className="bg-ink text-cream">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <h2 className="max-w-xl text-4xl font-semibold sm:text-5xl">
              The sheets everyone recommends, already loaded.
            </h2>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {BUILT_IN_SHEETS.map((sheet) => (
                <Link
                  key={sheet.id}
                  to={`/dashboard/${sheet.id}`}
                  className="group flex flex-col rounded-3xl border border-sidebar-border bg-sidebar-accent p-6 transition-colors hover:border-amber"
                >
                  <span className="text-xs font-medium text-sage">{sheet.kind}</span>
                  <h3 className="mt-2 text-2xl font-semibold">{sheet.name}</h3>
                  <p className="mt-2 flex-1 text-sm text-cream/75">{sheet.tagline}</p>
                  <div className="mt-6 flex items-end justify-between">
                    <span className="font-mono text-4xl font-semibold tabular-nums text-amber">
                      {sheet.problems.length}
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm font-medium">
                      Track it
                      <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
            <p className="mt-6 text-sm text-cream/70">
              Following a different sheet? Paste its problems and track it the same way.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20">
          <div className="grid gap-10 md:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title}>
                <span className="grid size-12 place-items-center rounded-2xl bg-accent text-ink">
                  <f.icon className="size-5" />
                </span>
                <h3 className="mt-5 text-xl font-bold">{f.title}</h3>
                <p className="mt-2 text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-20">
          <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-ink p-8 text-cream sm:flex-row sm:items-center sm:p-12">
            <h2 className="max-w-md text-3xl font-semibold sm:text-4xl">
              One problem today is how the sheet gets done.
            </h2>
            <Button
              asChild
              size="lg"
              variant="secondary"
              className="rounded-full bg-amber px-7 text-ink hover:bg-amber/90"
            >
              <Link to="/dashboard">
                Open dashboard <ArrowRight />
              </Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted-foreground">
          <Logo />
          <span>Your progress stays in this browser.</span>
        </div>
      </footer>
    </div>
  );
}
