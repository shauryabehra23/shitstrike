import { slugify, type Difficulty } from "@/lib/sheets";

export interface ExtractedHtmlLink {
  title: string;
  url: string;
  topic?: string;
  difficulty?: Difficulty;
}

const GENERIC_LINK_TEXT = new Set([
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

function titleFromSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function deriveTitleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const lcMatch = parsed.pathname.match(/\/problems\/([^/?#]+)/i);
    if (lcMatch?.[1]) {
      return titleFromSlug(slugify(lcMatch[1]));
    }
    const segments = parsed.pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1] || parsed.hostname;
    const cleaned = slugify(last.replace(/\.html?$/i, "").replace(/-\d{6,}$/, ""));
    return cleaned ? titleFromSlug(cleaned) : parsed.hostname;
  } catch {
    return "Untitled Problem";
  }
}

function isGenericTitle(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized || GENERIC_LINK_TEXT.has(normalized)) return true;
  if (/^https?:\/\//i.test(normalized)) return true;
  if (/^[\d.\s]+$/.test(normalized)) return true;
  return false;
}

const DSA_HOST_RULES: Array<{
  match: (host: string) => boolean;
  pathMatch?: (pathname: string) => boolean;
}> = [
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

export function isDsaProblemUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = parsed.pathname;
    return DSA_HOST_RULES.some(
      (rule) => rule.match(host) && (!rule.pathMatch || rule.pathMatch(pathname)),
    );
  } catch {
    return false;
  }
}

function cleanHref(rawHref: string): string {
  return rawHref.trim().replace(/[.,;:!?]+$/, "");
}

function parseDifficultyFromHeading(raw: string): Difficulty {
  const m = raw.match(/\b(Easy|Medium|Hard)\b/i);
  if (!m?.[1]) return "Easy";
  const norm = m[1].toLowerCase();
  if (norm === "medium") return "Medium";
  if (norm === "hard") return "Hard";
  return "Easy";
}

/**
 * Extracts http/https hyperlinks and their displayed titles from copied HTML in exact document order.
 * Reads <h1> tags to assign topic and <h2> tags to assign difficulty (Easy | Medium | Hard).
 * Falls back to slug-derived titles (e.g. "Two Sum") when anchor text is generic or empty.
 */
export function extractLinksFromHtml(html: string): ExtractedHtmlLink[] {
  if (!html || typeof DOMParser === "undefined") return [];

  const doc = new DOMParser().parseFromString(html, "text/html");
  const nodes = Array.from(doc.querySelectorAll("h1, h2, p, div, li, span, a[href]"));

  const byUrl = new Map<
    string,
    {
      title: string;
      url: string;
      generic: boolean;
      topic?: string;
      difficulty?: Difficulty;
    }
  >();

  let currentTopic: string | undefined;
  let currentDifficulty: Difficulty | undefined;

  for (const node of nodes) {
    const tag = node.tagName.toLowerCase();
    if (tag === "h1") {
      const heading = (node.textContent || "")
        .replace(/^#+\s*/, "")
        .replace(/\s+/g, " ")
        .trim();
      if (heading) {
        currentTopic = heading;
        currentDifficulty = undefined;
      }
      continue;
    }
    if (tag === "h2") {
      const heading = (node.textContent || "")
        .replace(/^#+\s*/, "")
        .replace(/\s+/g, " ")
        .trim();
      currentDifficulty = parseDifficultyFromHeading(heading);
      continue;
    }

    if (tag !== "a") {
      // Also support literal Markdown "# Topic" and "## Easy" lines inside HTML blocks (e.g. copied from an .md editor)
      if (node.querySelector("h1, h2, p, div, li, a[href]")) continue;
      const line = (node.textContent || "").replace(/\s+/g, " ").trim();
      if (/^##/.test(line)) {
        const sub = line.replace(/^##+\s*/, "").trim();
        currentDifficulty = parseDifficultyFromHeading(sub);
      } else if (/^#\s+/.test(line)) {
        const top = line.replace(/^#+\s*/, "").trim();
        if (top) {
          currentTopic = top;
          currentDifficulty = undefined;
        }
      }
      continue;
    }

    const rawHref = node.getAttribute("href") || "";
    if (!/^https?:\/\//i.test(rawHref.trim())) continue;

    const url = cleanHref(rawHref);
    if (!isDsaProblemUrl(url)) continue;
    const rawText = (node.textContent || "").replace(/\s+/g, " ").trim();
    const generic = isGenericTitle(rawText);
    const title = generic ? deriveTitleFromUrl(url) : rawText;

    const existing = byUrl.get(url);
    if (!existing) {
      byUrl.set(url, {
        title,
        url,
        generic,
        ...(currentTopic ? { topic: currentTopic } : {}),
        ...(currentDifficulty ? { difficulty: currentDifficulty } : {}),
      });
    } else if (existing.generic && !generic) {
      byUrl.set(url, {
        ...existing,
        title,
        generic: false,
      });
    }
  }

  return Array.from(byUrl.values()).map(({ title, url, topic, difficulty }) => ({
    title,
    url,
    ...(topic ? { topic } : {}),
    ...(difficulty ? { difficulty } : {}),
  }));
}

export function formatExtractedLinksAsText(links: ExtractedHtmlLink[]): string {
  const out: string[] = [];
  let lastTopic: string | undefined;
  let lastDifficulty: Difficulty | undefined;

  for (const { title, url, topic, difficulty } of links) {
    if (topic && topic !== lastTopic) {
      out.push(`# ${topic}`);
      lastTopic = topic;
      lastDifficulty = undefined;
    }
    if (difficulty && difficulty !== lastDifficulty) {
      out.push(`## ${difficulty}`);
      lastDifficulty = difficulty;
    }
    const safeTitle = title.replace(/[[\]]/g, "").trim() || deriveTitleFromUrl(url);
    out.push(`[${safeTitle}](${url})`);
  }

  return out.join("\n");
}
