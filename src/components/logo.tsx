import { cn } from "@/lib/utils";

export function Logo({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden="true">
        <rect width="32" height="32" rx="8" className={onDark ? "fill-cream" : "fill-ink"} />
        <rect x="7" y="8" width="18" height="4" rx="2" className="fill-amber" />
        <rect x="7" y="14" width="13" height="4" rx="2" className="fill-clay" />
        <rect
          x="7"
          y="20"
          width="8"
          height="4"
          rx="2"
          className={onDark ? "fill-ink" : "fill-cream"}
        />
      </svg>
      <span className="font-display text-lg font-bold tracking-tight">SheetStreak</span>
    </span>
  );
}
