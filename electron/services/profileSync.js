const LEETCODE_GRAPHQL = "https://leetcode.com/graphql";

const PROFILE_QUERY = `
  query getUserProfile($username: String!, $limit: Int!) {
    matchedUser(username: $username) {
      username
      submitStatsGlobal {
        acSubmissionNum {
          difficulty
          count
        }
      }
      userCalendar {
        streak
        totalActiveDays
        submissionCalendar
      }
    }
    recentAcSubmissionList(username: $username, limit: $limit) {
      title
      titleSlug
      timestamp
    }
  }
`;

function dayKeyFromUnixSeconds(sec) {
  const d = new Date(Number(sec) * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function buildLast7DaysFromCalendar(calendarObj, nowMs = Date.now()) {
  const countsByDay = {};
  for (const [secStr, count] of Object.entries(calendarObj || {})) {
    const key = dayKeyFromUnixSeconds(secStr);
    countsByDay[key] = (countsByDay[key] || 0) + Number(count || 0);
  }

  const days = [];
  const base = new Date(nowMs);
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() - i));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
    days.push({
      key,
      label,
      count: countsByDay[key] || 0,
    });
  }
  return {
    days,
    todayCount: days[days.length - 1]?.count || 0,
  };
}

/**
 * Fetches public LeetCode profile stats, streak, 7-day calendar, and recent AC submissions.
 */
export async function fetchLeetCodeProfile(rawUsername) {
  const username = String(rawUsername || "")
    .trim()
    .replace(/^@/, "")
    .replace(/^https?:\/\/(www\.)?leetcode\.com\/(u\/)?/i, "")
    .replace(/\/.*$/, "");

  if (!username) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);

    const res = await fetch(LEETCODE_GRAPHQL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "SheetStreak/1.0",
        Referer: `https://leetcode.com/u/${username}/`,
      },
      body: JSON.stringify({
        query: PROFILE_QUERY,
        variables: { username, limit: 20 },
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);
    if (!res.ok) {
      return { username, error: `LeetCode returned HTTP ${res.status}` };
    }

    const json = await res.json();
    const user = json?.data?.matchedUser;
    if (!user) {
      return { username, error: `LeetCode user "${username}" not found.` };
    }

    const acList = user.submitStatsGlobal?.acSubmissionNum || [];
    const byDiff = {};
    for (const item of acList) {
      if (item?.difficulty) {
        byDiff[String(item.difficulty).toLowerCase()] = Number(item.count || 0);
      }
    }

    let calendarObj = {};
    try {
      calendarObj = JSON.parse(user.userCalendar?.submissionCalendar || "{}");
    } catch {
      calendarObj = {};
    }

    const { days, todayCount } = buildLast7DaysFromCalendar(calendarObj);
    const recentAccepted = Array.isArray(json?.data?.recentAcSubmissionList)
      ? json.data.recentAcSubmissionList
          .filter((s) => s?.titleSlug)
          .map((s) => ({
            title: String(s.title || s.titleSlug),
            slug: String(s.titleSlug).toLowerCase(),
            timestamp: Number(s.timestamp || 0) * 1000,
          }))
      : [];

    return {
      username: user.username || username,
      solved: {
        total: byDiff.all ?? (byDiff.easy || 0) + (byDiff.medium || 0) + (byDiff.hard || 0),
        easy: byDiff.easy || 0,
        medium: byDiff.medium || 0,
        hard: byDiff.hard || 0,
      },
      streak: Number(user.userCalendar?.streak || 0),
      totalActiveDays: Number(user.userCalendar?.totalActiveDays || 0),
      todayCount,
      last7Days: days,
      recentAccepted,
    };
  } catch (err) {
    return {
      username,
      error: err instanceof Error ? err.message : "Failed to fetch LeetCode profile",
    };
  }
}

/**
 * Fetches public GeeksforGeeks profile stats from the user's public profile page.
 */
