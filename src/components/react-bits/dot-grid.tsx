"use client";

import { useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface DotGridProps {
  dotSize?: number;
  gap?: number;
  baseColor?: string;
  activeColor?: string;
  proximity?: number;
  shockRadius?: number;
  shockStrength?: number;
  className?: string;
}

interface Dot {
  cx: number;
  cy: number;
  xOffset: number;
  yOffset: number;
  vx: number;
  vy: number;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return null;
  return {
    r: parseInt(m[1]!, 16),
    g: parseInt(m[2]!, 16),
    b: parseInt(m[3]!, 16),
  };
}

/**
 * Interactive DotGrid background inspired by React Bits (reactbits.dev/backgrounds/dot-grid).
 * Renders a responsive canvas dot matrix that reacts smoothly to cursor proximity and clicks.
 */
export function DotGrid({
  dotSize = 3,
  gap = 26,
  baseColor = "#c8bfb2",
  activeColor = "#c96a3b",
  proximity = 140,
  shockRadius = 220,
  shockStrength = 6,
  className,
}: DotGridProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dotsRef = useRef<Dot[]>([]);
  const pointerRef = useRef({ x: -9999, y: -9999 });

  const buildGrid = useCallback(() => {
    const wrap = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const { width, height } = wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext("2d");
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cell = dotSize + gap;
    const cols = Math.floor((width + gap) / cell);
    const rows = Math.floor((height + gap) / cell);
    const startX = (width - (cols * cell - gap)) / 2 + dotSize / 2;
    const startY = (height - (rows * cell - gap)) / 2 + dotSize / 2;

    const dots: Dot[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        dots.push({
          cx: startX + c * cell,
          cy: startY + r * cell,
          xOffset: 0,
          yOffset: 0,
          vx: 0,
          vy: 0,
        });
      }
    }
    dotsRef.current = dots;
  }, [dotSize, gap]);

  useEffect(() => {
    buildGrid();
    const ro = new ResizeObserver(buildGrid);
    if (wrapperRef.current) ro.observe(wrapperRef.current);
    return () => ro.disconnect();
  }, [buildGrid]);

  useEffect(() => {
    let rafId = 0;
    const baseRgb = hexToRgb(baseColor) ?? { r: 200, g: 191, b: 178 };
    const activeRgb = hexToRgb(activeColor) ?? { r: 201, g: 106, b: 59 };
    const proxSq = proximity * proximity;
    const radius = dotSize / 2;

    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const { width, height } = canvas.getBoundingClientRect();
          ctx.clearRect(0, 0, width, height);

          const px = pointerRef.current.x;
          const py = pointerRef.current.y;

          for (const dot of dotsRef.current) {
            // Spring physics back to rest position
            dot.vx += -dot.xOffset * 0.08;
            dot.vy += -dot.yOffset * 0.08;
            dot.vx *= 0.82;
            dot.vy *= 0.82;
            dot.xOffset += dot.vx;
            dot.yOffset += dot.vy;

            const ox = dot.cx + dot.xOffset;
            const oy = dot.cy + dot.yOffset;
            const dx = dot.cx - px;
            const dy = dot.cy - py;
            const dsq = dx * dx + dy * dy;

            let fill = `rgb(${baseRgb.r}, ${baseRgb.g}, ${baseRgb.b})`;
            let drawRadius = radius;

            if (dsq < proxSq) {
              const dist = Math.sqrt(dsq);
              const t = 1 - dist / proximity;
              const r = Math.round(baseRgb.r + (activeRgb.r - baseRgb.r) * t);
              const g = Math.round(baseRgb.g + (activeRgb.g - baseRgb.g) * t);
              const b = Math.round(baseRgb.b + (activeRgb.b - baseRgb.b) * t);
              fill = `rgb(${r}, ${g}, ${b})`;
              drawRadius = radius + t * 1.4;
            }

            ctx.beginPath();
            ctx.arc(ox, oy, drawRadius, 0, Math.PI * 2);
            ctx.fillStyle = fill;
            ctx.fill();
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [activeColor, baseColor, dotSize, proximity]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      pointerRef.current.x = e.clientX - rect.left;
      pointerRef.current.y = e.clientY - rect.top;
    };

    const onClick = (e: MouseEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      if (cx < 0 || cy < 0 || cx > rect.width || cy > rect.height) return;

      for (const dot of dotsRef.current) {
        const dx = dot.cx - cx;
        const dy = dot.cy - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < shockRadius && dist > 0) {
          const falloff = 1 - dist / shockRadius;
          const impulse = falloff * shockStrength;
          dot.vx += (dx / dist) * impulse;
          dot.vy += (dy / dist) * impulse;
        }
      }
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("click", onClick);
    };
  }, [shockRadius, shockStrength]);

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    >
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  );
}
