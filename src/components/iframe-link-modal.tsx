import { ArrowUpRight, Loader2, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isDesktopBridgeAvailable, type PreviewBounds } from "@/lib/api";
import { cn } from "@/lib/utils";

function extractHost(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export interface EmbeddableLinkProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  modalTitle?: string;
  children: ReactNode;
}

/**
 * Opens `href` inside an in-app preview modal backed by Electron's WebContentsView,
 * keeping the problem title in the modal header with Close, Esc, resize, and "Open in browser".
 */
export function EmbeddableLink({
  href,
  modalTitle,
  children,
  onClick,
  ...rest
}: EmbeddableLinkProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentUrl, setCurrentUrl] = useState(href);
  const [expandOrigin, setExpandOrigin] = useState<{
    dx: number;
    dy: number;
    sx: number;
    sy: number;
  } | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const viewOpenedRef = useRef(false);

  const getBounds = useCallback((): PreviewBounds | null => {
    const el = viewportRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return null;
    // Wait until CSS scale transform has reached 1:1 so WebContentsView gets full unscaled bounds
    if (el.offsetWidth > 0 && Math.abs(rect.width - el.offsetWidth) > 4) {
      return null;
    }
    return {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  }, []);

  const syncOrOpenPreview = useCallback(() => {
    if (!open) return;
    const bridge = window.sheetStreakApi;
    if (!bridge) return;
    const bounds = getBounds();
    if (!bounds) return;
    if (!viewOpenedRef.current) {
      viewOpenedRef.current = true;
      void bridge.previewOpen({ url: href, bounds });
    } else {
      void bridge.previewResize(bounds);
    }
  }, [open, href, getBounds]);

  useEffect(() => {
    if (!open) {
      setExpanded(false);
      if (viewOpenedRef.current && isDesktopBridgeAvailable()) {
        viewOpenedRef.current = false;
        void window.sheetStreakApi?.previewClose();
      }
      return;
    }

    setCurrentUrl(href);
    setLoading(true);
    setErrorMsg(null);

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setExpanded(true);
      });
    });

    const bridge = window.sheetStreakApi;
    if (!bridge) {
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    const unsubscribe = bridge.onPreviewEvent((evt) => {
      if (evt.type === "loading") setLoading(evt.loading);
      else if (evt.type === "navigated") setCurrentUrl(evt.url);
      else if (evt.type === "error") setErrorMsg(evt.message);
      else if (evt.type === "escape") setOpen(false);
    });

    // Fallback in case transitionend doesn't fire (e.g. reduced motion)
    const openTimer = window.setTimeout(syncOrOpenPreview, 360);

    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncOrOpenPreview) : null;
    if (observer && viewportRef.current) {
      observer.observe(viewportRef.current);
    }
    window.addEventListener("resize", syncOrOpenPreview);

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(openTimer);
      window.removeEventListener("resize", syncOrOpenPreview);
      observer?.disconnect();
      unsubscribe();
      if (viewOpenedRef.current) {
        viewOpenedRef.current = false;
        void bridge.previewClose();
      }
    };
  }, [open, href, syncOrOpenPreview]);

  const captureExpandOrigin = (anchorEl: HTMLAnchorElement) => {
    const sourceEl = anchorEl.closest("li") ?? anchorEl;
    const rect = sourceEl.getBoundingClientRect();
    const modalW = Math.min(window.innerWidth * 0.96, 1152);
    const modalH = window.innerHeight * 0.88;
    setExpandOrigin({
      dx: rect.left + rect.width / 2 - window.innerWidth / 2,
      dy: rect.top + rect.height / 2 - window.innerHeight / 2,
      sx: Math.max(0.25, Math.min(1, rect.width / modalW)),
      sy: Math.max(0.08, Math.min(1, rect.height / modalH)),
    });
  };

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;

    e.preventDefault();
    captureExpandOrigin(e.currentTarget);
    setExpanded(false);
    setOpen(true);
  };

  const handleOpenExternal = () => {
    if (isDesktopBridgeAvailable()) {
      void window.sheetStreakApi?.previewOpenExternal(currentUrl);
    } else {
      window.open(currentUrl, "_blank", "noopener,noreferrer");
    }
  };

  const host = extractHost(currentUrl) || extractHost(href);
  const { className, ...anchorRest } = rest;
  const flipStyle: CSSProperties =
    expandOrigin && !expanded
      ? {
          transform: `translate3d(${expandOrigin.dx}px, ${expandOrigin.dy}px, 0) scale(${expandOrigin.sx}, ${expandOrigin.sy})`,
          opacity: 0.35,
          transition: "none",
        }
      : {
          transform: "translate3d(0px, 0px, 0) scale(1, 1)",
          opacity: 1,
          transition:
            "transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out",
        };

  return (
    <>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        onClick={handleClick}
        className={cn(
          className,
          "transition-all duration-150",
          open && "pointer-events-none scale-95 opacity-0",
        )}
        {...anchorRest}
      >
        {children}
      </a>

      {open && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            style={flipStyle}
            onTransitionEnd={(e) => {
              if (e.target === e.currentTarget && e.propertyName === "transform" && expanded) {
                syncOrOpenPreview();
              }
            }}
            className="flex h-[88vh] w-[96vw] max-w-6xl -translate-x-1/2 -translate-y-1/2 flex-col gap-3 p-4 sm:max-w-6xl data-[state=open]:animate-none data-[state=closed]:animate-none [&>button:last-of-type]:hidden"
          >
            <DialogHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <DialogTitle className="flex items-center gap-2 truncate text-base sm:text-lg">
                  <span className="truncate">{modalTitle || href}</span>
                  {loading && <Loader2 className="size-4 shrink-0 animate-spin text-clay" />}
                </DialogTitle>
                {host && (
                  <p className="truncate font-mono text-xs text-muted-foreground">{host}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleOpenExternal}
                  className="h-8 rounded-full text-xs"
                >
                  Open in browser <ArrowUpRight className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setOpen(false)}
                  aria-label="Close preview"
                  className="h-8 rounded-full text-xs"
                >
                  <X className="size-3.5" /> Close
                </Button>
              </div>
            </DialogHeader>

            <div
              ref={viewportRef}
              className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border bg-muted/25"
            >
              {errorMsg ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                  <p className="text-sm font-medium text-foreground">
                    Could not load preview ({errorMsg})
                  </p>
                  <Button type="button" onClick={handleOpenExternal} className="rounded-full">
                    Open in browser <ArrowUpRight className="size-4" />
                  </Button>
                </div>
              ) : (
                <div className="grid h-full place-items-center text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-2 rounded-full bg-card px-3 py-1.5 shadow-sm">
                    <Loader2 className="size-3.5 animate-spin text-clay" /> Loading browser view…
                  </span>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