export async function fetchGfgProfile(rawUsername) {
  const username = String(rawUsername || "")
    .trim()
    .replace(/^@/, "")
    .replace(/^https?:\/\/(www\.|auth\.)?geeksforgeeks\.org\/(user|profile)\//i, "")
    .replace(/\/.*$/, "");

  if (!username) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);

    const res = await fetch(`https://www.geeksforgeeks.org/profile/${encodeURIComponent(username)}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);
    if (res.status === 404) {
      return { username, error: `GFG user "${username}" not found.` };
    }
    if (!res.ok) {
      return { username, error: `GFG returned HTTP ${res.status}` };
    }

    const html = await res.text();
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (nextDataMatch?.[1]) {
      try {
        const nextData = JSON.parse(nextDataMatch[1]);
        const userInfo =
          nextData?.props?.pageProps?.userInfo ||
          nextData?.props?.pageProps?.userData ||
          nextData?.props?.pageProps?.initialState?.userProfile ||
          null;

        const totalSolved = Number(
          userInfo?.total_problems_solved ??
            nextData?.props?.pageProps?.userSubmissionsInfo?.count ??
            0,
        );
        const codingScore = Number(userInfo?.score ?? userInfo?.coding_score ?? 0);
        const streak = Number(
          userInfo?.pod_solved_current_streak ?? userInfo?.current_streak ?? 0,
        );

        const submissionsInfo = nextData?.props?.pageProps?.userSubmissionsInfo || {};
        const solvedSlugs = [];
        for (const diffGroup of Object.values(submissionsInfo)) {
          if (diffGroup && typeof diffGroup === "object" && !Array.isArray(diffGroup)) {
            for (const item of Object.values(diffGroup)) {
              if (item && typeof item === "object" && item.slug) {
                solvedSlugs.push(String(item.slug).toLowerCase());
              }
            }
          }
        }

        return {
          username,
          solved: {
            total: totalSolved || solvedSlugs.length,
            easy: Object.keys(submissionsInfo?.Easy || {}).length,
            medium: Object.keys(submissionsInfo?.Medium || {}).length,
            hard: Object.keys(submissionsInfo?.Hard || {}).length,
          },
          codingScore,
          streak,
          solvedSlugs: [...new Set(solvedSlugs)],
        };
      } catch {
        // Fall through to regex extraction
      }
    }

    // Fallback regex extraction from GFG HTML (supports Next.js App Router escaped \" keys)
    const solvedMatch = html.match(/\\?"total_problems_solved\\?"\s*:\s*(\d+)/i);
    const scoreMatch = html.match(/\\?"score\\?"\s*:\s*(\d+)/i);
    const streakMatch = html.match(/\\?"pod_solved_current_streak\\?"\s*:\s*(\d+)/i);

    if (!solvedMatch && !scoreMatch) {
      return {
        username,
        error: `Could not read public stats for GFG user "${username}".`,
      };
    }

    return {
      username,
      solved: {
        total: Number(solvedMatch?.[1] || 0),
        easy: 0,
        medium: 0,
        hard: 0,
      },
      codingScore: Number(scoreMatch?.[1] || 0),
      streak: Number(streakMatch?.[1] || 0),
      solvedSlugs: [],
    };
  } catch (err) {
    return {
      username,
      error: err instanceof Error ? err.message : "Failed to fetch GFG profile",
    };
  }
}

function computeStreakFromDayCounts(countsByDay, nowMs = Date.now()) {
  const base = new Date(nowMs);
  let streak = 0;
  for (let offset = 0; offset < 365; offset++) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() - offset));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    if ((countsByDay[key] || 0) > 0) {
      streak++;
    } else if (offset === 0) {
      // Allow streak to continue if user hasn't submitted today yet
      continue;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Fetches public Codeforces solved problem count, streak, and 7-day activity via official API.
 */
export async function fetchCodeforcesProfile(rawUsername) {
  const username = String(rawUsername || "")
    .trim()
    .replace(/^@/, "")
    .replace(/^https?:\/\/(www\.)?codeforces\.com\/profile\//i, "")
    .replace(/\/.*$/, "");

  if (!username) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(
      `https://codeforces.com/api/user.status?handle=${encodeURIComponent(username)}`,
      {
        headers: { "User-Agent": "SheetStreak/1.0" },
        signal: controller.signal,
      },
    );

    clearTimeout(timeout);
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.status !== "OK" || !Array.isArray(json?.result)) {
      return {
        username,
        error: json?.comment || `Codeforces user "${username}" not found.`,
      };
    }

    const solvedSet = new Set();
    const calendarObj = {};
    const countsByDay = {};
    for (const sub of json.result) {
      if (sub?.verdict !== "OK") continue;
      const prob = sub.problem || {};
      const key = `${prob.contestId ?? "x"}-${prob.index ?? prob.name ?? ""}`;
      solvedSet.add(key);
      if (sub.creationTimeSeconds) {
        const sec = String(sub.creationTimeSeconds);
        calendarObj[sec] = (calendarObj[sec] || 0) + 1;
        const dk = dayKeyFromUnixSeconds(sub.creationTimeSeconds);
        countsByDay[dk] = (countsByDay[dk] || 0) + 1;
      }
    }

    const { days, todayCount } = buildLast7DaysFromCalendar(calendarObj);
    const streak = computeStreakFromDayCounts(countsByDay);

    return {
      username,
      solved: {
        total: solvedSet.size,
        easy: 0,
        medium: 0,
        hard: 0,
      },
      streak,
      todayCount,
      last7Days: days,
    };
  } catch (err) {
    return {
      username,
      error: err instanceof Error ? err.message : "Failed to fetch Codeforces profile",
    };
  }
}

