import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import type { CalEvent } from "@/lib/calendar";
import { WEEKDAYS_LONG, weekday, ymd } from "@/lib/dates";
import { useNow } from "@/lib/now";
import type { Item } from "@/lib/os";
import { patch } from "@/lib/store";
import { DAY_MIN, lanes, toMin, toTime, type Entry } from "./agenda";
import { startDrag, useDragging } from "./drag";
import { TaskCheck } from "./parts";
import type { Editing } from "./TaskEditor";
import { tx } from "@/lib/i18n";

const HOUR = 48;
const px = (min: number) => (min / 60) * HOUR;
const COLS = "grid grid-cols-[3.25rem_repeat(7,minmax(0,1fr))]";

export interface DayData {
  date: string;
  entries: Entry[];
  habits: { done: number; total: number } | null;
}
interface Props {
  days: DayData[];
  today: string;
  colorOf: (e: CalEvent) => string;
  onEvent: (e: CalEvent) => void;
  onTask: (t: Editing) => void;
}

/** Seven days by hour. Clicking a free slot starts a task there; tasks can be dragged to another day or hour. */
export function WeekGrid({ days, today, colorOf, onEvent, onTask }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; day: string; min: number | null } | null>(null);
  const now = new Date(useNow());
  const showsToday = days.some((d) => d.date === today);
  useDragging();

  // Only when it opens: changing week keeps the hours in view.
  const opensNow = useRef(showsToday);
  useEffect(() => {
    const hour = opensNow.current ? Math.max(0, new Date().getHours() - 1) : 7;
    box.current!.scrollTop = hour * HOUR;
  }, []);

  function grab(e: PointerEvent<HTMLElement>, t: Item<"task">) {
    let to = { day: t.due!, min: t.time ? toMin(t.time) : null };
    startDrag(e, {
      source: e.currentTarget,
      scrollers: () => [{ el: box.current, top: head.current?.offsetHeight }],
      move: (x, y, top) => {
        const cols = [...box.current!.querySelectorAll<HTMLElement>("[data-day]")];
        const col = cols.findLast((c) => c.getBoundingClientRect().left <= x) ?? cols[0];
        const allDay = y < head.current!.getBoundingClientRect().bottom;
        const min = Math.round((((top - col.getBoundingClientRect().top) / HOUR) * 60) / 15) * 15;
        to = { day: col.dataset.day!, min: allDay ? null : Math.min(DAY_MIN - 15, Math.max(0, min)) };
        setDrag((old) => (old?.day === to.day && old.min === to.min ? old : { id: t.id, ...to }));
      },
      drop: () => patch("task", t.id, { due: to.day, time: to.min === null ? null : toTime(to.min) }),
      end: () => setDrag(null),
    });
  }

  function slot(e: MouseEvent<HTMLElement>, date: string) {
    if (e.target !== e.currentTarget) return;
    const min = ((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR) * 60;
    onTask({ due: date, time: toTime(Math.min(DAY_MIN - 30, Math.floor(min / 30) * 30)) });
  }

  const block = (e: Entry, timed: boolean) => {
    const dim = drag?.id === e.id ? "opacity-40" : "";
    const short = e.end - (e.start ?? 0) < 50;
    const text = `block w-full min-w-0 text-left text-xs leading-4 ${timed && !short ? "line-clamp-3" : "truncate"}`;
    if (e.event) {
      const ev = e.event;
      return (
        <button
          type="button"
          onClick={() => onEvent(ev)}
          title={ev.title}
          className="flex h-full w-full flex-col overflow-hidden rounded-md px-1.5 py-[3px] text-left hover:brightness-110"
          style={{ background: `color-mix(in oklab, ${colorOf(ev)} 22%, var(--surface))` }}
        >
          <span className={text}>{ev.title}</span>
          {timed && !short && <span className="num block text-[11px] text-muted">{toTime(e.start!)}</span>}
        </button>
      );
    }
    const t = e.task!;
    return (
      <div
        onPointerDown={(p) => grab(p, t)}
        title={t.title}
        className={`relative flex h-full items-start gap-1.5 overflow-hidden rounded-md border border-line-strong bg-surface-2 px-1.5 py-[3px] select-none [-webkit-touch-callout:none] ${dim}`}
      >
        <span className="relative z-10 flex pt-px">
          <TaskCheck t={t} size={14} />
        </span>
        <button type="button" onClick={() => onTask(t)} className={`${text} after:absolute after:inset-0 ${t.done ? "text-faint line-through" : ""}`}>
          {t.title}
        </button>
      </div>
    );
  };

  return (
    <div ref={box} className="relative h-[calc(100dvh-10.5rem)] min-h-96 overflow-y-auto rounded-2xl border border-line bg-surface">
      <div ref={head} className="sticky top-0 z-20 border-b border-line-strong bg-surface">
        <div className={COLS}>
          <span />
          {days.map(({ date, habits }) => (
            <div key={date} className="flex items-baseline gap-1.5 border-l border-line px-2 pt-2.5 pb-2 text-xs text-muted">
              {WEEKDAYS_LONG[weekday(date)].slice(0, 3)}
              <span
                aria-current={date === today ? "date" : undefined}
                className={`num text-sm ${date === today ? "-my-0.5 rounded-md bg-fg px-1.5 py-0.5 text-bg" : "text-fg"}`}
              >
                {Number(date.slice(8))}
              </span>
              {habits && (
                <span className="num ml-auto text-[11px] text-faint" title={tx("{0} de {1} hábitos", habits.done, habits.total)} aria-label={tx("{0} de {1} hábitos", habits.done, habits.total)}>
                  {habits.done}/{habits.total}
                </span>
              )}
            </div>
          ))}
        </div>
        <div className={`${COLS} max-h-36 overflow-y-auto border-t border-line`}>
          <span className="px-2 py-1.5 text-[11px] leading-tight text-faint">{tx("Todo el día")}</span>
          {days.map(({ date, entries }) => (
            <div
              key={date}
              onClick={(e) => e.target === e.currentTarget && onTask({ due: date })}
              className={`min-h-9 space-y-1 border-l border-line p-1 pb-2 ${drag?.day === date && drag.min === null ? "bg-active" : ""}`}
            >
              {entries.filter((e) => e.start === null).map((e) => (
                <div key={e.id} className="h-6">
                  {block(e, false)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className={`${COLS} relative`} style={{ height: px(DAY_MIN) }}>
        <div className="relative">
          {Array.from({ length: 23 }, (_, h) => (
            <span key={h} className="num absolute right-2 -translate-y-1/2 text-[11px] text-faint" style={{ top: px((h + 1) * 60) }}>
              {toTime((h + 1) * 60)}
            </span>
          ))}
        </div>
        {Array.from({ length: 23 }, (_, h) => (
          <div key={h} className="pointer-events-none absolute right-0 left-13 border-t border-line" style={{ top: px((h + 1) * 60) }} />
        ))}
        {days.map(({ date, entries }) => (
          <div key={date} data-day={date} onClick={(e) => slot(e, date)} className="relative border-l border-line">
            {lanes(entries.filter((e) => e.start !== null)).map(({ e, lane, of }) => (
              <div
                key={e.id}
                className="absolute p-px"
                style={{
                  top: px(e.start!),
                  height: Math.max(24, px(e.end - e.start!)),
                  left: `${(lane / of) * 100}%`,
                  width: `${100 / of}%`,
                }}
              >
                {block(e, true)}
              </div>
            ))}
            {drag?.day === date && drag.min !== null && (
              <div
                className="num pointer-events-none absolute inset-x-0 z-50 border-t-2 border-accent text-[11px] text-accent-ink"
                style={{ top: px(drag.min) }}
              >
                <span className="absolute right-1 bottom-0.5 rounded bg-surface px-1">{toTime(drag.min)}</span>
              </div>
            )}
            {date === ymd(now) && (
              <div className="pointer-events-none absolute inset-x-0 z-10 h-px bg-down" style={{ top: px(now.getHours() * 60 + now.getMinutes()) }}>
                <span className="absolute -top-[3px] -left-[3px] h-[7px] w-[7px] rounded-full bg-down" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
