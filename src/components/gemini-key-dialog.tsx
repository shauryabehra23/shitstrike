"use client";

import { CheckCircle2, KeyRound, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTracker } from "@/components/tracker-provider";
import { Button } from "@/components/ui/button";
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
import { getStoredGeminiKey, setStoredGeminiKey } from "@/lib/api";

export function GeminiKeyDialog() {
  const { geminiConfigured, refreshBackendStatus } = useTracker();
  const [open, setOpen] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [saved, setSaved] = useState(false);

  const storedKey = getStoredGeminiKey();
  const hasUserKey = Boolean(storedKey);
  const hasAnyKey = geminiConfigured || hasUserKey;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setKeyInput(getStoredGeminiKey());
      setSaved(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStoredGeminiKey(keyInput);
    setSaved(true);
    await refreshBackendStatus();
  };

  const handleClear = async () => {
    setStoredGeminiKey("");
    setKeyInput("");
    setSaved(false);
    await refreshBackendStatus();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="mt-1.5 flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
        >
          <Sparkles className="size-3.5 shrink-0 text-sage" />
          <span className="truncate">
            {hasUserKey
              ? "Gemini AI (your key)"
              : hasAnyKey
                ? "Gemini AI ready (dev)"
                : "Add Gemini API key"}
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-clay" />
              Gemini API Key
            </DialogTitle>
            <DialogDescription>
              Use your own Google Gemini API key for AI problem matching. It is stored only in your
              browser&apos;s localStorage and sent via the{" "}
              <code className="font-mono text-xs">x-gemini-api-key</code> header.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="sidebar-gemini-key">API Key</Label>
            <Input
              id="sidebar-gemini-key"
              type="password"
              value={keyInput}
              onChange={(e) => {
                setKeyInput(e.target.value);
                setSaved(false);
              }}
              placeholder="AIza..."
              className="font-mono text-xs"
            />
            {geminiConfigured && !hasUserKey && (
              <p className="text-xs text-muted-foreground">
                Currently using the server&apos;s development{" "}
                <code className="font-mono">GEMINI_API_KEY</code>. Saving a key here overrides it
                for your browser.
              </p>
            )}
          </div>

          <DialogFooter className="flex-wrap items-center justify-between gap-2 sm:justify-between">
            {hasUserKey ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => void handleClear()}
              >
                <Trash2 className="size-3.5" /> Clear key
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              {saved && (
                <span className="inline-flex items-center gap-1 text-xs text-clay">
                  <CheckCircle2 className="size-3.5" /> Saved
                </span>
              )}
              <Button type="submit" className="rounded-full">
                Save key
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
