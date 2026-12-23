import { describe, expect, it } from "vitest";
import { BUILT_IN_SHEETS } from "@/lib/sheets";
import { computeStreak, parseCustomProblems, problemKey, sheetProgress } from "@/lib/tracker";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10).getTime();

describe("sheets", () => {
  it("SQL 50 has 50 problems and Blind 75 has 75, with unique ids", () => {
    const sql = BUILT_IN_SHEETS.find((s) => s.id === "sql-50")!;
    const blind = BUILT_IN_SHEETS.find((s) => s.id === "blind-75")!;
    expect(sql.problems).toHaveLength(50);
    expect(blind.problems).toHaveLength(75);
    for (const s of BUILT_IN_SHEETS) {
      expect(new Set(s.problems.map((p) => p.id)).size).toBe(s.problems.length);
    }
  });
});

describe("progress", () => {
  it("counts only this sheet's ticked problems", () => {
    const sql = BUILT_IN_SHEETS.find((s) => s.id === "sql-50")!;
    const [a, b] = sql.problems;
    const done = {
      [problemKey("sql-50", a!.id)]: 1,
      [problemKey("sql-50", b!.id)]: 1,
      [problemKey("blind-75", "two-sum")]: 1,
    };
    expect(sheetProgress(sql, done)).toEqual({ solved: 2, total: 50, percent: 4 });
  });
});

describe("streak", () => {
  it("counts consecutive days ending today", () => {
    expect(
      computeStreak([day(2026, 3, 8), day(2026, 3, 9), day(2026, 3, 10)], day(2026, 3, 10)),
    ).toBe(3);
  });
  it("stays alive when yesterday was solved but not yet today", () => {
    expect(computeStreak([day(2026, 3, 8), day(2026, 3, 9)], day(2026, 3, 10))).toBe(2);
  });
  it("resets after a missed day", () => {
    expect(computeStreak([day(2026, 3, 7)], day(2026, 3, 10))).toBe(0);
  });
});

describe("custom sheets", () => {
  it("reads one problem per line and # lines as topics", () => {
    const p = parseCustomProblems("# Graphs\nBFS\n\nDFS\n# DP\nKnapsack");
    expect(p.map((x) => [x.topic, x.title])).toEqual([
      ["Graphs", "BFS"],
      ["Graphs", "DFS"],
      ["DP", "Knapsack"],
    ]);
  });
});
