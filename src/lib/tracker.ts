import { slugify, type Problem, type Sheet } from "./sheets";

export type TrackerState = {
  /** `${sheetId}::${problemId}` -> time it was ticked off */
  done: Record<string, number>;
  starred: Record<string, boolean>;
  /** `${problemId}` -> shared note across all copies */
  notes?: Record<string, string>;
  /** `${sheetId}::${problemId}` -> sheet-specific note */
  sheetNotes?: Record<string, string>;
  custom: Sheet[];
};

export const EMPTY_STATE: TrackerState = {
  done: {},
  starred: {},
  notes: {},
  sheetNotes: {},
  custom: [],
};

export const problemKey = (sheetId: string, problemId: string) => `${sheetId}::${problemId}`;

export function sheetProgress(sheet: Sheet, done: Record<string, number>) {
  const total = sheet.problems.length;
  const solved = sheet.problems.filter(
    (p) => done[problemKey(sheet.id, p.id)] !== undefined,
  ).length;
  return { solved, total, percent: total === 0 ? 0 : Math.round((solved / total) * 100) };
}

export function dayKey(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Consecutive days with at least one solve, ending today (or yesterday if nothing solved yet today). */
export function computeStreak(timestamps: number[], now: number): number {
  const days = new Set(timestamps.map(dayKey));
  const cursor = new Date(now);
  cursor.setHours(12, 0, 0, 0);
  if (!days.has(dayKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor.getTime()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function lastDays(timestamps: number[], now: number, count = 7) {
  const counts = new Map<string, number>();
  for (const ts of timestamps) counts.set(dayKey(ts), (counts.get(dayKey(ts)) ?? 0) + 1);
  const out: { key: string; label: string; count: number }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = dayKey(d.getTime());
    out.push({
      key,
      label: d.toLocaleDateString("en-US", { weekday: "short" }),
      count: counts.get(key) ?? 0,
    });
  }
  return out;
}

/** One problem per line. A line starting with "#" starts a new topic. */
export function parseCustomProblems(text: string): Problem[] {
  const problems: Problem[] = [];
  const seen = new Set<string>();
  let topic = "Problems";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      topic = line.replace(/^#+\s*/, "") || "Problems";
      continue;
    }
    let id = slugify(line) || `problem-${problems.length + 1}`;
    while (seen.has(id)) id = `${id}-2`;
    seen.add(id);
    problems.push({ id, title: line, topic });
  }
  return problems;
}
