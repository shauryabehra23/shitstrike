import { GoogleGenAI } from "@google/genai";
import { slugify, titleFromSlug } from "../db.js";
import { fetchLeetCodeProblem, fetchPageTitle, searchLeetCodeProblem } from "./leetcode.js";

const deadModels = new Set([
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
]);

function resolveApiKey(overrideKey) {
  const userKey = String(overrideKey || "").trim();
  if (userKey && userKey !== "your_gemini_api_key_here") {
    return userKey;
  }

  // Only fall back to the server's GEMINI_API_KEY in development;
  // in production users supply their own key via x-gemini-api-key.
  if (process.env.NODE_ENV !== "production") {
    const devKey = String(process.env.GEMINI_API_KEY || "").trim();
    if (devKey && devKey !== "your_gemini_api_key_here") {
      return devKey;
    }
  }

  return null;
}

function getClient(overrideKey) {
  const apiKey = resolveApiKey(overrideKey);
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

export function isGeminiConfigured(overrideKey) {
  return Boolean(resolveApiKey(overrideKey));
}

export async function searchGfgProblem(keyword) {
  const cleaned = String(keyword || "")
    .replace(/\b(striver|tuf|takeuforward|dsa\s*practice|dp\s*\d+|lec\s*\d+|step\s*\d+|tutorial|problem|in\s+an\s+array|without\s+sorting)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://practiceapi.geeksforgeeks.org/api/vr/problems/?pageMode=explore&page=1&search=${encodeURIComponent(cleaned)}`,
      {
        headers: { "User-Agent": "SheetStreak/1.0" },
        signal: controller.signal,
      },
    );
    clearTimeout(timeout);
    if (!res.ok) return null;

    const json = await res.json();
    const results = Array.isArray(json?.results) ? json.results : [];
    if (results.length === 0) return null;

    const words = cleaned.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    let best = results[0];
    let bestScore = -1;
    for (const r of results.slice(0, 8)) {
      const name = String(r?.problem_name || "").toLowerCase();
      const score = words.filter((w) => name.includes(w)).length;
      if (score > bestScore) {
        bestScore = score;
        best = r;
      }
    }

    if (!best?.slug) return null;
    const topicTags = Array.isArray(best?.tags?.topic_tags) ? best.tags.topic_tags : [];
    return {
      title: best.problem_name || cleaned,
      url: `https://www.geeksforgeeks.org/problems/${best.slug}/1`,
      difficulty: ["Easy", "Medium", "Hard"].includes(best.difficulty) ? best.difficulty : null,
      firstTag: topicTags[0] || null,
      tags: topicTags,
    };
  } catch {
    return null;
  }
}

