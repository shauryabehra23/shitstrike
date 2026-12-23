"use client";

import { useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  CheckCircle2,
  ClipboardPaste,
  CopyPlus,
  FileUp,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent } from "react";
import { DifficultyBadge } from "@/components/progress-bits";
import { useTracker } from "@/components/tracker-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  extractLinksFromApi,
  findSimilarForTufInApi,
  getStoredGeminiKey,
  setStoredGeminiKey,
  type ExtractedProblem,
} from "@/lib/api";
import { extractLinksFromHtml, formatExtractedLinksAsText, isDsaProblemUrl } from "@/lib/paste-html";
import { slugify, type Difficulty, type Problem } from "@/lib/sheets";
import { cn } from "@/lib/utils";

const SAMPLE_PASTE = `# Arrays & Kadane
## Easy
1. Two Sum - https://leetcode.com/problems/two-sum/
2. Best Time to Buy and Sell Stock: https://leetcode.com/problems/best-time-to-buy-and-sell-stock/description/
## Medium
3. https://takeuforward.org/data-structure/kadanes-algorithm-maximum-subarray-sum-in-an-array/

# Dynamic Programming
## Medium
- [0/1 Knapsack (Striver TUF)](https://takeuforward.org/data-structure/0-1-knapsack-dp-19/)
- Coin Change https://leetcode.com/problems/coin-change/`;

function parseDiffHeading(text: string): Difficulty {
  const m = text.match(/\b(Easy|Medium|Hard)\b/i);
  if (!m?.[1]) return "Easy";
  const norm = m[1].toLowerCase();
  if (norm === "medium") return "Medium";
  if (norm === "hard") return "Hard";
  return "Easy";
}

function splitPasteIntoChunks(text: string, maxLinksPerChunk = 12): string[] {
  const lines = text.split(/\r?\n/);
  const chunks: string[] = [];
  let currentLines: string[] = [];
  let currentLinkCount = 0;
  let activeTopicHeading = "";
  let activeDiffHeading = "";

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (/^##/.test(trimmed)) {
      const diff = parseDiffHeading(trimmed);
      activeDiffHeading = `## ${diff}`;
      currentLines.push(rawLine);
      continue;
    }

    const isTopicHeading =
      trimmed.startsWith("#") ||
      (!/https?:\/\//i.test(trimmed) && trimmed.endsWith(":") && trimmed.length <= 64);

    if (isTopicHeading) {
      activeTopicHeading = trimmed.startsWith("#") ? trimmed : `# ${trimmed.slice(0, -1).trim()}`;
      activeDiffHeading = "";
      currentLines.push(rawLine);
      continue;
    }

    if (currentLinkCount >= maxLinksPerChunk) {
      chunks.push(currentLines.join("\n"));
      currentLines = [
        ...(activeTopicHeading ? [activeTopicHeading] : []),
        ...(activeDiffHeading ? [activeDiffHeading] : []),
      ];
      currentLinkCount = 0;
    }

    currentLines.push(rawLine);
    if (/https?:\/\//i.test(trimmed)) {
      currentLinkCount++;
    }
  }

  if (currentLines.length > 0 && currentLinkCount > 0) {
    chunks.push(currentLines.join("\n"));
  }

  return chunks.length > 0 ? chunks : [text];
}

