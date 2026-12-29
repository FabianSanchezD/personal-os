import { addDays, today, weekday } from "./dates";
import type { HabitLog, Item } from "./os";
import { remove, upsert } from "./store";

/**
 * Missing one scheduled day ends the streak, unless the streak saver of that month was used on it. The saver covers
 * the whole day, for every habit. Doing a habit on a free day still counts.
 */

/** Days there are to use the saver on a missed day. */
export const SAVE_WITHIN = 3;
export const MILESTONES = [3, 7, 14, 21, 30, 50, 66, 100, 150, 200, 300, 365, 500, 730, 1000];

export type Logs = Item<"hlog">[];
export type Savers = Item<"saver">[];

export function valueOn(logs: Logs, habitId: string, date: string) {
  const log = logs.find((l) => l.id === `${habitId}:${date.slice(0, 4)}`) as HabitLog | undefined;
  return log?.[date.slice(5)] ?? 0;
}

export function setValue(habitId: string, date: string, value: number) {
  upsert("hlog", `${habitId}:${date.slice(0, 4)}`, { [date.slice(5)]: value > 0 ? value : null });
}

export interface Streak {
  /** Days done in the current chain. */
  count: number;
  best: number;
  doneToday: boolean;
  /** Whether today is one of its days. */
  dueToday: boolean;
  /** The streak ends if today is missed. */
  atRisk: boolean;
  /** Share of scheduled days done over the last 30, 0..1. */
  rate: number;
  /** First day each milestone was reached. */
  reached: { days: number; date: string }[];
  next: number | undefined;
}

export function streakOf(h: Item<"habit">, logs: Logs, savers: Savers, now = today()): Streak {
  const mine = new Map<string, number>();
  for (const l of logs) {
    const [id, year] = l.id.split(":");
    if (id !== h.id) continue;
    for (const [k, v] of Object.entries(l)) if (k !== "id") mine.set(`${year}-${k}`, v as number);
  }
  const done = (d: string) => (mine.get(d) ?? 0) >= (h.target || 1);
  const first = [...mine.keys()].reduce((a, b) => (b < a ? b : a), h.created);
  const from30 = addDays(now, -29);

  let count = 0;
  let best = 0;
  let due = 0;
  let hit = 0;
  const reached: Streak["reached"] = [];
  for (let d = first; d <= now; d = addDays(d, 1)) {
    const scheduled = h.days.includes(weekday(d));
    if (done(d)) {
      count++;
      if (count > best) {
        best = count;
        if (MILESTONES.includes(count)) reached.push({ days: count, date: d });
      }
    } else if (scheduled && d !== now && !savers.some((x) => x.day === d)) count = 0;
    if (d >= from30 && scheduled && (d !== now || done(d))) {
      due++;
      if (done(d)) hit++;
    }
  }
  const doneToday = done(now);
  const dueToday = h.days.includes(weekday(now));
  return {
    count,
    best,
    doneToday,
    dueToday,
    atRisk: count > 0 && !doneToday && dueToday,
    rate: due ? hit / due : 0,
    reached,
    next: MILESTONES.find((m) => m > count),
  };
}

export interface Rescue {
  /** The missed day the saver would cover. */
  day: string;
  /** Habits that get their streak back, and how long it would be. */
  habits: { id: string; name: string; count: number }[];
}

/** What the streak saver can still bring back, or null when nothing was lost or the saver of that month is spent. */
export function rescueOf(habits: Item<"habit">[], logs: Logs, savers: Savers, now = today()): Rescue | null {
  let found: Rescue | null = null;
  let most = 0;
  for (let n = 1; n <= SAVE_WITHIN; n++) {
    const day = addDays(now, -n);
    const id = day.slice(0, 7);
    if (savers.some((x) => x.id === id)) continue;
    const saved = habits
      .filter((h) => !h.archived)
      .map((h) => ({ id: h.id, name: h.name, before: streakOf(h, logs, savers, now).count, count: streakOf(h, logs, [...savers, { id, day }], now).count }))
      .filter((h) => h.count > h.before);
    const days = saved.reduce((sum, h) => sum + h.count - h.before, 0);
    if (days > most) [most, found] = [days, { day, habits: saved.map(({ id, name, count }) => ({ id, name, count })) }];
  }
  return found;
}

/** Spends the saver of that day's month. Returns the undo. */
export function spendSaver(day: string) {
  upsert("saver", day.slice(0, 7), { day });
  return () => remove("saver", day.slice(0, 7));
}

/** Share of that day's scheduled habits that were done, 0..1, or null when there were none. */
export function dayScore(habits: Item<"habit">[], logs: Logs, date: string) {
  const due = habits.filter((h) => !h.archived && h.created <= date && h.days.includes(weekday(date)));
  if (!due.length) return null;
  return due.filter((h) => valueOn(logs, h.id, date) >= (h.target || 1)).length / due.length;
}

/** How many of that day's scheduled habits were done. */
export function dayHabits(habits: Item<"habit">[], logs: Logs, date: string) {
  const due = habits.filter((h) => !h.archived && h.created <= date && h.days.includes(weekday(date)));
  return { done: due.filter((h) => valueOn(logs, h.id, date) >= (h.target || 1)).length, total: due.length };
}