function extractLeetCodeSlug(urlOrSlug) {
  const val = String(urlOrSlug || "").trim();
  if (!val) return null;
  const match = val.match(/leetcode\.com\/problems\/([^/?#]+)/i);
  if (match) return match[1].toLowerCase();
  if (/^[a-z0-9-]+$/i.test(val)) return val.toLowerCase();
  return null;
}

/**
 * Uses Gemini API to analyze a TakeUForward link (plus fetched page title & surrounding context)
 * and look for the closest similar question on LeetCode first, then on GeeksforGeeks.
 * Also verifies Gemini's suggested LeetCode link against LeetCode's GraphQL API.
 */
export async function resolveTakeUForwardWithGemini({
  url,
  slug,
  hintTitle,
  topic,
  apiKeyOverride,
  batchState,
}) {
  const hasGoodHint = Boolean(hintTitle && hintTitle !== "Untitled Problem");
  const pageTitle = hasGoodHint ? null : await fetchPageTitle(url);
  const bestHint =
    (hasGoodHint ? hintTitle : "") ||
    pageTitle ||
    titleFromSlug(slug) ||
    "TakeUForward Problem";

  const client = getClient(apiKeyOverride);

  // If Gemini API key isn't configured or already failed in this batch, search LeetCode & GFG directly
  if (!client || batchState?.geminiFailed) {
    const queryText = pageTitle || hintTitle || titleFromSlug(slug);
    const [lcMatch, gfgMatch] = await Promise.all([
      searchLeetCodeProblem(queryText, { preferredTags: topic ? [topic] : [] }),
      searchGfgProblem(queryText),
    ]);
    const displayTitle = lcMatch?.title || gfgMatch?.title || bestHint;
    const fallbackTopic =
      topic && topic !== "Imported"
        ? topic
        : lcMatch?.tags?.[0] || gfgMatch?.firstTag || "Imported";
    return {
      title: displayTitle,
      difficulty: lcMatch?.difficulty || gfgMatch?.difficulty || null,
      topic: fallbackTopic,
      leetcodeTitle: lcMatch?.title || null,
      leetcodeUrl: lcMatch?.leetcodeUrl || null,
      leetcodeTags: lcMatch?.tags || [],
      matchConfidence: lcMatch ? "related" : null,
      gfgTitle: gfgMatch?.title || null,
      gfgUrl: gfgMatch?.url || null,
      note: batchState?.geminiFailed
        ? "Gemini unavailable; used LeetCode & GFG search fallback."
        : "Add a Gemini API key in .env or the import dialog for AI semantic + tag matching.",
      resolvedVia: batchState?.geminiFailed
        ? "gemini-error-fallback"
        : lcMatch || gfgMatch
          ? "heuristic-search"
          : "fallback-no-key",
    };
  }

  const configuredModel = String(process.env.GEMINI_MODEL || "").trim();
  const primaryModel =
    !configuredModel || deadModels.has(configuredModel)
      ? "gemini-3.5-flash-lite"
      : configuredModel;
  const candidateModels = [
    ...new Set([primaryModel, "gemini-3.5-flash-lite", "gemini-3.8-flash"]),
  ].filter((m) => !deadModels.has(m));

  const prompt = `You are a competitive programming and DSA expert.
A user pasted a problem link:
URL: ${url}
URL Slug: ${slug || "unknown"}
Fetched Page Title: ${pageTitle || "unavailable"}
User Text Hint: ${hintTitle || "none"}
Topic Context: ${topic || "unknown"}

Tasks:
1. Understand the exact DSA or SQL problem this link teaches or solves, including its underlying algorithm, data structures, and expected LeetCode topic tags.
2. Find the closest / equivalent problem on LeetCode that matches both the problem's core logic/understanding AND its topic tags (give its exact official LeetCode problem title, titleSlug, https://leetcode.com/problems/<slug>/ URL, and matchConfidence: "exact" if identical problem, "close" if same core problem with minor framing differences, or "related" if closest tag/pattern match; use null only if no similar LeetCode problem exists).
3. Find the closest / equivalent problem on GeeksforGeeks (give its exact GFG problem title and direct https://www.geeksforgeeks.org/problems/<slug>/1 URL).
4. Classify its difficulty ("Easy", "Medium", or "Hard"), a concise DSA topic, and 2-5 expected LeetCode topic tags (e.g. ["Array", "Dynamic Programming", "Kadane's Algorithm"]).

Respond ONLY with valid JSON matching this schema:
{
  "title": "string",
  "difficulty": "Easy" | "Medium" | "Hard",
  "topic": "string",
  "expectedTags": ["string"],
  "matchConfidence": "exact" | "close" | "related" | null,
  "leetcodeTitle": "string or null",
  "leetcodeSlug": "string or null",
  "leetcodeUrl": "string or null",
  "gfgTitle": "string or null",
  "gfgUrl": "string or null",
  "note": "one short sentence explaining the LeetCode & GFG match and tag alignment"
}`;

  try {
    let response = null;
    let usedModel = null;
    let lastErr = null;
    for (const model of candidateModels) {
      try {
        console.log("[Gemini] Request:", { model, url, slug, hintTitle, topic });
        console.log("[Gemini] Prompt:\n" + prompt);
        response = await client.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        });
        usedModel = model;
        if (batchState) batchState.consecutiveFailures = 0;
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[Gemini] Model error:", { model, url, error: msg });
        if (/404|NOT_FOUND|no longer available/i.test(msg)) {
          deadModels.add(model);
        }
        // Abort immediately only on invalid/unauthorized API key; otherwise try next fallback model
        if (/API_KEY_INVALID|invalid api key|permission_denied|401|403/i.test(msg)) {
          throw err;
        }
      }
    }
    if (!response) {
      throw lastErr || new Error("No Gemini model available");
    }

    const rawText = response.text?.trim() || "{}";
    console.log("[Gemini] Raw response:", { model: usedModel, url, rawText });
    const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned);
    const expectedTags = Array.isArray(parsed.expectedTags)
      ? parsed.expectedTags.map((t) => String(t).trim()).filter(Boolean)
      : [];

    // Verify Gemini's suggested LeetCode problem against LeetCode GraphQL so links never 404
    const candidateSlug =
      extractLeetCodeSlug(parsed.leetcodeSlug) || extractLeetCodeSlug(parsed.leetcodeUrl);
    let verifiedLc = candidateSlug
      ? await fetchLeetCodeProblem(candidateSlug, { strict: true })
      : null;

    if (!verifiedLc && (parsed.leetcodeTitle || parsed.title)) {
      verifiedLc = await searchLeetCodeProblem(parsed.leetcodeTitle || parsed.title, {
        preferredTags: expectedTags,
      });
    }

    const finalTitle = parsed.title || verifiedLc?.title || bestHint;
    const finalDifficulty = ["Easy", "Medium", "Hard"].includes(parsed.difficulty)
      ? parsed.difficulty
      : verifiedLc?.difficulty || null;

    const finalLcTitle = verifiedLc?.title || parsed.leetcodeTitle || null;
    const finalLcUrl =
      verifiedLc?.leetcodeUrl ||
      (candidateSlug ? `https://leetcode.com/problems/${candidateSlug}/` : null);
    const finalLcTags = verifiedLc?.tags?.length ? verifiedLc.tags : expectedTags;
    const finalConfidence = ["exact", "close", "related"].includes(parsed.matchConfidence)
      ? parsed.matchConfidence
      : finalLcUrl
        ? "close"
        : null;

    let finalGfgUrl =
      typeof parsed.gfgUrl === "string" && parsed.gfgUrl.startsWith("http")
        ? parsed.gfgUrl
        : null;
    if (!finalGfgUrl && (parsed.gfgTitle || finalTitle)) {
      const gfgSlug = slugify(parsed.gfgTitle || finalTitle);
      finalGfgUrl = gfgSlug ? `https://www.geeksforgeeks.org/problems/${gfgSlug}/1` : null;
    }

    return {
      title: finalTitle,
      difficulty: finalDifficulty,
      topic: parsed.topic || topic || "Problems",
      leetcodeTitle: finalLcTitle,
      leetcodeUrl: finalLcUrl,
      leetcodeTags: finalLcTags,
      matchConfidence: finalConfidence,
      gfgTitle: parsed.gfgTitle || finalTitle,
      gfgUrl: finalGfgUrl,
      note: parsed.note || null,
      resolvedVia: "gemini",
    };
  } catch (err) {
    if (batchState) {
      batchState.consecutiveFailures = (batchState.consecutiveFailures || 0) + 1;
      if (batchState.consecutiveFailures >= 3) {
        batchState.geminiFailed = true;
      }
    }
    console.error("[Gemini] Falling back to LeetCode & GFG search:", {
      url,
      error: err instanceof Error ? err.message : String(err),
    });
    const queryText = pageTitle || hintTitle || titleFromSlug(slug);
    const [lcMatch, gfgMatch] = await Promise.all([
      searchLeetCodeProblem(queryText, { preferredTags: topic ? [topic] : [] }),
      searchGfgProblem(queryText),
    ]);
    const fallbackTopic =
      topic && topic !== "Imported"
        ? topic
        : lcMatch?.tags?.[0] || gfgMatch?.firstTag || "Imported";
    return {
      title: lcMatch?.title || gfgMatch?.title || bestHint,
      difficulty: lcMatch?.difficulty || gfgMatch?.difficulty || null,
      topic: fallbackTopic,
      leetcodeTitle: lcMatch?.title || null,
      leetcodeUrl: lcMatch?.leetcodeUrl || null,
      leetcodeTags: lcMatch?.tags || [],
      matchConfidence: lcMatch ? "related" : null,
      gfgTitle: gfgMatch?.title || null,
      gfgUrl: gfgMatch?.url || null,
      note: `Gemini lookup error (${err instanceof Error ? err.message : "unknown"}); used LeetCode/GFG search fallback.`,
      resolvedVia: "gemini-error-fallback",
    };
  }
}