function clientSideFallbackExtract(text: string): ExtractedProblem[] {
  const items: ExtractedProblem[] = [];
  const seen = new Set<string>();
  let topic = "Imported";
  let difficulty: Difficulty | null = null;

  const pushUrl = (rawUrl: string, explicitTitle?: string) => {
    const clean = rawUrl.replace(/[.,;:!?)]+$/, "");
    if (!isDsaProblemUrl(clean) || seen.has(clean)) return;
    seen.add(clean);
    const isLc = clean.includes("leetcode.com");
    const isTuf = clean.includes("takeuforward.org");
    const isGfg = clean.includes("geeksforgeeks.org");
    const lcMatch = clean.match(/\/problems\/([^/?#]+)/i);
    const segments = clean.split("/").filter(Boolean);
    const rawSlug = lcMatch?.[1] || segments[segments.length - 1] || "problem";
    const slug = slugify(rawSlug);
    const slugTitle = slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const cleanTitle = explicitTitle?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

    items.push({
      id: slug || `item-${items.length + 1}`,
      title: cleanTitle || slugTitle || "Imported Problem",
      slug: slug || `item-${items.length + 1}`,
      topic,
      difficulty,
      sourceType: isLc ? "leetcode" : isTuf ? "takeuforward" : isGfg ? "gfg" : "other",
      sourceUrl: clean,
      leetcodeUrl: isLc ? clean : null,
      gfgUrl: isGfg ? clean : null,
      tufUrl: isTuf ? clean : null,
      resolvedVia: "client-fallback",
    });
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^##/.test(line)) {
      difficulty = parseDiffHeading(line);
      continue;
    }
    if (line.startsWith("#")) {
      topic = line.replace(/^#+\s*/, "").trim() || "Imported";
      difficulty = null;
      continue;
    }

    for (const m of line.matchAll(/<a\s+[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      if (m[1]) pushUrl(m[1], m[2]);
    }
    for (const m of line.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi)) {
      if (m[2]) pushUrl(m[2], m[1]);
    }
    const stripped = line
      .replace(/<a\s+[^>]*href=["']https?:\/\/[^"']+["'][^>]*>[\s\S]*?<\/a>/gi, " ")
      .replace(/\[[^\]]+\]\(https?:\/\/[^\s)]+\)/gi, " ");
    const urls = stripped.match(/https?:\/\/[^\s<>()[\]"']+/gi) || [];
    for (const rawUrl of urls) {
      pushUrl(rawUrl);
    }
  }
  return items;
}

export function PasteLinksDialog({
  defaultTargetSheetId,
  triggerLabel = "Paste links & import",
  variant = "default",
}: {
  defaultTargetSheetId?: string;
  triggerLabel?: string;
  variant?: "default" | "outline" | "secondary";
}) {
  const { sheets, bulkAssignProblems, geminiConfigured, refreshBackendStatus } = useTracker();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [rawText, setRawText] = useState("");
  const [useAi, setUseAi] = useState(true);
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [keySavedMsg, setKeySavedMsg] = useState(false);

  const [extracting, setExtracting] = useState(false);
  const [extractMode, setExtractMode] = useState<"ai" | "links-only" | null>(null);
  const [extractProgress, setExtractProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [recheckingIdx, setRecheckingIdx] = useState<number | null>(null);
  const [items, setItems] = useState<ExtractedProblem[]>([]);
  const [tufTarget, setTufTarget] = useState<Record<number, "leetcode" | "gfg" | "original">>({});
  const [selectedIdx, setSelectedIdx] = useState<Record<number, boolean>>({});
  const [step, setStep] = useState<"paste" | "review">("paste");

  const [targetSheetIds, setTargetSheetIds] = useState<string[]>(
    defaultTargetSheetId ? [defaultTargetSheetId] : [],
  );
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [newSheetName, setNewSheetName] = useState("");
  const [newSheetTagline, setNewSheetTagline] = useState("Replicated from pasted links.");
  const [htmlNotice, setHtmlNotice] = useState("");
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const content = await file.text();
      if (/\.html?$/i.test(file.name)) {
        const links = extractLinksFromHtml(content);
        if (links.length > 0) {
          const formatted = formatExtractedLinksAsText(links);
          setRawText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${formatted}` : formatted));
          setHtmlNotice(`Imported ${links.length} links from ${file.name}.`);
          setError("");
          return;
        }
      }
      setRawText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${content}` : content));
      setHtmlNotice(`Loaded ${file.name}.`);
      setError("");
    } catch {
      setError("Could not read selected file.");
    }
  };

  useEffect(() => {
    if (open) {
      setApiKeyInput(getStoredGeminiKey());
      setTargetSheetIds(defaultTargetSheetId ? [defaultTargetSheetId] : []);
    }
  }, [open, defaultTargetSheetId]);

  const hasGeminiKey = geminiConfigured || Boolean(getStoredGeminiKey());

  const saveApiKey = async () => {
    setStoredGeminiKey(apiKeyInput);
    setKeySavedMsg(true);
    await refreshBackendStatus();
    setTimeout(() => setKeySavedMsg(false), 2500);
  };

  const applyHtmlOrPlain = (html: string, plain: string): boolean => {
    if (html) {
      const links = extractLinksFromHtml(html);
      if (links.length > 0) {
        const formatted = formatExtractedLinksAsText(links);
        setRawText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${formatted}` : formatted));
        setHtmlNotice(
          `Captured ${links.length} ${links.length === 1 ? "link" : "links"} from copied HTML.`,
        );
        setError("");
        return true;
      }
    }
    if (plain) {
      setRawText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${plain}` : plain));
      setHtmlNotice("");
      setError("");
      return true;
    }
    return false;
  };

  const handleTextareaPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const html = e.clipboardData?.getData("text/html") || "";
    if (!html) return;

    const links = extractLinksFromHtml(html);
    if (links.length === 0) return;

    e.preventDefault();
    const formatted = formatExtractedLinksAsText(links);
    const el = e.currentTarget;
    const start = el.selectionStart ?? rawText.length;
    const end = el.selectionEnd ?? rawText.length;
    const next = `${rawText.slice(0, start)}${formatted}${rawText.slice(end)}`;
    setRawText(next);
    setHtmlNotice(
      `Captured ${links.length} ${links.length === 1 ? "link" : "links"} from copied HTML.`,
    );
    setError("");
  };

  const handlePasteFromClipboard = async () => {
    setError("");
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.read) {
        const clipboardItems = await navigator.clipboard.read();
        let html = "";
        let plain = "";
        for (const item of clipboardItems) {
          if (!html && item.types.includes("text/html")) {
            const blob = await item.getType("text/html");
            html = await blob.text();
          }
          if (!plain && item.types.includes("text/plain")) {
            const blob = await item.getType("text/plain");
            plain = await blob.text();
          }
        }
        if (applyHtmlOrPlain(html, plain)) return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
        const plain = await navigator.clipboard.readText();
        if (applyHtmlOrPlain("", plain)) return;
      }
      setError("Clipboard is empty or has no readable text/HTML.");
    } catch {
      setError("Clipboard access was blocked. Click inside the box and press Ctrl+V instead.");
    }
  };

  const handleExtract = async (overrideUseAi?: boolean) => {
    const effectiveUseAi = overrideUseAi ?? useAi;
    if (!rawText.trim()) {
      setError("Paste some text containing LeetCode, TakeUForward, or GFG links first.");
      return;
    }
    setError("");
    setExtracting(true);
    setExtractMode(effectiveUseAi ? "ai" : "links-only");
    setExtractProgress(null);
    try {
      const chunks = splitPasteIntoChunks(rawText, effectiveUseAi ? 40 : 400);
      const seenUrls = new Set<string>();
      const extracted: ExtractedProblem[] = [];
      let failedChunks = 0;

      for (let c = 0; c < chunks.length; c++) {
        const chunkText = chunks[c];
        if (!chunkText) continue;
        setExtractProgress({ done: c + 1, total: chunks.length });
        let chunkItems: ExtractedProblem[] = [];
        try {
          const res = await extractLinksFromApi(chunkText, effectiveUseAi);
          chunkItems = res.items;
        } catch {
          chunkItems = clientSideFallbackExtract(chunkText);
          failedChunks++;
        }
        for (const it of chunkItems) {
          if (seenUrls.has(it.sourceUrl)) continue;
          seenUrls.add(it.sourceUrl);
          extracted.push(it);
        }
      }

      if (extracted.length === 0) {
        setError("No http/https links were found in the pasted text.");
        return;
      }
      if (failedChunks === chunks.length) {
        setError(
          "Backend API unreachable — using offline extraction (no LeetCode/GFG matching or difficulty). Make sure the backend server is running.",
        );
      } else if (effectiveUseAi) {
        // Auto-retry any TUF links that still came back with no LeetCode/GFG match before displaying verification
        for (let i = 0; i < extracted.length; i++) {
          const item = extracted[i];
          if (!item || item.sourceType !== "takeuforward") continue;
          if (item.leetcodeUrl || item.gfgUrl) continue;
          try {
            const { result } = await findSimilarForTufInApi({
              url: item.tufUrl || item.sourceUrl,
              title: item.title,
              topic: item.topic,
            });
            extracted[i] = {
              ...item,
              title: result.title || item.title,
              topic: result.topic || item.topic,
              difficulty: result.difficulty || item.difficulty,
              leetcodeUrl: result.leetcodeUrl || item.leetcodeUrl,
              gfgUrl: result.gfgUrl || item.gfgUrl,
              linkChoice:
                item.linkChoice || (result.leetcodeUrl || result.gfgUrl ? "matched" : "original"),
              resolvedVia: result.resolvedVia,
              metadata: {
                ...item.metadata,
                leetcodeTitle: result.leetcodeTitle,
                leetcodeTags: result.leetcodeTags || [],
                matchConfidence: result.matchConfidence || null,
                gfgTitle: result.gfgTitle,
                aiNote: result.note,
              },
            };
          } catch {
            // Keep original extracted item if individual retry fails
          }
        }
      }

      setItems(extracted);
      const sel: Record<number, boolean> = {};
      const targets: Record<number, "leetcode" | "gfg" | "original"> = {};
      extracted.forEach((it, i) => {
        sel[i] = true;
        if (it.sourceType === "takeuforward") {
          targets[i] = it.leetcodeUrl ? "leetcode" : it.gfgUrl ? "gfg" : "original";
        }
      });
      setSelectedIdx(sel);
      setTufTarget(targets);
      setStep("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to extract links.");
    } finally {
      setExtracting(false);
      setExtractMode(null);
    }
  };

  const handleRecheckTuf = async (idx: number) => {
    const item = items[idx];
    if (!item) return;
    setRecheckingIdx(idx);
    try {
      const { result } = await findSimilarForTufInApi({
        url: item.tufUrl || item.sourceUrl,
        title: item.title,
        topic: item.topic,
      });
      setItems((prev) =>
        prev.map((it, i) =>
          i === idx
            ? {
                ...it,
                title: result.title || it.title,
                topic: result.topic || it.topic,
                difficulty: result.difficulty || it.difficulty,
                leetcodeUrl: result.leetcodeUrl || it.leetcodeUrl,
                gfgUrl: result.gfgUrl || it.gfgUrl,
                linkChoice: it.linkChoice || (result.leetcodeUrl ? "matched" : "original"),
                resolvedVia: result.resolvedVia,
                metadata: {
                  ...it.metadata,
                  leetcodeTitle: result.leetcodeTitle,
                  leetcodeTags: result.leetcodeTags || [],
                  matchConfidence: result.matchConfidence || null,
                  gfgTitle: result.gfgTitle,
                  aiNote: result.note,
                },
              }
            : it,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gemini lookup failed.");
    } finally {
      setRecheckingIdx(null);
    }
  };

  const toggleTargetSheet = (id: string) => {
    setTargetSheetIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const updateItemField = <K extends keyof ExtractedProblem>(
    idx: number,
    key: K,
    value: ExtractedProblem[K],
  ) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [key]: value } : it)));
  };

  const tufIndices = items
    .map((it, idx) => (it.sourceType === "takeuforward" ? idx : -1))
    .filter((idx) => idx !== -1);
  const readyCount = items.length - tufIndices.length;

  const setAllTufTargets = (mode: "leetcode" | "gfg" | "original") => {
    setTufTarget((prev) => {
      const next = { ...prev };
      for (const idx of tufIndices) {
        const item = items[idx];
        if (!item) continue;
        if (mode === "leetcode" && item.leetcodeUrl) next[idx] = "leetcode";
        else if (mode === "gfg" && item.gfgUrl) next[idx] = "gfg";
        else if (mode === "original") next[idx] = "original";
      }
      return next;
    });
  };

  // Preserve exact original pasted order across both verified TUF and non-TUF items
  const chosenItems = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ idx }) => selectedIdx[idx])
    .map(({ item, idx }) => {
      if (item.sourceType !== "takeuforward") return item;
      const choice = tufTarget[idx] ?? (item.leetcodeUrl ? "leetcode" : item.gfgUrl ? "gfg" : "original");
      if (choice === "original") {
        return { ...item, linkChoice: "original" as const };
      }
      if (choice === "gfg" && item.gfgUrl) {
        return {
          ...item,
          linkChoice: "matched" as const,
          leetcodeUrl: null,
          tufUrl: null,
          sourceUrl: item.gfgUrl,
        };
      }
      return { ...item, linkChoice: "matched" as const };
    });

  const handleSave = async () => {
    if (chosenItems.length === 0) {
      setError("Select at least one extracted problem to paste.");
      return;
    }
    if (!newSheetName.trim() && targetSheetIds.length === 0) {
      setError("Select one or more existing sheets, or enter a new sheet name.");
      return;
    }

    setError("");
    setSaving(true);
    try {
      const res = await bulkAssignProblems({
        newSheetName: newSheetName.trim() || undefined,
        newSheetTagline: newSheetTagline.trim() || "Replicated from pasted links.",
        targetSheetIds,
        problems: chosenItems,
        replaceExisting,
      });

      setOpen(false);
      setStep("paste");
      setRawText("");
      setItems([]);
      setNewSheetName("");

      const destId =
        res.createdSheetId || (res.targetSheetIds.length === 1 ? res.targetSheetIds[0] : null);
      if (destId) {
        navigate(`/dashboard/${destId}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save extracted problems.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError("");
      }}
    >
      <DialogTrigger asChild>
        <Button variant={variant} className="rounded-full">
          <Link2 className="size-4" /> {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent
        className={cn(
          "max-h-[90vh] overflow-y-auto",
          step === "review" ? "w-[95vw] sm:max-w-5xl lg:max-w-6xl" : "sm:max-w-3xl",
        )}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-2xl">
            <Sparkles className="size-5 text-clay" />
            Extract links &amp; replicate to sheets
          </DialogTitle>
          <DialogDescription>
            Paste any sheet, article, or notes. LeetCode links resolve problem names automatically,
            and TakeUForward links query Gemini AI for similar LeetCode &amp; GeeksforGeeks
            questions.
          </DialogDescription>
        </DialogHeader>

        {step === "paste" ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="paste-links-box">
                Paste copied webpage/sheet content (Ctrl+V reads HTML links automatically)
              </Label>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".md,.markdown,.html,.htm,.txt"
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 rounded-full text-xs"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileUp className="size-3.5" /> Import .md / .html
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 rounded-full text-xs"
                  onClick={() => void handlePasteFromClipboard()}
                >
                  <ClipboardPaste className="size-3.5" /> Paste HTML from clipboard
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 rounded-full text-xs"
                  onClick={() => {
                    setRawText(SAMPLE_PASTE);
                    setHtmlNotice("");
                    setError("");
                  }}
                >
                  Load sample (LeetCode + TUF)
                </Button>
              </div>
            </div>

            <Textarea
              id="paste-links-box"
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (htmlNotice) setHtmlNotice("");
              }}
              onPaste={handleTextareaPaste}
              rows={10}
              className="font-mono text-xs leading-relaxed"
              placeholder={
                "Copy HTML from any website (Ctrl+V reads <h1> as Topic, <h2> as Difficulty, and <a> links in exact order), or use:\n# Arrays (h1 = Topic)\n## Easy (h2 = Difficulty: Easy | Medium | Hard)\n[Two Sum](https://leetcode.com/problems/two-sum/)"
              }
            />

            {htmlNotice && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-clay">
                <CheckCircle2 className="size-3.5" /> {htmlNotice}
              </p>
            )}

            <div className="rounded-2xl border bg-muted/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium">
                  <Checkbox checked={useAi} onCheckedChange={(v) => setUseAi(Boolean(v))} />
                  <span>
                    Query Gemini AI for similar LeetCode &amp; GFG links
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowKeyBox((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs transition-colors",
                    hasGeminiKey
                      ? "bg-sage/30 text-ink hover:bg-sage/45"
                      : "bg-amber/35 text-ink hover:bg-amber/50",
                  )}
                >
                  <KeyRound className="size-3.5" />
                  {hasGeminiKey ? "Gemini key active" : "Set Gemini API key"}
                </button>
              </div>

              {showKeyBox && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="Paste GEMINI_API_KEY (or configure backend/.env)"
                    className="h-8 flex-1 bg-card font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-8 rounded-full text-xs"
                    onClick={() => void saveApiKey()}
                  >
                    Save key
                  </Button>
                  {keySavedMsg && (
                    <span className="inline-flex items-center gap-1 text-xs text-clay">
                      <CheckCircle2 className="size-3.5" /> Saved
                    </span>
                  )}
                </div>
              )}
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <DialogFooter className="gap-2 sm:gap-2">
              {useAi && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleExtract(false)}
                  disabled={extracting}
                  className="rounded-full"
                >
                  {extracting && extractMode === "links-only" ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />{" "}
                      {extractProgress && extractProgress.total > 1
                        ? `Extracting links (${extractProgress.done} / ${extractProgress.total})…`
                        : "Extracting links…"}
                    </>
                  ) : (
                    <>
                      <Link2 className="size-4" /> Get links only (no Gemini)
                    </>
                  )}
                </Button>
              )}
              <Button
                type="button"
                onClick={() => void handleExtract(useAi)}
                disabled={extracting}
                className="rounded-full"
              >
                {extracting && (extractMode === "ai" || !useAi) ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />{" "}
                    {extractProgress && extractProgress.total > 1
                      ? useAi
                        ? `Extracting & resolving batch ${extractProgress.done} / ${extractProgress.total}…`
                        : `Extracting links (${extractProgress.done} / ${extractProgress.total})…`
                      : useAi
                        ? "Extracting & resolving links…"
                        : "Extracting links…"}
                  </>
                ) : useAi ? (
                  <>
                    <Sparkles className="size-4" /> Extract &amp; query Gemini
                  </>
                ) : (
                  <>
                    <Link2 className="size-4" /> Get links only (no Gemini)
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-muted/50 px-4 py-2.5 text-sm">
              <span className="font-medium">
                {tufIndices.length > 0
                  ? `${tufIndices.length} TUF ${tufIndices.length === 1 ? "link needs" : "links need"} verification · ${readyCount} other DSA ${readyCount === 1 ? "link" : "links"} ready`
                  : `All ${items.length} DSA ${items.length === 1 ? "link is" : "links are"} ready (no TUF links need verification)`}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {tufIndices.length > 0 && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 rounded-full text-xs"
                      onClick={() => setAllTufTargets("leetcode")}
                    >
                      Replace all w/ LeetCode
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 rounded-full text-xs"
                      onClick={() => setAllTufTargets("gfg")}
                    >
                      Replace all with GFG
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 rounded-full text-xs"
                      onClick={() => setAllTufTargets("original")}
                    >
                      Keep all TUF
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 rounded-full text-xs"
                  onClick={() => {
                    setStep("paste");
                    setError("");
                  }}
                >
                  Edit pasted text
                </Button>
              </div>
            </div>

            {tufIndices.length > 0 && (
              <div className="max-h-[45vh] space-y-2.5 overflow-y-auto pr-1">
                {tufIndices.map((idx) => {
                  const item = items[idx];
                  if (!item) return null;
                  const checked = Boolean(selectedIdx[idx]);
                  const activeChoice =
                    tufTarget[idx] ??
                    (item.leetcodeUrl ? "leetcode" : item.gfgUrl ? "gfg" : "original");
                  return (
                    <div
                      key={`${item.sourceUrl}-${idx}`}
                      className={cn(
                        "rounded-2xl border bg-card p-3.5 transition-opacity",
                        !checked && "opacity-55",
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) =>
                            setSelectedIdx((prev) => ({ ...prev, [idx]: Boolean(v) }))
                          }
                          className="mt-1.5 size-4"
                        />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_7.5rem]">
                            <Input
                              value={item.title}
                              onChange={(e) => updateItemField(idx, "title", e.target.value)}
                              className="h-8 text-sm font-medium"
                              aria-label="Problem title"
                            />
                            <Input
                              value={item.topic}
                              onChange={(e) => updateItemField(idx, "topic", e.target.value)}
                              className="h-8 font-mono text-xs"
                              placeholder="Topic"
                              aria-label="Problem topic"
                            />
                            <Select
                              value={item.difficulty ?? "none"}
                              onValueChange={(v) =>
                                updateItemField(
                                  idx,
                                  "difficulty",
                                  v === "none" ? null : (v as Difficulty),
                                )
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="Difficulty" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">No difficulty</SelectItem>
                                <SelectItem value="Easy">Easy</SelectItem>
                                <SelectItem value="Medium">Medium</SelectItem>
                                <SelectItem value="Hard">Hard</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-2 pt-0.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono text-[11px] uppercase text-muted-foreground">
                                Original TUF:
                              </span>
                              <a
                                href={item.tufUrl || item.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border bg-muted/40 px-2.5 py-0.5 font-medium text-foreground hover:bg-muted"
                              >
                                <span className="truncate">{item.tufUrl || item.sourceUrl}</span>
                                <ArrowUpRight className="size-3 shrink-0" />
                              </a>
                            </div>

                            <div className="rounded-xl border border-clay/25 bg-muted/35 p-2.5 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                                  <Sparkles className="size-3.5 text-clay" />
                                  {item.leetcodeUrl || item.gfgUrl
                                    ? "Wanna replace with LeetCode / GFG?"
                                    : "No replacement found yet"}
                                  {item.metadata?.matchConfidence && (
                                    <span className="rounded-full bg-clay/15 px-2 py-0.5 font-mono text-[10px] font-medium text-clay">
                                      {item.metadata.matchConfidence} match
                                    </span>
                                  )}
                                </span>

                                <button
                                  type="button"
                                  disabled={recheckingIdx === idx}
                                  onClick={() => void handleRecheckTuf(idx)}
                                  className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground"
                                >
                                  <RefreshCw
                                    className={cn(
                                      "size-3",
                                      recheckingIdx === idx && "animate-spin",
                                    )}
                                  />
                                  Retry
                                </button>
                              </div>

                              {(item.leetcodeUrl || item.gfgUrl) && (
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  {item.leetcodeUrl && (
                                    <a
                                      href={item.leetcodeUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 rounded-full bg-amber/30 px-2.5 py-0.5 font-medium text-ink hover:bg-amber/50"
                                    >
                                      LeetCode
                                      {item.metadata?.leetcodeTitle
                                        ? `: ${item.metadata.leetcodeTitle}`
                                        : ""}
                                      <ArrowUpRight className="size-3" />
                                    </a>
                                  )}

                                  {item.gfgUrl && (
                                    <a
                                      href={item.gfgUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 rounded-full bg-sage/35 px-2.5 py-0.5 font-medium text-ink hover:bg-sage/55"
                                    >
                                      GFG
                                      {item.metadata?.gfgTitle ? `: ${item.metadata.gfgTitle}` : ""}
                                      <ArrowUpRight className="size-3" />
                                    </a>
                                  )}

                                  <span
                                    className="ml-auto inline-flex items-center rounded-full border bg-card p-0.5 text-[11px]"
                                    role="group"
                                    aria-label="Wanna replace TUF link"
                                  >
                                    {item.leetcodeUrl && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setTufTarget((prev) => ({ ...prev, [idx]: "leetcode" }))
                                        }
                                        className={cn(
                                          "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                                          activeChoice === "leetcode"
                                            ? "bg-ink text-cream"
                                            : "text-muted-foreground hover:text-foreground",
                                        )}
                                      >
                                        LeetCode
                                      </button>
                                    )}
                                    {item.gfgUrl && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setTufTarget((prev) => ({ ...prev, [idx]: "gfg" }))
                                        }
                                        className={cn(
                                          "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                                          activeChoice === "gfg"
                                            ? "bg-ink text-cream"
                                            : "text-muted-foreground hover:text-foreground",
                                        )}
                                      >
                                        GFG
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setTufTarget((prev) => ({ ...prev, [idx]: "original" }))
                                      }
                                      className={cn(
                                        "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                                        activeChoice === "original"
                                          ? "bg-ink text-cream"
                                          : "text-muted-foreground hover:text-foreground",
                                      )}
                                    >
                                      Keep TUF
                                    </button>
                                  </span>
                                </div>
                              )}

                              {item.metadata?.aiNote && (
                                <p className="text-[11px] text-muted-foreground">
                                  {item.metadata.aiNote.includes("Gemini lookup error")
                                    ? `AI lookup failed (${item.metadata.aiNote.match(/code":(\d+)/)?.[1] || "error"}); showing LeetCode/GFG search fallback.`
                                    : item.metadata.aiNote}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid gap-4 rounded-2xl border bg-muted/35 p-4 sm:grid-cols-2">
              <div className="space-y-2.5">
                <Label className="text-sm font-semibold">
                  Paste into one or more existing sheets
                </Label>
                <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  {sheets.map((sh) => {
                    const checked = targetSheetIds.includes(sh.id);
                    return (
                      <label
                        key={sh.id}
                        className={cn(
                          "flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs transition-colors",
                          checked ? "border-clay bg-card font-medium" : "bg-card/60 hover:bg-card",
                        )}
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleTargetSheet(sh.id)}
                          />
                          <span className="truncate">{sh.name}</span>
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {sh.problems.length}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {targetSheetIds.length > 0 && (
                  <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium">
                    <Checkbox
                      checked={replaceExisting}
                      onCheckedChange={(v) => setReplaceExisting(Boolean(v))}
                    />
                    <span>Replace existing questions in selected sheets</span>
                  </label>
                )}
              </div>

              <div className="space-y-2.5">
                <Label htmlFor="new-sheet-paste-name" className="text-sm font-semibold">
                  And / or make a new sheet for this paste
                </Label>
                <Input
                  id="new-sheet-paste-name"
                  value={newSheetName}
                  onChange={(e) => setNewSheetName(e.target.value)}
                  placeholder="e.g. Striver A2Z Imported"
                  className="bg-card"
                />
                <Input
                  value={newSheetTagline}
                  onChange={(e) => setNewSheetTagline(e.target.value)}
                  placeholder="Optional sheet tagline"
                  className="bg-card text-xs"
                />
                <p className="text-xs text-muted-foreground">
                  You can paste into selected existing sheets, create a brand-new sheet, or do both
                  at once.
                </p>
              </div>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <DialogFooter>
              <Button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="rounded-full"
              >
                {saving ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> Saving to sheets…
                  </>
                ) : (
                  <>
                    <CopyPlus className="size-4" /> Paste {chosenItems.length}{" "}
                    {chosenItems.length === 1 ? "problem" : "problems"}
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function CopyProblemsToSheetsDialog({
  sourceSheetId,
  problems,
}: {
  sourceSheetId: string;
  problems: Problem[];
}) {
  const { sheets, bulkAssignProblems } = useTracker();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [targetSheetIds, setTargetSheetIds] = useState<string[]>([]);
  const [newSheetName, setNewSheetName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      const next: Record<string, boolean> = {};
      for (const p of problems) next[p.id] = true;
      setSelectedIds(next);
      setTargetSheetIds([]);
      setNewSheetName("");
      setError("");
    }
  }, [open, problems]);

  const otherSheets = sheets.filter((s) => s.id !== sourceSheetId);
  const chosen = problems.filter((p) => selectedIds[p.id]);

  const handleCopy = async () => {
    if (chosen.length === 0) {
      setError("Select at least one problem to copy.");
      return;
    }
    if (!newSheetName.trim() && targetSheetIds.length === 0) {
      setError("Pick at least one destination sheet or enter a new sheet name.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await bulkAssignProblems({
        newSheetName: newSheetName.trim() || undefined,
        newSheetTagline: "Copied from existing sheet.",
        targetSheetIds,
        problems: chosen,
      });
      setOpen(false);
      if (res.createdSheetId) {
        navigate(`/dashboard/${res.createdSheetId}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to copy problems.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="rounded-full">
          <CopyPlus className="size-4" /> Copy to sheets
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Copy problems into sheets</DialogTitle>
          <DialogDescription>
            Replicate selected problems from this view into one or more existing sheets, or create a
            new sheet.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {chosen.length} of {problems.length} visible problems selected
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 rounded-full text-xs"
              onClick={() => {
                const all = chosen.length === problems.length;
                const next: Record<string, boolean> = {};
                for (const p of problems) next[p.id] = !all;
                setSelectedIds(next);
              }}
            >
              {chosen.length === problems.length ? "Deselect all" : "Select all"}
            </Button>
          </div>

          <div className="max-h-48 divide-y overflow-y-auto rounded-2xl border bg-card">
            {problems.map((p, idx) => (
              <label
                key={`${p.id}-${idx}`}
                className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-sm hover:bg-muted/40"
              >
                <span className="inline-flex min-w-0 items-center gap-2.5">
                  <Checkbox
                    checked={Boolean(selectedIds[p.id])}
                    onCheckedChange={(v) =>
                      setSelectedIds((prev) => ({ ...prev, [p.id]: Boolean(v) }))
                    }
                  />
                  <span className="truncate font-medium">{p.title}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {p.topic}
                  </span>
                </span>
                {p.difficulty && <DifficultyBadge difficulty={p.difficulty} />}
              </label>
            ))}
          </div>

          <div className="grid gap-4 rounded-2xl border bg-muted/35 p-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wider">
                Existing sheets
              </Label>
              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {otherSheets.map((sh) => {
                  const checked = targetSheetIds.includes(sh.id);
                  return (
                    <label
                      key={sh.id}
                      className="flex cursor-pointer items-center gap-2 rounded-xl border bg-card px-3 py-2 text-xs"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          setTargetSheetIds((prev) =>
                            checked ? prev.filter((x) => x !== sh.id) : [...prev, sh.id],
                          )
                        }
                      />
                      <span className="truncate">{sh.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label
                htmlFor="copy-new-sheet"
                className="text-xs font-semibold uppercase tracking-wider"
              >
                Or create new sheet
              </Label>
              <Input
                id="copy-new-sheet"
                value={newSheetName}
                onChange={(e) => setNewSheetName(e.target.value)}
                placeholder="New sheet name (optional)"
                className="bg-card"
              />
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button
              type="button"
              disabled={saving}
              onClick={() => void handleCopy()}
              className="rounded-full"
            >
              {saving ? "Copying…" : `Copy ${chosen.length} problems`}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
