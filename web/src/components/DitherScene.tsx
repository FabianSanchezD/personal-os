import { useEffect, useRef } from "react";
import { useDark } from "@/lib/theme";

const CELL = 4;
const DOT = 2;
const BAYER = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

/** Repeatable pseudo-random value per cell, so the artwork is identical on every visit. */
const noise = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Brightness 0..1 of a stock-exchange facade under a hilly skyline. `x` runs from the right edge. */
function brightness(cx: number, cy: number, w: number, h: number) {
  const y = cy / h;
  const bw = Math.min(h * 1.7, w * 0.5);
  const left = w - bw - h * 0.35;
  const u = (cx - left) / bw;

  const hill = 0.42 + 0.13 * Math.sin(cx * 0.028 + 1) + 0.07 * Math.sin(cx * 0.071) + 0.03 * Math.sin(cx * 0.23);
  let v = y > hill ? 0.46 - (y - hill) * 0.4 : noise(cx, cy) > 0.985 ? 1 : 0;

  const roofTop = 0.2 + Math.abs(u - 0.5) * 0.36;
  if (u > -0.03 && u < 1.03) {
    if (y > roofTop && y < 0.38) v = y < roofTop + 0.035 ? 0.95 : 0.55;
    else if (y >= 0.38 && y < 0.44) v = 0.9;
    else if (y >= 0.44 && y < 0.84) {
      const c = (((u * 8) % 1) + 1) % 1;
      const col = c > 0.24 && c < 0.76;
      v = col ? 0.85 - Math.abs(c - 0.42) * 1.3 : 0.04;
      if (y < 0.475 && c > 0.16 && c < 0.84) v = 0.85;
    }
  }
  if (y >= 0.84 && u > -0.03 - (y - 0.84) * 0.7 && u < 1.03 + (y - 0.84) * 0.7) v = Math.floor((y - 0.84) * 25) % 2 ? 0.3 : 0.75;
  else if (y >= 0.84) v = 0.12 + 0.16 * noise(cx >> 3, cy >> 1);

  // Fade out toward the left, where the text sits.
  const fade = Math.min(1, Math.max(0, (cx / w - 0.22) / 0.42));
  return (v + (v > 0 ? (noise(cx, cy) - 0.5) * 0.16 : 0)) * fade;
}

export function DitherScene({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // The canvas copies the accent color, so it repaints when the theme changes.
  const dark = useDark();

  useEffect(() => {
    const canvas = ref.current!;
    const draw = () => {
      const { width, height } = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.fillStyle = getComputedStyle(canvas).getPropertyValue("--accent");
      const w = Math.ceil(width / CELL);
      const h = Math.ceil(height / CELL);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (brightness(x, y, w, h) > (BAYER[y & 7][x & 7] + 0.5) / 64) ctx.fillRect(x * CELL, y * CELL, DOT, DOT);
        }
      }
    };
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [dark]);

  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className}`} />;
}
