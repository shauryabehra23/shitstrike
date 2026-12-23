import { slugify, titleFromSlug } from "../db.js";

const URL_REGEX = /https?:\/\/[^\s<>[\]"']+/gi;
const MD_LINK_REGEX = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi;
const HTML_LINK_REGEX = /<a\s+[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

/**
 * Strips trailing punctuation from a URL while preserving balanced parentheses.
 */
export function cleanExtractedUrl(rawUrl) {
  let url = String(rawUrl || "").trim().replace(/[.,;:!?]+$/, "");
  while (url.endsWith(")")) {
    const opens = (url.match(/\(/g) || []).length;
    const closes = (url.match(/\)/g) || []).length;
    if (closes > opens) {
      url = url.slice(0, -1).replace(/[.,;:!?]+$/, "");
    } else {
      break;
    }
  }
  return url;
}

/**
 * Classifies a URL into leetcode | takeuforward | gfg | other and extracts any problem slug.
 */
export function classifyUrl(rawUrl) {
  const cleanUrl = cleanExtractedUrl(rawUrl);
  try {
    const parsed = new URL(cleanUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = parsed.pathname;

    if (
      host === "leetcode.com" ||
      host.endsWith(".leetcode.com") ||
      host === "leetcode.cn" ||
      host.endsWith(".leetcode.cn")
    ) {
      const match = pathname.match(/\/problems\/([^/?#]+)/i);
      const slug = match ? match[1].toLowerCase() : null;
      return {
        url: cleanUrl,
        sourceType: "leetcode",
        slug,
        canonicalUrl: slug ? `https://leetcode.com/problems/${slug}/` : cleanUrl,
      };
    }

    if (host === "takeuforward.org" || host.endsWith(".takeuforward.org")) {
      const segments = pathname.split("/").filter(Boolean);
      const last = segments[segments.length - 1] || segments[segments.length - 2] || "";
      const slug = slugify(last.replace(/\.html?$/i, ""));
      return {
        url: cleanUrl,
        sourceType: "takeuforward",
        slug: slug || null,
        canonicalUrl: `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}/`,
      };
    }

    if (host === "geeksforgeeks.org" || host.endsWith(".geeksforgeeks.org")) {
      const match = pathname.match(/\/problems\/([^/?#]+)/i);
      const segments = pathname.split("/").filter(Boolean);
      const rawSlug = match ? match[1].toLowerCase() : slugify(segments[segments.length - 1] || "");
      // Strip trailing numeric GFG IDs like "-1587115620" for cleaner fallback titles
      const cleanSlug = rawSlug.replace(/-\d{6,}$/, "");
      return {
        url: cleanUrl,
        sourceType: "gfg",
        slug: cleanSlug || rawSlug || null,
        canonicalUrl: cleanUrl,
      };
    }

    const segments = pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1] || host;
    return {
      url: cleanUrl,
      sourceType: "other",
      slug: slugify(last) || null,
      canonicalUrl: cleanUrl,
    };
  } catch {
    return {
      url: cleanUrl,
      sourceType: "other",
      slug: null,
      canonicalUrl: cleanUrl,
    };
  }
}

const GENERIC_ANCHOR_TEXT = new Set([
  "",
  "link",
  "solve",
  "practice",
  "lc",
  "leetcode",
  "gfg",
  "geeksforgeeks",
  "tuf",
  "takeuforward",
  "article",
  "video",
  "solution",
  "click here",
  "open",
  "problem",
  "view",
  "here",
]);

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ");
}

function cleanHintText(raw) {
  return decodeHtmlEntities(String(raw || ""))
    .replace(/<[^>]+>/g, " ")
    .replace(/\t+/g, " ")
    .replace(/^[\d.\-*•[\]()+\s]+/, "")
    .replace(/\b(Easy|Medium|Hard)\b$/i, "")
    .replace(/[:|\-–—\s]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const DSA_HOST_RULES = [
  {
    match: (h) => h === "leetcode.com" || h.endsWith(".leetcode.com") || h === "leetcode.cn" || h.endsWith(".leetcode.cn"),
    pathMatch: (p) => /^\/problems\/[^/]+/i.test(p),
  },
  {
    match: (h) => h === "geeksforgeeks.org" || h.endsWith(".geeksforgeeks.org"),
    pathMatch: (p) =>
      p.length > 1 && !/^\/(courses|jobs|events|videos|quizzes|login|about|privacy-policy|terms)/i.test(p),
  },
  {
    match: (h) => h === "takeuforward.org" || h.endsWith(".takeuforward.org"),
    pathMatch: (p) =>
      p.length > 1 && !/^\/(login|signup|about|contact|privacy|terms|pricing)\b/i.test(p),
  },
  {
    match: (h) => h === "interviewbit.com" || h.endsWith(".interviewbit.com"),
    pathMatch: (p) => /\/problems\//i.test(p),
  },
  {
    match: (h) => h === "codingninjas.com" || h.endsWith(".codingninjas.com") || h === "naukri.com" || h.endsWith(".naukri.com"),
    pathMatch: (p) => /\/(code360|codestudio)\/.*problems\//i.test(p),
  },
  {
    match: (h) => h === "hackerrank.com" || h.endsWith(".hackerrank.com"),
    pathMatch: (p) => /\/challenges\//i.test(p),
  },
  {
    match: (h) => h === "hackerearth.com" || h.endsWith(".hackerearth.com"),
    pathMatch: (p) => /\/(practice|problem)\//i.test(p),
  },
  {
    match: (h) => h === "codeforces.com" || h.endsWith(".codeforces.com"),
    pathMatch: (p) => /\/(problemset\/problem|contest\/\d+\/problem)\//i.test(p),
  },
  {
    match: (h) => h === "codechef.com" || h.endsWith(".codechef.com"),
    pathMatch: (p) => /\/problems\//i.test(p),
  },
  {
    match: (h) => h === "atcoder.jp" || h.endsWith(".atcoder.jp"),
    pathMatch: (p) => /\/tasks\//i.test(p),
  },
  {
    match: (h) => h === "spoj.com" || h.endsWith(".spoj.com"),
    pathMatch: (p) => /\/problems\//i.test(p),
  },
  {
    match: (h) => h === "cses.fi" || h.endsWith(".cses.fi"),
    pathMatch: (p) => /\/problemset\/task\//i.test(p),
  },
  {
    match: (h) => h === "neetcode.io" || h.endsWith(".neetcode.io"),
    pathMatch: (p) => /\/problems\//i.test(p),
  },
  {
    match: (h) => h === "lintcode.com" || h.endsWith(".lintcode.com"),
    pathMatch: (p) => /\/problem\//i.test(p),
  },
];

export function isDsaProblemUrl(rawUrl) {
  try {
    const parsed = new URL(cleanExtractedUrl(rawUrl));
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = parsed.pathname;
    return DSA_HOST_RULES.some(
      (rule) => rule.match(host) && (!rule.pathMatch || rule.pathMatch(pathname)),
    );
  } catch {
    return false;
  }
}

function isGenericHint(hint) {
  const norm = String(hint || "").trim().toLowerCase();
  return !norm || GENERIC_ANCHOR_TEXT.has(norm) || /^https?:\/\//i.test(norm);
}

function parseDifficultyHeading(raw) {
  const m = String(raw || "").match(/\b(Easy|Medium|Hard)\b/i);
  if (!m?.[1]) return "Easy";
  const norm = m[1].toLowerCase();
  if (norm === "medium") return "Medium";
  if (norm === "hard") return "Hard";
  return "Easy";
}

/**
 * Extracts links (and surrounding <h1> OR # topic headings and <h2> OR ## difficulty headings) from pasted text.
 * Supports HTML, Markdown (.md), mixed HTML+Markdown, TSV, and plain lists in one unified ordered pass.
 */
export function extractLinksFromText(text) {
  const items = [];
  const seen = new Set();
  let currentTopic = "Imported";
  let currentDifficulty = null;

  // Collapse multi-line <h1>, <h2>, and <a> tags onto single lines so HTML and Markdown work together in order
  const normalizedInput = String(text || "")
    .replace(/<(h1|h2)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, tag, inner) => {
      const cleanInner = decodeHtmlEntities(inner)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return `\n<${tag.toLowerCase()}>${cleanInner}</${tag.toLowerCase()}>\n`;
    })
    .replace(HTML_LINK_REGEX, (full, href, inner) => {
      const cleanHref = decodeHtmlEntities(href).trim();
      const cleanInner = decodeHtmlEntities(inner)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return `<a href="${cleanHref}">${cleanInner}</a>`;
    });

  for (const rawLine of normalizedInput.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // <h2>...</h2> OR "##..." -> Difficulty (Easy | Medium | Hard, defaulting to Easy)
    const h2Match = line.match(/^<h2>([\s\S]*?)<\/h2>$/i);
    if (h2Match || /^##/.test(line)) {
      const subHeading = (h2Match ? h2Match[1] : line.replace(/^##+\s*/, "")).trim();
      currentDifficulty = parseDifficultyHeading(subHeading);
      continue;
    }

    // <h1>...</h1> OR "# ..." -> Topic (resets difficulty for the new topic section)
    const h1Match = line.match(/^<h1>([\s\S]*?)<\/h1>$/i);
    if (h1Match || line.startsWith("#")) {
      const heading = (h1Match ? h1Match[1] : line.replace(/^#+\s*/, "")).trim();
      if (heading) {
        currentTopic = heading;
        currentDifficulty = null;
      }
      continue;
    }

    if (!/https?:\/\//i.test(line) && line.endsWith(":") && line.length <= 64) {
      const heading = line.slice(0, -1).trim();
      if (heading) currentTopic = heading;
      continue;
    }

    const lineUrls = [];

    // 1. HTML anchor links
    for (const m of line.matchAll(HTML_LINK_REGEX)) {
      lineUrls.push({
        url: cleanExtractedUrl(m[1]),
        hintTitle: cleanHintText(m[2]),
      });
    }

    // 2. Markdown links [Title](url)
    for (const m of line.matchAll(MD_LINK_REGEX)) {
      const cleaned = cleanExtractedUrl(m[2]);
      if (!lineUrls.some((u) => u.url === cleaned)) {
        lineUrls.push({
          url: cleaned,
          hintTitle: cleanHintText(m[1]),
        });
      }
    }

    // 3. Bare URLs (including TSV cells from Google Sheets / Excel)
    const strippedLine = line.replace(MD_LINK_REGEX, " ").replace(HTML_LINK_REGEX, " ");
    const rawMatches = strippedLine.match(URL_REGEX) || [];
    for (const rawUrl of rawMatches) {
      const cleaned = cleanExtractedUrl(rawUrl);
      if (!lineUrls.some((u) => u.url === cleaned)) {
        // If TSV row (e.g. "Arrays\tTwo Sum\thttps://leetcode.com/..."), check tab columns
        let rowTopic = null;
        let hint = "";
        if (rawLine.includes("\t")) {
          const cols = rawLine
            .split("\t")
            .map((c) => c.trim())
            .filter((c) => c && !/https?:\/\//i.test(c) && !/^(Easy|Medium|Hard|Done|Todo|Yes|No)$/i.test(c));
          if (cols.length >= 2) {
            rowTopic = cols[0];
            hint = cleanHintText(cols[1]);
          } else if (cols.length === 1) {
            hint = cleanHintText(cols[0]);
          }
        } else {
          const withoutUrls = strippedLine.replace(URL_REGEX, " ");
          hint = cleanHintText(withoutUrls);
        }

        lineUrls.push({
          url: cleaned,
          hintTitle: hint && hint.length <= 120 ? hint : "",
          rowTopic,
        });
      }
    }

    for (const entry of lineUrls) {
      if (!isDsaProblemUrl(entry.url)) continue;
      const info = classifyUrl(entry.url);
      if (seen.has(info.canonicalUrl)) continue;
      seen.add(info.canonicalUrl);

      items.push({
        ...info,
        topic: entry.rowTopic || currentTopic,
        hintDifficulty: currentDifficulty,
        hintTitle: !isGenericHint(entry.hintTitle)
          ? entry.hintTitle
          : info.slug
            ? titleFromSlug(info.slug)
            : "Untitled Problem",
        rawLine: line,
      });
    }
  }

  return items;
}
