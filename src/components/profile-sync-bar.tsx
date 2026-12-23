"use client";

import { CheckCircle2, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTracker } from "@/components/tracker-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { CodingPlatform } from "@/lib/api";

const PLATFORM_LABELS: Record<CodingPlatform, string> = {
  leetcode: "LeetCode",
  gfg: "GFG",
  codeforces: "Codeforces",
  codechef: "CodeChef",
};

export function ProfileSyncBar({ compact = false }: { compact?: boolean }) {
  const {
    linkedProfiles,
    aggregatedStats,
    profileSyncing,
    addLinkedProfile,
    syncAllLinkedProfiles,
    removeLinkedProfile,
  } = useTracker();

  const [platform, setPlatform] = useState<CodingPlatform>("leetcode");
  const [usernameInput, setUsernameInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) {
      setErrorMsg("Enter a username or profile URL.");
      return;
    }
    setErrorMsg("");
    setStatusMsg("");
    try {
      const { autoMarked } = await addLinkedProfile({
        platform,
        username: usernameInput.trim(),
        ...(labelInput.trim() ? { label: labelInput.trim() } : {}),
      });
      setUsernameInput("");
      setLabelInput("");
      setStatusMsg(
        autoMarked > 0
          ? `Profile added! Auto-checked ${autoMarked} recent solve${autoMarked === 1 ? "" : "s"} in your sheets.`
          : "Profile added and synced.",
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to add profile.");
    }
  };

  const handleSyncAll = async () => {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const { autoMarked } = await syncAllLinkedProfiles();
      setStatusMsg(
        autoMarked > 0
          ? `All profiles synced! Auto-checked ${autoMarked} recent solve${autoMarked === 1 ? "" : "s"}.`
          : "All linked profiles synced.",
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to sync profiles.");
    }
  };

  const containerClass = compact
    ? "rounded-3xl border bg-card p-4 sm:p-5 space-y-3"
    : "mt-4 rounded-2xl border bg-muted/35 p-4 space-y-3";

  return (
    <div className={containerClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">
            Linked coding profiles ({linkedProfiles.length})
            {aggregatedStats && linkedProfiles.length > 0 && (
              <span className="ml-2 font-mono text-xs font-medium text-clay">
                · {aggregatedStats.totalSolved} total solved
              </span>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            Add multiple accounts across LeetCode, GFG, Codeforces, and CodeChef — totals are
            aggregated automatically.
          </p>
        </div>
        {linkedProfiles.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={profileSyncing}
            onClick={() => void handleSyncAll()}
            className="h-8 rounded-full text-xs"
          >
            {profileSyncing ? (
              <>
                <Loader2 className="size-3.5 animate-spin" /> Syncing…
              </>
            ) : (
              <>
                <RefreshCw className="size-3.5" /> Sync all
              </>
            )}
          </Button>
        )}
      </div>

      <form onSubmit={(e) => void handleAdd(e)} className="flex flex-wrap items-center gap-2">
        <Select value={platform} onValueChange={(v) => setPlatform(v as CodingPlatform)}>
          <SelectTrigger className="h-9 w-36 bg-background text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="leetcode">LeetCode</SelectItem>
            <SelectItem value="gfg">GeeksforGeeks</SelectItem>
            <SelectItem value="codeforces">Codeforces</SelectItem>
            <SelectItem value="codechef">CodeChef</SelectItem>
          </SelectContent>
        </Select>

        <Input
          value={usernameInput}
          onChange={(e) => setUsernameInput(e.target.value)}
          placeholder="Username or profile URL"
          className="h-9 min-w-[180px] flex-1 bg-background text-sm"
          aria-label="Profile username"
        />

        <Input
          value={labelInput}
          onChange={(e) => setLabelInput(e.target.value)}
          placeholder="Label (e.g. Main, Alt)"
          className="h-9 w-36 bg-background text-xs"
          aria-label="Profile label"
        />

        <Button type="submit" disabled={profileSyncing} className="h-9 rounded-full">
          {profileSyncing ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Adding…
            </>
          ) : (
            <>
              <Plus className="size-4" /> Add profile
            </>
          )}
        </Button>
      </form>

      {linkedProfiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {linkedProfiles.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs"
            >
              <span className="font-mono text-[11px] font-semibold uppercase text-clay">
                {PLATFORM_LABELS[p.platform]}
              </span>
              <span className="font-medium">@{p.username}</span>
              {p.label && <span className="text-muted-foreground">({p.label})</span>}
              <span className="font-mono text-[11px] text-muted-foreground">
                · {p.stats?.solved?.total ?? 0}
              </span>
              <button
                type="button"
                onClick={() => void removeLinkedProfile(p.id)}
                className="ml-0.5 rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={`Remove ${p.platform} profile ${p.username}`}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {statusMsg && (
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-clay">
          <CheckCircle2 className="size-3.5" /> {statusMsg}
        </p>
      )}
      {errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}
    </div>
  );
}
