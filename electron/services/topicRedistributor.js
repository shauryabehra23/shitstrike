import { titleFromSlug } from "../db.js";
import { searchGfgProblem } from "./gemini.js";
import { fetchLeetCodeProblem, searchLeetCodeProblem } from "./leetcode.js";

const KEYWORD_TOPIC_RULES = [
  { topic: "Recursion", re: /\b(recursion|recursive|print\s+1\s+to\s+n|print\s+n\s+to\s+1|factorial|fibonacci|backtrack|subsequence|subset|n-queens|sudoku|rat\s+in\s+a\s+maze)\b/i },
  { topic: "Sorting", re: /\b(merge\s+sort|quick\s+sort|bubble\s+sort|insertion\s+sort|selection\s+sort|heap\s+sort|counting\s+sort|radix\s+sort|sort\s+an\s+array)\b/i },
  { topic: "Dynamic Programming", re: /\b(dp|knapsack|longest\s+common|edit\s+distance|coin\s+change|climbing\s+stairs|house\s+robber|mcm|matrix\s+chain|lis|lcs|partition\s+equal)\b/i },
  { topic: "Graphs", re: /\b(graph|bfs|dfs|dijkstra|bellman|floyd|kruskal|prim|topological|bipartite|connected\s+component|rotten\s+oranges|islands|word\s+ladder|course\s+schedule)\b/i },
  { topic: "Trees", re: /\b(binary\s+tree|bst|binary\s+search\s+tree|inorder|preorder|postorder|level\s+order|lca|lowest\s+common\s+ancestor|diameter\s+of|symmetric\s+tree)\b/i },
  { topic: "Tries", re: /\b(trie|prefix\s+tree)\b/i },
  { topic: "Heaps", re: /\b(heap|priority\s+queue|kth\s+largest|kth\s+smallest|top\s+k|median\s+from\s+data)\b/i },
  { topic: "Linked List", re: /\b(linked\s+list|doubly\s+linked|cycle\s+in\s+a\s+list|reverse\s+nodes|merge\s+two\s+sorted\s+lists)\b/i },
  { topic: "Stack & Queue", re: /\b(stack|queue|next\s+greater|valid\s+parentheses|largest\s+rectangle|lru\s+cache|lfu\s+cache|sliding\s+window\s+maximum)\b/i },
  { topic: "Binary Search", re: /\b(binary\s+search|lower\s+bound|upper\s+bound|search\s+insert|rotated\s+sorted|koko|book\s+allocation|aggressive\s+cows|peak\s+element)\b/i },
  { topic: "Sliding Window", re: /\b(sliding\s+window|longest\s+substring|max\s+consecutive\s+ones|minimum\s+window)\b/i },
  { topic: "Two Pointers", re: /\b(two\s+pointers|3sum|4sum|trapping\s+rain|container\s+with\s+most|remove\s+duplicates)\b/i },
  { topic: "Bit Manipulation", re: /\b(bit\s+manipulation|xor|set\s+bits|power\s+of\s+two|single\s+number|bitmask)\b/i },
  { topic: "Greedy", re: /\b(greedy|activity\s+selection|fractional\s+knapsack|job\s+sequencing|jump\s+game|lemonade\s+change|assign\s+cookies|n\s+meetings)\b/i },
  { topic: "Strings", re: /\b(string|palindrome|anagram|atoi|rabin\s+karp|kmp|z-function|roman\s+to\s+integer|reverse\s+words)\b/i },
  { topic: "Hashing", re: /\b(hash|frequency|two\s+sum|longest\s+consecutive\s+sequence)\b/i },
  { topic: "Math", re: /\b(gcd|hcf|lcm|prime|armstrong|palindrome\s+number|count\s+digits|reverse\s+a\s+number|divisors|sum\s+of\s+first\s+n)\b/i },
  { topic: "Arrays", re: /\b(array|subarray|kadane|matrix|rotate\s+image|spiral|pascal|majority\s+element|second\s+largest|largest\s+element|move\s+zeroes)\b/i },
];

function normalizeTopicComparison(topic) {
  return String(topic || "")
    .toLowerCase()
    .replace(/s$/, "")
    .trim();
}

