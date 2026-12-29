import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { ChartPoint } from "@/lib/types";

const PAD = { top: 10, right: 62, bottom: 22, left: 2 };

/** Round axis values covering [min, max]. */
function ticks(min: number, max: number, n = 4) {
  const raw = (max - min) / n || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(v || 0); // never "-0" on the axis
  return out;
}

/**
 * Single-series line over a dithered fill, with a crosshair and tooltip.
 * `baseline` draws a labelled dashed reference; `fromBaseline` also anchors the fill to it.
 */
export function LineChart({
  points,
  height = 200,
  baseline,
  baselineLabel,
  fromBaseline = false,
  formatAxis,
  formatTime,
  tooltip,
  label,
}: {
  points: ChartPoint[];
  height?: number;
  baseline?: number;
  baselineLabel?: string;
  fromBaseline?: boolean;
  formatAxis: (v: number) => string;
  formatTime: (t: number) => string;
  tooltip: (index: number) => ReactNode;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId().replace(/[^\w]/g, "");
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const values = points.map((p) => p.v);
  const lo0 = Math.min(...values);
  const hi0 = Math.max(...values);
  // A far-away reference (an old entry price) would flatten the line, so it only joins the scale when close.
  const near = baseline !== undefined && (fromBaseline || (baseline > lo0 - (hi0 - lo0) && baseline < hi0 + (hi0 - lo0)));
  const lo1 = near ? Math.min(lo0, baseline) : lo0;
  const hi1 = near ? Math.max(hi0, baseline) : hi0;
  const pad = (hi1 - lo1 || Math.abs(hi1) || 1) * 0.06;
  const lo = lo1 - pad;
  const hi = hi1 + pad;

  const t0 = points[0]?.t ?? 0;
  const t1 = points.at(-1)?.t ?? 1;
  const innerW = Math.max(width - PAD.left - PAD.right, 1);
  const bottom = height - PAD.bottom;
  const x = (t: number) => PAD.left + (t1 === t0 ? innerW / 2 : ((t - t0) / (t1 - t0)) * innerW);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (bottom - PAD.top);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const base = fromBaseline && baseline !== undefined ? y(baseline) : bottom;
  const at = hover !== null && hover < points.length ? hover : null;

  const move = (clientX: number) => {
    const px = clientX - box.current!.getBoundingClientRect().left;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.t) - px) < Math.abs(x(points[best].t) - px)) best = i;
    });
    setHover(best);
  };

  return (
    <div
      ref={box}
      className="relative rounded"
      style={{ height }}
      role="img"
      aria-label={label}
      tabIndex={0}
      onPointerMove={(e) => points.length && move(e.clientX)}
      onPointerLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
      onKeyDown={(e) => {
        const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        if (!d || !points.length) return;
        e.preventDefault();
        setHover((h) => Math.min(points.length - 1, Math.max(0, (h ?? points.length - 1) + d)));
      }}
    >
      {width > 0 && points.length > 0 && (
        <svg width={width} height={height} className="absolute inset-0" aria-hidden>
          <defs>
            <pattern id={`d${id}`} width="4" height="4" patternUnits="userSpaceOnUse">
              <rect width="2" height="2" fill="var(--accent)" />
            </pattern>
            <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.75" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0.08" />
            </linearGradient>
            <mask id={`m${id}`}>
              <rect width={width} height={bottom} fill={`url(#g${id})`} />
            </mask>
          </defs>
          {ticks(lo, hi).map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--line)" />
              <text x={width - PAD.right + 8} y={y(v) + 3.5} className="num" fontSize="10" fill="var(--faint)">
                {formatAxis(v)}
              </text>
            </g>
          ))}
          {points.length > 1 && (
            <>
              <path d={`${line}L${x(t1)},${base}L${x(t0)},${base}Z`} fill={`url(#d${id})`} mask={`url(#m${id})`} />
              <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
            </>
          )}
          {near && baseline !== undefined && (
            <>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(baseline)} y2={y(baseline)} stroke="var(--muted)" strokeDasharray="3 4" />
              {baselineLabel && (
                <text x={PAD.left + 4} y={y(baseline) - 5} fontSize="10" fill="var(--fg)" stroke="var(--surface)" strokeWidth="4" paintOrder="stroke">
                  {baselineLabel}
                </text>
              )}
            </>
          )}
          {[0, 0.5, 1].map((f) =>
            points.length > 1 || f === 0.5 ? (
              <text
                key={f}
                x={PAD.left + innerW * f}
                y={height - 5}
                textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"}
                fontSize="10"
                fill="var(--faint)"
              >
                {formatTime(t0 + (t1 - t0) * f)}
              </text>
            ) : null,
          )}
          {at !== null && <line x1={x(points[at].t)} x2={x(points[at].t)} y1={PAD.top} y2={bottom} stroke="var(--muted)" />}
          <circle
            cx={x(points[at ?? points.length - 1].t)}
            cy={y(points[at ?? points.length - 1].v)}
            r="4"
            fill="var(--accent)"
            stroke="var(--surface)"
            strokeWidth="2"
          />
        </svg>
      )}
      {at !== null && width > 0 && (
        <div
          className="pointer-events-none absolute top-1 z-10 rounded-lg border border-line-strong bg-surface-2 px-2.5 py-1.5 text-[11px] whitespace-nowrap shadow-xl"
          style={x(points[at].t) > width / 2 ? { right: width - x(points[at].t) + 10 } : { left: x(points[at].t) + 10 }}
        >
          {tooltip(at)}
        </div>
      )}
    </div>
  );
}
