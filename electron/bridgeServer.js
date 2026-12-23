import http from "node:http";
import appConfig from "../app.config.js";
import { slugify, titleFromSlug } from "./db.js";
import { fetchLeetCodeProblem, fetchPageTitle } from "./services/leetcode.js";

export const DEFAULT_BRIDGE_PORT = Number(process.env.SHEETSTREAK_BRIDGE_PORT || 47832);
const MAX_BODY_BYTES = 256 * 1024;

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let bytes = 0;
    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      raw += chunk.toString("utf8");
    });
    req.on("end", () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function extractLeetCodeSlug(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!/leetcode\.com$/i.test(parsed.hostname)) return null;
    const match = parsed.pathname.match(/\/problems\/([a-z0-9-]+)/i);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

function normalizeDifficulty(value) {
  const s = String(value || "").trim().toLowerCase();
  if (!s) return undefined;
  if (s === "easy") return "Easy";
  if (s === "medium") return "Medium";
  if (s === "hard") return "Hard";
  return String(value).trim();
}

function isValidHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function buildProblemRecord(input) {
  const url = String(input?.url || "").trim();
  if (!isValidHttpUrl(url)) {
    throw new Error("A valid http/https problem URL is required.");
  }

  let title = String(input?.title || "").trim();
  let topic = String(input?.topic || "").trim();
  let difficulty = normalizeDifficulty(input?.difficulty);
  const lcSlug = extractLeetCodeSlug(url);

  let lcData = null;
  if (lcSlug && (!title || !difficulty || !topic)) {
    lcData = await fetchLeetCodeProblem(lcSlug, { strict: false }).catch(() => null);
  }

  if (!title) {
    title =
      lcData?.title ||
      (await fetchPageTitle(url).catch(() => null)) ||
      (lcSlug ? titleFromSlug(lcSlug) : "") ||
      "Untitled Problem";
  }

  if (!difficulty && lcData?.difficulty) {
    difficulty = normalizeDifficulty(lcData.difficulty);
  }

  if (!topic) {
    topic = lcData?.tags?.[0] || "Custom";
  }

  const canonicalUrl = lcSlug ? `https://leetcode.com/problems/${lcSlug}/` : url;
  const parsedUrl = new URL(canonicalUrl);
  const hostname = parsedUrl.hostname.toLowerCase();
  const id = slugify(lcSlug || title) || `problem-${Date.now()}`;

  return {
    id,
    title,
    topic,
    ...(difficulty ? { difficulty } : {}),
    url: canonicalUrl,
    sourceUrl: canonicalUrl,
    ...(lcSlug ? { slug: lcSlug, leetcodeUrl: canonicalUrl } : {}),
    ...(hostname.includes("geeksforgeeks.org") ? { gfgUrl: canonicalUrl } : {}),
    ...(hostname.includes("takeuforward.org") ? { tufUrl: canonicalUrl } : {}),
  };
}

/**
 * Starts a loopback-only HTTP bridge on 127.0.0.1 so the Chrome extension can
 * list sheets/topics and push problems directly into SheetStreak.
 */
export function startBridgeServer({ store, onSheetsUpdated, port = DEFAULT_BRIDGE_PORT }) {
  const server = http.createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
      sendJson(res, 204, {});
      return;
    }

    const reqUrl = new URL(req.url || "/", `http://127.0.0.1:${port}`);

    if (req.method === "GET" && reqUrl.pathname === "/api/health") {
      sendJson(res, 200, {
        ok: true,
        app: appConfig.appName,
        port,
      });
      return;
    }

    if (req.method === "GET" && reqUrl.pathname === "/api/sheets") {
      const sheets = store.getSheets().map((sheet) => {
        const topics = [];
        const seen = new Set();
        for (const prob of sheet.problems || []) {
          const t = String(prob.topic || "").trim();
          if (t && !seen.has(t)) {
            seen.add(t);
            topics.push(t);
          }
        }
        return {
          id: sheet.id,
          name: sheet.name,
          kind: sheet.kind || "Sheet",
          isBuiltin: Boolean(sheet.isBuiltin),
          problemCount: Array.isArray(sheet.problems) ? sheet.problems.length : 0,
          topics,
        };
      });
      sendJson(res, 200, { sheets });
      return;
    }

    if (req.method === "POST" && reqUrl.pathname === "/api/problems") {
      try {
        const body = await readJsonBody(req);
        const targetSheetId = String(body?.targetSheetId || "").trim();
        const newSheetName = String(body?.newSheetName || "").trim();

        if (!targetSheetId && !newSheetName) {
          sendJson(res, 400, {
            ok: false,
            error: "Provide either targetSheetId or newSheetName.",
          });
          return;
        }

        const problem = await buildProblemRecord(body?.problem || body);
        const result = store.bulkAssign({
          newSheetName: newSheetName || undefined,
          targetSheetIds: targetSheetId ? [targetSheetId] : [],
          problems: [problem],
          replaceExisting: false,
        });

        const updatedSheets = store.getSheets();
        onSheetsUpdated?.(updatedSheets);

        sendJson(res, 200, {
          ok: true,
          sheetId: result.createdSheetId || targetSheetId,
          addedCount: result.insertedCount,
          problem,
        });
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : "Failed to add problem",
        });
      }
      return;
    }

    sendJson(res, 404, { ok: false, error: "Not found" });
  });

  server.on("error", (err) => {
    console.warn(`[SheetStreak Bridge] Could not listen on 127.0.0.1:${port}:`, err.message);
  });

  server.listen(port, "127.0.0.1");
  return server;
}
