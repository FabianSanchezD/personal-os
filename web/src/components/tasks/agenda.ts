import { hhmm, isOn, type CalEvent } from "@/lib/calendar";
import { addDays, day } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import type { Item } from "@/lib/os";

/** Something on one day of the planner. Minutes count from midnight; `start` is null for all-day entries. */
export interface Entry {
  id: string;
  title: string;
  start: number | null;
  end: number;
  event?: CalEvent;
  task?: Item<"task">;
}

export const DAY_MIN = 1440;
/** A task takes this long in the grid, and nothing is drawn shorter. */
const SLOT = 30;
const pad = (n: number) => String(n).padStart(2, "0");
export const toMin = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const toTime = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** Events and tasks of a day: first the ones without an hour, then by hour. */
export function entriesOn(date: string, events: CalEvent[], tasks: Item<"task">[]): Entry[] {
  const [from, to] = [day(date), day(addDays(date, 1))];
  const list: Entry[] = events
    .filter((e) => isOn(e, date))
    .map((e) => {
      const whole = e.allDay || +e.end - +e.start >= 86_400_000 || (e.start <= from && e.end >= to);
      return {
        id: e.id,
        title: e.title,
        start: whole ? null : e.start < from ? 0 : minutes(e.start),
        end: e.end >= to ? DAY_MIN : minutes(e.end),
        event: e,
      };
    });
  for (const t of tasks) {
    if (t.due !== date) continue;
    const start = t.time ? toMin(t.time) : null;
    list.push({ id: t.id, title: t.title, start, end: (start ?? 0) + SLOT, task: t });
  }
  return list.sort((a, b) => (a.start ?? -1) - (b.start ?? -1) || b.end - a.end);
}

/** Splits entries that overlap into side by side lanes. Expects them sorted by start. */
export function lanes(entries: Entry[]) {
  const out: { e: Entry; lane: number; of: number }[] = [];
  let group: typeof out = [];
  let ends: number[] = [];
  const close = () => {
    group.forEach((x) => (x.of = ends.length));
    group = [];
    ends = [];
  };
  for (const e of entries) {
    const start = e.start ?? 0;
    if (ends.length && ends.every((end) => end <= start)) close();
    const free = ends.findIndex((end) => end <= start);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = Math.max(e.end, start + SLOT);
    const x = { e, lane, of: 1 };
    group.push(x);
    out.push(x);
  }
  close();
  return out;
}

export const timeRange = (e: CalEvent) => tx("{0} a {1}", hhmm(e.start), hhmm(e.end));
