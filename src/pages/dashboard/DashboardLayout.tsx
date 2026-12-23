import { Link, Outlet, useLocation } from "react-router-dom";
import { Code2, Database, Download, FolderOpen, FolderSync, LayoutDashboard, Upload } from "lucide-react";
import { useState } from "react";
import appConfig from "@app-config";
import { GeminiKeyDialog } from "@/components/gemini-key-dialog";
import { Logo } from "@/components/logo";
import { TrackerProvider, useTracker } from "@/components/tracker-provider";
import { sheetProgress } from "@/lib/tracker";
import { cn } from "@/lib/utils";

const itemClass =
  "flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground";
const activeClass = "bg-sidebar-accent text-sidebar-foreground font-medium";

export default function DashboardLayout() {
  return (
    <TrackerProvider>
      <Shell />
    </TrackerProvider>
  );
}

function Shell() {
  const { pathname } = useLocation();
  const {
    sheets,
    state,
    backendConnected,
    exportJsonBackup,
    importJsonBackup,
    syncSheetsFolder,
    openSheetsFolder,
  } = useTracker();
  const [backupNotice, setBackupNotice] = useState("");

  const handleExport = async () => {
    try {
      const res = await exportJsonBackup();
      if (!res.canceled) {
        setBackupNotice("Exported JSON backup.");
        setTimeout(() => setBackupNotice(""), 3000);
      }
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const handleImport = async () => {
    try {
      const res = await importJsonBackup();
      if (!res.canceled) {
        setBackupNotice(`Imported ${res.sheetsCount ?? 0} sheets.`);
        setTimeout(() => setBackupNotice(""), 3000);
      }
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : "Import failed.");
    }
  };

  const handleSyncFolder = async () => {
    try {
      const res = await syncSheetsFolder();
      setBackupNotice(
        res.foundCount > 0
          ? `Found ${res.foundCount} in ${appConfig.sheetsFolderName} (${res.syncedCount} updated).`
          : `No sheets in ${appConfig.sheetsFolderName} folder yet.`,
      );
      setTimeout(() => setBackupNotice(""), 3500);
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : "Folder sync failed.");
    }
  };

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="flex flex-col bg-sidebar text-sidebar-foreground lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-5">
          <Link to="/" aria-label={`${appConfig.appName} home`}>
            <Logo onDark />
          </Link>
        </div>
        <nav
          aria-label="Sheets"
          className="flex flex-1 gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:pb-6"
        >
          <Link
            to="/dashboard"
            className={cn(itemClass, "shrink-0", pathname === "/dashboard" && activeClass)}
          >
            <span className="inline-flex items-center gap-2">
              <LayoutDashboard className="size-4" /> Overview
            </span>
          </Link>
          <Link
            to="/dashboard/platforms"
            className={cn(
              itemClass,
              "shrink-0",
              pathname === "/dashboard/platforms" && activeClass,
            )}
          >
            <span className="inline-flex items-center gap-2">
              <Code2 className="size-4" /> LeetCode &amp; GFG
            </span>
          </Link>
          <p className="hidden px-3 pb-1 pt-5 text-xs font-medium text-sage lg:block">Sheets</p>
          {sheets.map((sheet) => {
            const p = sheetProgress(sheet, state.done);
            const to = `/dashboard/${sheet.id}`;
            return (
              <Link
                key={sheet.id}
                to={to}
                className={cn(itemClass, "shrink-0", pathname === to && activeClass)}
              >
                <span className="truncate">{sheet.name}</span>
                <span className="shrink-0 font-mono text-xs tabular-nums text-sidebar-primary">
                  {p.percent}%
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden border-t border-sidebar-border px-4 py-3.5 text-xs text-sidebar-foreground/75 lg:block space-y-2.5">
          <div className="flex items-center gap-2">
            <Database className="size-3.5 text-amber" />
            <span>{backendConnected ? "Local app data saved" : "Local browser storage"}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sidebar-border bg-sidebar-accent/40 px-2.5 py-1.5 text-[11px] font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
            >
              <Download className="size-3" /> Export JSON
            </button>
            <button
              type="button"
              onClick={() => void handleImport()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sidebar-border bg-sidebar-accent/40 px-2.5 py-1.5 text-[11px] font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
            >
              <Upload className="size-3" /> Import JSON
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSyncFolder()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sidebar-border bg-sidebar-accent/40 px-2.5 py-1.5 text-[11px] font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
            >
              <FolderSync className="size-3" /> Sync {appConfig.sheetsFolderName}
            </button>
            <button
              type="button"
              title={`Open ${appConfig.sheetsFolderName} folder`}
              aria-label={`Open ${appConfig.sheetsFolderName} folder`}
              onClick={() => void openSheetsFolder()}
              className="grid size-7 shrink-0 place-items-center rounded-lg border border-sidebar-border bg-sidebar-accent/40 text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
            >
              <FolderOpen className="size-3.5" />
            </button>
          </div>
          {backupNotice && (
            <p className="text-[11px] text-amber">{backupNotice}</p>
          )}
          <GeminiKeyDialog />
        </div>
      </aside>
      <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-10">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
