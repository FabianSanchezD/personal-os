import { locale } from "./i18n";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { api } from "./api";
import { addDays, day, ymd } from "./dates";
import type { Color } from "./os";
import { useItems } from "./store";

export interface Calendar {
  id: string;
  name: string;
  color: Color;
  error: string | null;
  syncedAt: string | null;
}

/** Event as the server sends it: wall-clock times in its own zone. */
interface Raw {
  id: string;
  cal: string;
  title: string;
  start: string;
  end: string;
  tz: string | null;
  allDay: boolean;
  location: string | null;
  url: string | null;
}

/** Event in local time. */
export interface CalEvent {
  id: string;
  cal: string;
  title: string;
  /** For all-day events: local midnight, end exclusive. */
  start: Date;
  end: Date;
  allDay: boolean;
  location: string | null;
  url: string | null;
}

const formats = new Map<string, Intl.DateTimeFormat | null>();

/** How far `tz` is ahead of UTC at that instant, in ms. */
function offset(at: number, tz: string) {
  let f = formats.get(tz);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
      });
    } catch {
      f = null; // zone name the browser doesn't know: treat as local
    }
    formats.set(tz, f);
  }
  if (!f) return -new Date(at).getTimezoneOffset() * 60_000;
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - at;
}

export function toLocal(wall: string, tz: string | null) {
  if (wall.length === 10) return day(wall);
  if (!tz) return new Date(wall);
  const utc = Date.parse(`${wall}:00Z`);
  // The second pass settles times next to a daylight-saving change.
  const guess = utc - offset(utc, tz);
  return new Date(utc - offset(guess, tz));
}

// ---- cache ----

type Reply = { calendars: Calendar[]; events: Raw[] };
type Range = { at: number; events: CalEvent[]; loading: boolean };
const NONE: CalEvent[] = [];
const FRESH_MS = 5 * 60_000;
const ranges = new Map<string, Range>();
const listeners = new Set<() => void>();
let calendars: Calendar[] | null = null;
const emit = () => listeners.forEach((l) => l());
const sub = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

// The current range survives a reload, so the day is there offline too.
const SAVED = "os:calendar";

async function load(key: string) {
  const r = ranges.get(key) ?? { at: 0, events: NONE, loading: false };
  if (r.loading || Date.now() - r.at < FRESH_MS) return;
  ranges.set(key, { ...r, loading: true });
  const [from, to] = key.split("/");
  try {
    const j = await api<Reply>(`/api/calendar?from=${from}&to=${to}`);
    show(key, j, Date.now());
    try {
      localStorage.setItem(SAVED, JSON.stringify({ key, j }));
    } catch {}
  } catch {
    ranges.set(key, { ...r, loading: false });
  }
}

function show(key: string, j: Reply, at: number) {
  calendars = j.calendars;
  const events = j.events
    .map((e) => ({ ...e, start: toLocal(e.start, e.tz), end: toLocal(e.end, e.tz) }))
    .sort((a, b) => +a.start - +b.start);
  ranges.set(key, { at, events, loading: false });
  emit();
}

try {
  const { key, j } = JSON.parse(localStorage.getItem(SAVED) ?? "");
  show(key, j, 0);
} catch {}

/** Events touching the days from..to (exclusive), in local time and sorted. */
export function useEvents(from: string, to: string): CalEvent[] {
  // Whole-month windows, so moving between weeks reuses the same answer.
  const key = `${from.slice(0, 7)}-01/${addDays(`${addDays(to, 31).slice(0, 7)}-01`, 7)}`;
  useEffect(() => {
    void load(key);
    const wake = () => document.visibilityState === "visible" && void load(key);
    document.addEventListener("visibilitychange", wake);
    return () => document.removeEventListener("visibilitychange", wake);
  }, [key]);
  const all = useSyncExternalStore(sub, () => ranges.get(key)?.events ?? NONE);
  return useMemo(() => {
    const [a, b] = [+day(from), +day(to)];
    return all.filter((e) => +e.start < b && (+e.end > a || +e.start >= a));
  }, [all, from, to]);
}

/**
 * What an event shares with its repetitions, as an item id. The server sends `uid_start`, and Google's uid is
 * `id@google.com`, or `id_Rdate@google.com` after "this and following events" is edited.
 */
export const seriesOf = (e: { id: string }) =>
  e.id
    .replace(/_\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/, "")
    .replace(/(_R\d{8}(T\d{6})?)?@google\.com$/, "")
    .replace(/[^\w:-]/g, "-")
    .slice(-80);

/** The color chosen for the event, or its calendar's. */
export function useEventColor(): (e: CalEvent) => Color {
  const own = useItems("evcolor");
  const cals = useCalendars();
  return useMemo(() => {
    const bySeries = new Map(own.map((x) => [x.id, x.color]));
    const byCal = new Map(cals?.map((c) => [c.id, c.color]));
    return (e) => bySeries.get(seriesOf(e)) ?? byCal.get(e.cal) ?? "blue";
  }, [own, cals]);
}

/** null until the first answer. */
export const useCalendars = () => useSyncExternalStore(sub, () => calendars);

export async function calendarAction(body: { type: "add" | "remove" | "update" | "refresh"; [k: string]: unknown }) {
  await api("/api/calendar", body);
  const keys = [...ranges.keys()];
  for (const key of keys) ranges.set(key, { ...ranges.get(key)!, at: 0, loading: false });
  await Promise.all(keys.map(load));
}

/** Whether an event is on that local day. */
export const isOn = (e: CalEvent, date: string) => ymd(e.start) <= date && (+e.end > +day(date) || ymd(e.start) === date);
export const hhmm = (d: Date) => d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
