import assert from "node:assert/strict";
import test from "node:test";
import { aggregateProfileStats, buildLast7DaysFromCalendar } from "../services/profileSync.js";

test("buildLast7DaysFromCalendar aggregates daily counts and todayCount", () => {
  const nowMs = Date.UTC(2026, 11, 22, 12, 0, 0); // 2026-12-22
  const todaySec = Math.floor(Date.UTC(2026, 11, 22, 8, 0, 0) / 1000);
  const twoDaysAgoSec = Math.floor(Date.UTC(2026, 11, 20, 15, 0, 0) / 1000);

  const { days, todayCount } = buildLast7DaysFromCalendar(
    {
      [String(todaySec)]: 3,
      [String(twoDaysAgoSec)]: 2,
    },
    nowMs,
  );

  assert.equal(days.length, 7);
  assert.equal(todayCount, 3);
  assert.equal(days[6].key, "2026-12-22");
  assert.equal(days[6].count, 3);
  assert.equal(days[4].key, "2026-12-20");
  assert.equal(days[4].count, 2);
});

test("aggregateProfileStats sums multiple LeetCode, GFG, Codeforces, and CodeChef accounts", () => {
  const agg = aggregateProfileStats([
    {
      platform: "leetcode",
      username: "lc_main",
      stats: { solved: { total: 120, easy: 50, medium: 55, hard: 15 }, streak: 12, todayCount: 2 },
    },
    {
      platform: "leetcode",
      username: "lc_alt",
      stats: { solved: { total: 45, easy: 20, medium: 20, hard: 5 }, streak: 3, todayCount: 1 },
    },
    {
      platform: "codeforces",
      username: "cf_user",
      stats: { solved: { total: 80, easy: 0, medium: 0, hard: 0 }, streak: 5, todayCount: 1 },
    },
    {
      platform: "codechef",
      username: "cc_user",
      stats: { solved: { total: 30, easy: 0, medium: 0, hard: 0 }, streak: 0 },
    },
    {
      platform: "gfg",
      username: "gfg_user",
      stats: { solved: { total: 50, easy: 25, medium: 20, hard: 5 }, streak: 4 },
    },
  ]);

  assert.equal(agg.totalSolved, 325);
  assert.equal(agg.byPlatform.leetcode.count, 2);
  assert.equal(agg.byPlatform.leetcode.solved, 165);
  assert.equal(agg.byPlatform.codeforces.solved, 80);
  assert.equal(agg.byPlatform.codechef.solved, 30);
  assert.equal(agg.byPlatform.gfg.solved, 50);
  assert.equal(agg.streak, 12);
});
