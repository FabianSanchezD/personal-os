import { memo, useCallback, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { MONTHS, WEEKDAYS, weekday, ymd } from "@/lib/dates";
import { useToday } from "@/lib/now";
import { pixel } from "./kit";
import { tx } from "@/lib/i18n";

/** A year as GitHub draws it: weeks are columns, Monday on top. One path per shade, so 365 days cost a handful of nodes. */
const PITCH = 13;
const CELL = 11;
const TOP = 14;
/** Color strength for the five shades between empty and full. */
const SHADES = [0.01, 0.23, 0.47, 0.73, 1];

interface Props {
  year: number;
  /** 0..1, or null when the day doesn't apply. Memoize it: the grid redraws when it changes. */
  level: (date: string) => number | null;
  color: string;
  /** Text of a day, shown below the grid. */
  label: (date: string) => string;
  /** Edits a day: click, Enter, or the button that a tap shows. Never called for future days. */
  onPick?: (date: string) => void;
  pickLabel?: (date: string) => string;
  /** Called when the selected day changes. */
  onSelect?: (date: string) => void;
  /** Small, without labels or interaction, for comparing several. */
  compact?: boolean;
}

const square = (col: number, row: number, top: number) => `M${col * PITCH} ${top + row * PITCH}h${CELL}v${CELL}h-${CELL}z`;

export const YearGrid = memo(function YearGrid({ year, level, color, label, onPick, pickLabel, onSelect, compact }: Props) {
  const today = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const pointer = useRef("mouse");
  const top = compact ? 0 : TOP;

  const { days, offset } = useMemo(() => {
    const days: string[] = [];
    for (let i = 1; ; i++) {
      const d = new Date(year, 0, i);
      if (d.getFullYear() !== year) break;
      days.push(ymd(d));
    }
    return { days, offset: weekday(days[0]) };
  }, [year]);
  const cols = Math.ceil((days.length + offset) / 7);
  const width = cols * PITCH - (PITCH - CELL);
  const height = top + 7 * PITCH - (PITCH - CELL);

  // [not applicable, empty, five shades, future]
  const paths = useMemo(() => {
    const out = Array<string>(8).fill("");
    days.forEach((date, i) => {
      const n = i + offset;
      let shade = 7;
      if (date <= today) {
        const v = level(date);
        shade = v === null ? 0 : v <= 0 ? 1 : 1 + Math.ceil(Math.min(1, v) * 5 - 1e-9);
      }
      out[shade] += square(Math.floor(n / 7), n % 7, top);
    });
    return out;
  }, [days, offset, level, today, top]);

  const spot = (date: string) => {
    const i = days.indexOf(date);
    if (i < 0) return null;
    const n = i + offset;
    return { x: Math.floor(n / 7) * PITCH, y: top + (n % 7) * PITCH };
  };

  // On the phone the grid scrolls sideways; open it with the current week in view.
  const scroller = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el || el.scrollWidth <= el.clientWidth) return;
      const now = new Date();
      const passed = year === now.getFullYear() ? (now.getTime() - new Date(year, 0, 1).getTime()) / 86_400_000 : 366;
      el.scrollLeft = (Math.ceil((passed + offset) / 7) / cols) * el.scrollWidth - el.clientWidth + 8;
    },
    [year, offset, cols],
  );

  const at = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const col = Math.floor(((e.clientX - r.left) * width) / r.width / PITCH);
    const row = Math.floor((((e.clientY - r.top) * height) / r.height - top) / PITCH);
    if (row < 0 || row > 6) return null;
    return days[col * 7 + row - offset] ?? null;
  };

  const select = (date: string) => {
    setPicked(date);
    setHover(null);
    onSelect?.(date);
  };

  const selected = picked?.startsWith(`${year}-`) ? picked : today.startsWith(`${year}-`) ? today : null;
  const shown = hover ?? selected;
  const editable = !!shown && shown <= today;

  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (step) {
      e.preventDefault();
      const from = selected ? days.indexOf(selected) : -step;
      setTouched(false);
      select(days[Math.min(days.length - 1, Math.max(0, from + step))]);
    } else if ((e.key === "Enter" || e.key === " ") && selected && selected <= today) {
      e.preventDefault();
      onPick?.(selected);
    }
  };

  const svg = (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={`block w-full touch-manipulation select-none ${compact ? "" : "max-md:w-[880px]"} ${onPick || onSelect ? "cursor-pointer" : ""}`}
      shapeRendering="crispEdges"
      {...(compact
        ? { "aria-hidden": true }
        : {
            role: "application",
            tabIndex: 0,
            "aria-label": tx("Año {0}. Usa las flechas para elegir un día.", year),
            onKeyDown: onKey,
            onPointerDown: (e) => (pointer.current = e.pointerType),
            onPointerMove: (e) => e.pointerType === "mouse" && setHover(at(e)),
            onPointerLeave: () => setHover(null),
            onClick: (e) => {
              const date = at(e);
              if (!date) return;
              const touch = pointer.current !== "mouse";
              setTouched(touch);
              select(date);
              // A finger covers several days: on touch, editing takes the button below.
              if (!touch && date <= today) onPick?.(date);
            },
          })}
    >
      {!compact &&
        MONTHS.map((m, i) => {
          const s = spot(`${year}-${String(i + 1).padStart(2, "0")}-01`)!;
          return (
            <text key={m} x={s.x} y={8} className="fill-faint text-[8px] max-md:text-[9px]">
              {m}
            </text>
          );
        })}
      {paths.map(
        (d, i) =>
          d && (
            <path
              key={i}
              d={d}
              fill={i === 0 ? "var(--hover)" : i === 1 || i === 7 ? "var(--active)" : pixel(color, SHADES[i - 2])}
              opacity={i === 7 ? 0.4 : undefined}
            />
          ),
      )}
      {!compact &&
        [today, shown].map((date, i) => {
          const s = date ? spot(date) : null;
          return s && <rect key={i} x={s.x - 0.5} y={s.y - 0.5} width={CELL + 1} height={CELL + 1} fill="none" stroke={i ? "var(--fg)" : "var(--muted)"} strokeWidth="1" />;
        })}
    </svg>
  );

  if (compact) return svg;
  return (
    <div>
      <div className="flex gap-2">
        <div aria-hidden className="flex shrink-0 flex-col text-[11px] leading-none text-faint">
          <span style={{ flexGrow: TOP, flexBasis: 0 }} />
          {WEEKDAYS.map((name, i) => (i % 2 ? "" : name)).map((d, i) => (
            <span key={i} className="flex min-h-0 w-2.5 items-center" style={{ flexGrow: i === 6 ? CELL : PITCH, flexBasis: 0 }}>
              {d}
            </span>
          ))}
        </div>
        <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain">
          <div className="p-px">{svg}</div>
        </div>
      </div>
      <div className="mt-2 flex min-h-6 flex-wrap items-center justify-between gap-x-3 gap-y-1 pl-[18px] text-xs text-muted pointer-coarse:min-h-11">
        <span aria-live="polite">{shown ? label(shown) : tx("Elige un día para ver el detalle.")}</span>
        {touched && editable && onPick && pickLabel && (
          <button type="button" onClick={() => onPick(shown)} className="h-11 rounded-lg border border-line px-3 text-fg">
            {pickLabel(shown)}
          </button>
        )}
      </div>
    </div>
  );
});

export function YearNav({ year, onChange, min }: { year: number; onChange: (y: number) => void; min?: number }) {
  const current = Number(useToday().slice(0, 4));
  const btn = "flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg disabled:opacity-30 pointer-coarse:h-11 pointer-coarse:w-11";
  return (
    <div className="flex items-center">
      <button type="button" className={btn} aria-label={tx("Año anterior")} disabled={min !== undefined && year <= min} onClick={() => onChange(year - 1)}>
        ‹
      </button>
      <span className="num w-12 text-center text-sm">{year}</span>
      <button type="button" className={btn} aria-label={tx("Año siguiente")} disabled={year >= current} onClick={() => onChange(year + 1)}>
        ›
      </button>
    </div>
  );
}
