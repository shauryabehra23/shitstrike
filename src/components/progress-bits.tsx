import { cn } from "@/lib/utils";
import type { Difficulty } from "@/lib/sheets";

export function ProgressBar({ percent, className }: { percent: number; className?: string }) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className="h-full rounded-full bg-clay transition-[width] duration-500"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

export function ProgressRing({ percent, size = 112 }: { percent: number; size?: number }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" className="stroke-muted" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * percent) / 100}
          className="stroke-clay transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-mono text-xl font-semibold tabular-nums">
        {percent}%
      </span>
    </div>
  );
}

const DIFF_STYLE: Record<Difficulty, string> = {
  Easy: "bg-sage/30 text-ink",
  Medium: "bg-amber/35 text-ink",
  Hard: "bg-brown text-primary-foreground",
};

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        DIFF_STYLE[difficulty],
      )}
    >
      {difficulty}
    </span>
  );
}