/**
 * Fetches public CodeChef total solved problems from the user's profile page.
 */
export async function fetchCodeChefProfile(rawUsername) {
  const username = String(rawUsername || "")
    .trim()
    .replace(/^@/, "")
    .replace(/^https?:\/\/(www\.)?codechef\.com\/users\//i, "")
    .replace(/\/.*$/, "");

  if (!username) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(`https://www.codechef.com/users/${encodeURIComponent(username)}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);
    if (res.status === 404) {
      return { username, error: `CodeChef user "${username}" not found.` };
    }
    if (!res.ok) {
      return { username, error: `CodeChef returned HTTP ${res.status}` };
    }

    const html = await res.text();
    const solvedMatch =
      html.match(/Total Problems Solved:\s*(\d+)/i) ||
      html.match(/Fully Solved\s*\((\d+)\)/i) ||
      html.match(/"fully_solved"\s*:\s*\{[^}]*"count"\s*:\s*(\d+)/i);

    if (!solvedMatch) {
      return {
        username,
        error: `Could not read public solved count for CodeChef user "${username}".`,
      };
    }

    return {
      username,
      solved: {
        total: Number(solvedMatch[1] || 0),
        easy: 0,
        medium: 0,
        hard: 0,
      },
      streak: 0,
    };
  } catch (err) {
    return {
      username,
      error: err instanceof Error ? err.message : "Failed to fetch CodeChef profile",
    };
  }
}

export async function fetchProfileForPlatform(platform, username) {
  switch (platform) {
    case "leetcode":
      return fetchLeetCodeProfile(username);
    case "gfg":
      return fetchGfgProfile(username);
    case "codeforces":
      return fetchCodeforcesProfile(username);
    case "codechef":
      return fetchCodeChefProfile(username);
    default:
      return { username, error: `Unsupported platform: ${platform}` };
  }
}

/**
 * Aggregates solved totals, streak, 7-day activity, and solved slugs across multiple linked profiles.
 */
export function aggregateProfileStats(profiles, nowMs = Date.now()) {
  const { days: baseDays } = buildLast7DaysFromCalendar({}, nowMs);
  const dayMap = new Map(baseDays.map((d) => [d.key, { ...d }]));

  const byPlatform = {
    leetcode: { count: 0, solved: 0 },
    gfg: { count: 0, solved: 0 },
    codeforces: { count: 0, solved: 0 },
    codechef: { count: 0, solved: 0 },
  };

  let totalSolved = 0;
  let totalEasy = 0;
  let totalMedium = 0;
  let totalHard = 0;
  let maxStreak = 0;
  let todayCount = 0;
  const recentAccepted = [];
  const solvedSlugs = new Set();

  for (const p of profiles || []) {
    const stats = p?.stats || p;
    if (!stats || stats.error) continue;

    const plat = p.platform;
    const solved = stats.solved || {};
    const t = Number(solved.total || 0);
    totalSolved += t;
    totalEasy += Number(solved.easy || 0);
    totalMedium += Number(solved.medium || 0);
    totalHard += Number(solved.hard || 0);
    maxStreak = Math.max(maxStreak, Number(stats.streak || 0));

    if (plat && byPlatform[plat]) {
      byPlatform[plat].count += 1;
      byPlatform[plat].solved += t;
    }

    if (Array.isArray(stats.last7Days)) {
      for (const d of stats.last7Days) {
        const entry = dayMap.get(d.key);
        if (entry) entry.count += Number(d.count || 0);
      }
      todayCount += Number(stats.todayCount || 0);
    }

    if (Array.isArray(stats.recentAccepted)) {
      for (const ac of stats.recentAccepted) recentAccepted.push(ac);
    }
    if (Array.isArray(stats.solvedSlugs)) {
      for (const s of stats.solvedSlugs) solvedSlugs.add(s);
    }
  }

  return {
    totalSolved,
    easy: totalEasy,
    medium: totalMedium,
    hard: totalHard,
    streak: maxStreak,
    todayCount,
    last7Days: Array.from(dayMap.values()),
    byPlatform,
    recentAccepted,
    solvedSlugs: Array.from(solvedSlugs),
  };
}