async function runWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = cursor++;
      if (i >= items.length) break;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Resolves a batch of TakeUForward links in ONE single Gemini API call instead of N separate calls.
 * Returns an array of resolved results aligned with `tufItems`.
 */
export async function resolveTakeUForwardBatchWithGemini(tufItems, { apiKeyOverride } = {}) {
  if (!Array.isArray(tufItems) || tufItems.length === 0) return [];
  if (tufItems.length === 1) {
    return [
      await resolveTakeUForwardWithGemini({
        ...tufItems[0],
        apiKeyOverride,
      }),
    ];
  }

  const client = getClient(apiKeyOverride);

  const fallbackForItem = async (it, reasonNote) => {
    const bestHint =
      (it.hintTitle && it.hintTitle !== "Untitled Problem" ? it.hintTitle : "") ||
      titleFromSlug(it.slug) ||
      "TakeUForward Problem";
    const [lcMatch, gfgMatch] = await Promise.all([
      searchLeetCodeProblem(bestHint, { preferredTags: it.topic ? [it.topic] : [] }),
      searchGfgProblem(bestHint),
    ]);
    const fallbackTopic =
      it.topic && it.topic !== "Imported"
        ? it.topic
        : lcMatch?.tags?.[0] || gfgMatch?.firstTag || "Imported";
    return {
      title: lcMatch?.title || gfgMatch?.title || bestHint,
      difficulty: lcMatch?.difficulty || gfgMatch?.difficulty || null,
      topic: fallbackTopic,
      leetcodeTitle: lcMatch?.title || null,
      leetcodeUrl: lcMatch?.leetcodeUrl || null,
      leetcodeTags: lcMatch?.tags || [],
      matchConfidence: lcMatch ? "related" : null,
      gfgTitle: gfgMatch?.title || null,
      gfgUrl: gfgMatch?.url || null,
      note: reasonNote,
      resolvedVia: client ? "gemini-error-fallback" : "heuristic-search",
    };
  };

  if (!client) {
    return runWithConcurrency(tufItems, 6, (it) =>
      fallbackForItem(it, "Add a Gemini API key in .env or the import dialog for AI matching."),
    );
  }

  const configuredModel = String(process.env.GEMINI_MODEL || "").trim();
  const primaryModel =
    !configuredModel || deadModels.has(configuredModel)
      ? "gemini-3.5-flash-lite"
      : configuredModel;
  const candidateModels = [
    ...new Set([primaryModel, "gemini-3.5-flash-lite", "gemini-3.8-flash"]),
  ].filter((m) => !deadModels.has(m));

  const lines = tufItems
    .map(
      (it, idx) =>
        `${idx}: title="${it.hintTitle || titleFromSlug(it.slug)}" | slug="${it.slug || ""}" | url="${it.url}"`,
    )
    .join("\n");

  const prompt = `You are a competitive programming and DSA expert.
Match each TakeUForward problem below to its closest equivalent problem on LeetCode AND GeeksforGeeks, and classify its DSA topic and difficulty.

Problems:
${lines}

Respond ONLY with valid JSON matching this schema:
{
  "items": [
    {
      "index": 0,
      "title": "clean problem title",
      "difficulty": "Easy" | "Medium" | "Hard",
      "topic": "concise DSA topic (e.g. Arrays, Sorting, Recursion, Binary Search, Linked List, Trees, Graphs, Dynamic Programming)",
      "expectedTags": ["string"],
      "matchConfidence": "exact" | "close" | "related" | null,
      "leetcodeTitle": "official LeetCode problem title or null",
      "leetcodeSlug": "leetcode-slug or null",
      "gfgTitle": "GFG problem title or null",
      "gfgUrl": "https://www.geeksforgeeks.org/problems/<slug>/1 or null",
      "note": "short 1-sentence note"
    }
  ]
}`;

  try {
    let response = null;
    let usedModel = null;
    let lastErr = null;
    for (const model of candidateModels) {
      try {
        console.log(`[Gemini Batch] Requesting ${tufItems.length} TUF items with ${model}`);
        response = await client.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        });
        usedModel = model;
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[Gemini Batch] Model error:", { model, error: msg });
        if (/404|NOT_FOUND|no longer available/i.test(msg)) {
          deadModels.add(model);
        }
        if (/API_KEY_INVALID|invalid api key|permission_denied|401|403/i.test(msg)) {
          throw err;
        }
      }
    }
    if (!response) {
      throw lastErr || new Error("No Gemini model available");
    }

    const rawText = response.text?.trim() || "{}";
    console.log(`[Gemini Batch] Response from ${usedModel} (${rawText.length} chars)`);
    const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned);
    const byIdx = new Map();
    for (const entry of Array.isArray(parsed?.items) ? parsed.items : []) {
      if (typeof entry?.index === "number") {
        byIdx.set(entry.index, entry);
      }
    }

    return runWithConcurrency(tufItems, 8, async (it, idx) => {
      const p = byIdx.get(idx);
      if (!p) {
        return fallbackForItem(it, "Missing from batch AI response; used search fallback.");
      }

      const bestHint =
        (it.hintTitle && it.hintTitle !== "Untitled Problem" ? it.hintTitle : "") ||
        titleFromSlug(it.slug) ||
        "TakeUForward Problem";
      const expectedTags = Array.isArray(p.expectedTags)
        ? p.expectedTags.map((t) => String(t).trim()).filter(Boolean)
        : [];
      const candidateSlug =
        extractLeetCodeSlug(p.leetcodeSlug) || extractLeetCodeSlug(p.leetcodeUrl);

      const [verifiedLc, searchedGfg] = await Promise.all([
        candidateSlug
          ? fetchLeetCodeProblem(candidateSlug, { strict: true })
          : p.leetcodeTitle
            ? searchLeetCodeProblem(p.leetcodeTitle, { preferredTags: expectedTags })
            : Promise.resolve(null),
        searchGfgProblem(p.gfgTitle || p.title || bestHint),
      ]);

      const finalTitle = p.title || verifiedLc?.title || bestHint;
      const finalDifficulty = ["Easy", "Medium", "Hard"].includes(p.difficulty)
        ? p.difficulty
        : verifiedLc?.difficulty || searchedGfg?.difficulty || null;
      const finalLcTitle = verifiedLc?.title || p.leetcodeTitle || null;
      const finalLcUrl = verifiedLc?.leetcodeUrl || null;
      const finalLcTags = verifiedLc?.tags?.length ? verifiedLc.tags : expectedTags;
      const finalGfgUrl =
        searchedGfg?.url ||
        (typeof p.gfgUrl === "string" && p.gfgUrl.startsWith("http") ? p.gfgUrl : null);

      return {
        title: finalTitle,
        difficulty: finalDifficulty,
        topic:
          it.topic && it.topic !== "Imported"
            ? it.topic
            : p.topic || finalLcTags[0] || searchedGfg?.firstTag || "Imported",
        leetcodeTitle: finalLcTitle,
        leetcodeUrl: finalLcUrl,
        leetcodeTags: finalLcTags,
        matchConfidence: ["exact", "close", "related"].includes(p.matchConfidence)
          ? p.matchConfidence
          : finalLcUrl
            ? "close"
            : null,
        gfgTitle: searchedGfg?.title || p.gfgTitle || null,
        gfgUrl: finalGfgUrl,
        note: p.note || null,
        resolvedVia: "gemini-batch",
      };
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    console.error("[Gemini Batch] Falling back to LeetCode & GFG search:", msg);
    return runWithConcurrency(tufItems, 6, (it) =>
      fallbackForItem(it, `Gemini lookup error (${msg}); used LeetCode/GFG search fallback.`),
    );
  }
}
