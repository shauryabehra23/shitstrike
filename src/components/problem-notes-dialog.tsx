"use client";

import { StickyNote } from "lucide-react";
import { useEffect, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Problem } from "@/lib/sheets";
import { problemKey } from "@/lib/tracker";
import { cn } from "@/lib/utils";

export function ProblemNotesDialog({ sheetId, problem }: { sheetId: string; problem: Problem }) {
  const { sheets, state, updateProblemNotes } = useTracker();
  const [open, setOpen] = useState(false);

  const currentSharedNote = state.notes?.[problem.id] ?? problem.notes ?? "";
  const currentSheetNote =
    state.sheetNotes?.[problemKey(sheetId, problem.id)] ?? problem.sheetNotes ?? "";

  const [sharedNote, setSharedNote] = useState(currentSharedNote);
  const [sheetNote, setSheetNote] = useState(currentSheetNote);

  useEffect(() => {
    if (open) {
      setSharedNote(currentSharedNote);
      setSheetNote(currentSheetNote);
    }
  }, [open, currentSharedNote, currentSheetNote]);

  const sheetsWithProblem = sheets.filter((s) => s.problems.some((p) => p.id === problem.id));
  const hasAnyNote = Boolean(currentSharedNote.trim() || currentSheetNote.trim());

  const handleSave = () => {
    updateProblemNotes(sheetId, problem.id, {
      notes: sharedNote,
      sheetNotes: sheetNote,
    });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`Notes for ${problem.title}`}
          title={hasAnyNote ? "View or edit notes" : "Add notes"}
          className={cn(
            "grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted",
            hasAnyNote && "text-clay",
          )}
        >
          <StickyNote className={cn("size-4", hasAnyNote && "fill-amber/40 text-clay")} />
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl">{problem.title}</DialogTitle>
          <DialogDescription>
            Shared notes sync across every sheet containing this problem
            {sheetsWithProblem.length > 1
              ? ` (${sheetsWithProblem.map((s) => s.name).join(", ")})`
              : ""}
            .
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label
              htmlFor={`shared-note-${problem.id}`}
              className="text-xs font-semibold uppercase tracking-wider"
            >
              Shared Problem Notes (all copies across sheets)
            </Label>
            <Textarea
              id={`shared-note-${problem.id}`}
              value={sharedNote}
              onChange={(e) => setSharedNote(e.target.value)}
              rows={4}
              placeholder="Key intuition, edge cases, time/space complexity..."
              className="text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor={`sheet-note-${problem.id}`}
              className="text-xs font-semibold uppercase tracking-wider"
            >
              This Sheet Only Note
            </Label>
            <Textarea
              id={`sheet-note-${problem.id}`}
              value={sheetNote}
              onChange={(e) => setSheetNote(e.target.value)}
              rows={2}
              placeholder="Optional reminder specific to this sheet..."
              className="text-sm"
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button type="button" className="rounded-full" onClick={handleSave}>
            Save notes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
