import { titleFromSlug } from "../db.js";

const LEETCODE_GRAPHQL = "https://leetcode.com/graphql";

const QUESTION_QUERY = `
  query questionTitle($titleSlug: String!) {
    question(titleSlug: $titleSlug) {
      questionId
      questionFrontendId
      title
      titleSlug
      difficulty
      topicTags {
        name
      }
    }
  }
`;

const SEARCH_QUERY = `
  query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
    problemsetQuestionList: questionList(
      categorySlug: $categorySlug
      limit: $limit
      skip: $skip
      filters: $filters
    ) {
      questions: data {
        title
        titleSlug
        difficulty
        paidOnly: isPaidOnly
        topicTags {
          name
        }
      }
    }
  }
`;

/**
 * Queries LeetCode's public GraphQL API for problem metadata by slug.
 * Pass `strict = true` when verifying an AI-suggested slug so non-existent slugs return null.
 */
export async function fetchLeetCodeProblem(slug, { strict = false } = {}) {
  if (!slug) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(LEETCODE_GRAPHQL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "SheetStreak/1.0",
        Referer: `https://leetcode.com/problems/${slug}/`,
      },
      body: JSON.stringify({
        query: QUESTION_QUERY,
        variables: { titleSlug: slug },
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`LeetCode HTTP ${res.status}`);
    }

    const json = await res.json();
    const q = json?.data?.question;
    if (!q || !q.title) {
      if (strict) return null;
      return {
        title: titleFromSlug(slug),
        slug,
        difficulty: null,
        tags: [],
        leetcodeUrl: `https://leetcode.com/problems/${slug}/`,
        resolvedVia: "slug-fallback",
      };
    }

    return {
      title: q.title,
      slug: q.titleSlug || slug,
      difficulty: q.difficulty || null,
      tags: Array.isArray(q.topicTags) ? q.topicTags.map((t) => t.name) : [],
      leetcodeUrl: `https://leetcode.com/problems/${q.titleSlug || slug}/`,
      resolvedVia: "leetcode-graphql",
    };
  } catch {
    if (strict) return null;
    return {
      title: titleFromSlug(slug),
      slug,
      difficulty: null,
      tags: [],
      leetcodeUrl: `https://leetcode.com/problems/${slug}/`,
      resolvedVia: "slug-fallback",
    };
  }
}

/**
 * Searches LeetCode's problem list by keyword/title and returns the closest match,
 * optionally ranking candidates by overlap with preferred topic tags.
 */
export async function searchLeetCodeProblem(keyword, { preferredTags = [] } = {}) {
  const cleaned = String(keyword || "")
    .replace(/\b(striver|tuf|takeuforward|dp\s*\d+|lec\s*\d+|step\s*\d+|tutorial|problem|in\s+an\s+array)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(LEETCODE_GRAPHQL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "SheetStreak/1.0",
        Referer: "https://leetcode.com/problemset/",
      },
      body: JSON.stringify({
        query: SEARCH_QUERY,
        variables: {
          categorySlug: "",
          skip: 0,
          limit: 8,
          filters: { searchKeywords: cleaned },
        },
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);
    if (!res.ok) return null;

    const json = await res.json();
    const questions = json?.data?.problemsetQuestionList?.questions;
    if (!Array.isArray(questions) || questions.length === 0) return null;

    const normalizedPreferred = new Set(
      (Array.isArray(preferredTags) ? preferredTags : []).map((t) => String(t).toLowerCase().trim()),
    );

    let best = questions[0];
    let bestScore = -1;
    for (const q of questions) {
      if (!q?.titleSlug) continue;
      const tags = Array.isArray(q.topicTags) ? q.topicTags.map((t) => t.name) : [];
      const tagMatches = tags.filter((t) => normalizedPreferred.has(t.toLowerCase())).length;
      const score = tagMatches * 10 + (q.paidOnly ? 0 : 2);
      if (score > bestScore) {
        bestScore = score;
        best = q;
      }
    }
    if (!best?.titleSlug) return null;

    return {
      title: best.title,
      slug: best.titleSlug,
      difficulty: best.difficulty || null,
      tags: Array.isArray(best.topicTags) ? best.topicTags.map((t) => t.name) : [],
      leetcodeUrl: `https://leetcode.com/problems/${best.titleSlug}/`,
      resolvedVia: "leetcode-search",
    };
  } catch {
    return null;
  }
}

/**
 * Fetches <title> from a generic webpage (like GeeksforGeeks or TakeUForward) when needed.
 */
export async function fetchPageTitle(url) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url, {
      headers: { "User-Agent": "SheetStreak/1.0" },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (!match) return null;
    return match[1]
      .replace(/\s*[-|–—]\s*(GeeksforGeeks|LeetCode|takeUforward|Striver).*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  } catch {
    return null;
  }
}