function inferFromTufUrlAndTitle(url, title) {
  const combined = `${title || ""} ${url || ""}`;
  for (const rule of KEYWORD_TOPIC_RULES) {
    if (rule.re.test(combined)) {
      return rule.topic;
    }
  }
  return null;
}

function extractLcSlugFromProblem(p) {
  for (const u of [p.leetcodeUrl, p.leetcode_url, p.url, p.sourceUrl, p.source_url]) {
    const m = String(u || "").match(/leetcode\.com\/problems\/([^/?#]+)/i);
    if (m?.[1]) return m[1].toLowerCase();
  }
  return null;
}

function extractGfgQueryFromProblem(p) {
  for (const u of [p.gfgUrl, p.gfg_url, p.url, p.sourceUrl, p.source_url]) {
    const m = String(u || "").match(/geeksforgeeks\.org\/problems\/([^/?#]+)/i);
    if (m?.[1]) {
      return titleFromSlug(m[1].replace(/-\d{4,}$/, ""));
    }
  }
  return null;
}

function extractTufUrlFromProblem(p) {
  for (const u of [p.tufUrl, p.tuf_url, p.sourceUrl, p.source_url, p.url]) {
    if (typeof u === "string" && u.includes("takeuforward.org")) return u;
  }
  return null;
}

/**
 * Queries a TakeUForward page directly for its problem name, topic clues, and difficulty estimate.
 */
export async function fetchTufProblemDetails(url) {
  if (!url || !String(url).includes("takeuforward.org")) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; SheetStreak/1.0)" },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const html = await res.text();
    let name = null;
    let extraText = "";
    let difficulty = null;

    const probIdx = html.indexOf("initialProblemData");
    if (probIdx !== -1) {
      const slice = html.slice(probIdx, probIdx + 6000).replace(/\\"/g, '"');
      const nameMatch = slice.match(/"problem"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]+)"/i);
      if (nameMatch?.[1]) name = nameMatch[1].trim();
      const durMatch = slice.match(/"estDurationSeconds"\s*:\s*(\d+)/i);
      if (durMatch?.[1]) {
        const secs = Number(durMatch[1]);
        if (secs > 0 && secs <= 1800) difficulty = "Easy";
        else if (secs <= 3600) difficulty = "Medium";
        else if (secs > 3600) difficulty = "Hard";
      }
      const diffExplicit = slice.match(/"difficulty"\s*:\s*"(Easy|Medium|Hard)"/i);
      if (diffExplicit?.[1]) {
        const d = diffExplicit[1].toLowerCase();
        difficulty = d === "easy" ? "Easy" : d === "medium" ? "Medium" : "Hard";
      }
      const previewMatch = slice.match(/"freePreviewDescription"\s*:\s*"([\s\S]{0,600})"/i);
      if (previewMatch?.[1]) extraText += " " + previewMatch[1];
    }

    if (!name) {
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (titleMatch?.[1]) {
        name = titleMatch[1]
          .replace(/\s*[-|–—]\s*(DSA Practice|takeUforward|Striver).*$/i, "")
          .replace(/\s+/g, " ")
          .trim();
      }
    }

    const topic = inferFromTufUrlAndTitle(url, `${name || ""} ${extraText}`);
    return {
      name: name || null,
      topic: topic || null,
      difficulty,
    };
  } catch {
    return null;
  }
}

/**
 * Looks up a single TakeUForward problem's GeeksforGeeks counterpart (plus topic & difficulty from TUF + GFG).
 */
export async function findGfgCounterpartForTuf({ url, title, currentTopic, currentDifficulty }) {
  const tufInfo = url ? await fetchTufProblemDetails(url) : null;
  const searchTitle = tufInfo?.name || title || "";
  let gfg = searchTitle ? await searchGfgProblem(searchTitle) : null;

  // Retry without trailing words like "Sorting" -> "Sort" if initial search missed
  if (!gfg && searchTitle) {
    const simplified = searchTitle
      .replace(/\bsorting\b/gi, "sort")
      .replace(/\busing\s+recursion\b/gi, "")
      .trim();
    if (simplified && simplified !== searchTitle) {
      gfg = await searchGfgProblem(simplified);
    }
  }

  const tags = [
    ...(gfg?.tags || []),
    ...(tufInfo?.topic ? [tufInfo.topic] : []),
  ];
  const difficulty = currentDifficulty || gfg?.difficulty || tufInfo?.difficulty || null;
  const topic =
    currentTopic && currentTopic !== "Imported"
      ? currentTopic
      : tufInfo?.topic || gfg?.firstTag || "Imported";

  return {
    title: tufInfo?.name || title,
    gfgUrl: gfg?.url || null,
    gfgTitle: gfg?.title || null,
    difficulty,
    topic,
    tags,
  };
}

/**
 * Fetches topic tags (and missing difficulty) for a problem across LeetCode, GFG, and TUF,
 * then chooses the best topic tag. When `divideSection` is set to a non-"Imported" topic
 * (like "Arrays"), prefers a sub-topic tag different from `divideSection` so large sections split further.
 */
export async function resolveRedistributedTopic(problem, { divideSection = null } = {}) {
  const existingMeta = problem.metadata || {};
  const existingTags = [
    ...(Array.isArray(existingMeta.tags) ? existingMeta.tags : []),
    ...(Array.isArray(existingMeta.leetcodeTags) ? existingMeta.leetcodeTags : []),
    ...(Array.isArray(existingMeta.gfgTags) ? existingMeta.gfgTags : []),
  ].filter(Boolean);

  let fetchedTags = [...existingTags];
  let difficulty = problem.difficulty || null;

  const lcSlug = extractLcSlugFromProblem(problem);
  const gfgQuery = extractGfgQueryFromProblem(problem);
  const tufUrl = extractTufUrlFromProblem(problem);

  // Query TUF, LeetCode, and/or GFG APIs when tags or difficulty are missing (or to get richer sub-tags)
  if (fetchedTags.length < 2 || !difficulty) {
    const tufInfo = tufUrl ? await fetchTufProblemDetails(tufUrl) : null;
    if (tufInfo?.topic) fetchedTags.push(tufInfo.topic);
    if (!difficulty && tufInfo?.difficulty) difficulty = tufInfo.difficulty;

    if (lcSlug) {
      const lc = await fetchLeetCodeProblem(lcSlug);
      if (lc?.tags?.length) fetchedTags.push(...lc.tags);
      if (!difficulty && lc?.difficulty) difficulty = lc.difficulty;
    }

    const queryTitle = tufInfo?.name || gfgQuery || problem.title;
    if (gfgQuery || (!lcSlug && queryTitle)) {
      const gfg = await searchGfgProblem(queryTitle);
      if (gfg?.tags?.length) fetchedTags.push(...gfg.tags);
      if (!difficulty && gfg?.difficulty) difficulty = gfg.difficulty;
    }

    if (fetchedTags.length === 0 && queryTitle) {
      const lcSearch = await searchLeetCodeProblem(queryTitle);
      if (lcSearch?.tags?.length) fetchedTags.push(...lcSearch.tags);
      if (!difficulty && lcSearch?.difficulty) difficulty = lcSearch.difficulty;
    }
  }

  // Deduplicate tags preserving order
  const uniqueTags = [];
  const seenLower = new Set();
  for (const rawTag of fetchedTags) {
    const clean = String(rawTag || "").trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seenLower.has(lower)) continue;
    seenLower.add(lower);
    uniqueTags.push(clean);
  }

  const keywordGuess = inferFromTufUrlAndTitle(
    problem.tufUrl || problem.tuf_url || problem.sourceUrl || problem.source_url || problem.url,
    problem.title,
  );
  if (keywordGuess && !seenLower.has(keywordGuess.toLowerCase())) {
    uniqueTags.push(keywordGuess);
  }

  const divideNorm =
    divideSection && divideSection.toLowerCase() !== "imported"
      ? normalizeTopicComparison(divideSection)
      : null;

  let chosenTopic = null;
  if (divideNorm) {
    // Prefer a more specific tag different from the section being divided
    chosenTopic =
      uniqueTags.find((t) => normalizeTopicComparison(t) !== divideNorm) || uniqueTags[0] || null;
  } else {
    chosenTopic = uniqueTags[0] || null;
  }

  return {
    topic: chosenTopic || (problem.topic && problem.topic !== "Imported" ? problem.topic : "General DSA"),
    difficulty,
    tags: uniqueTags,
  };
}
