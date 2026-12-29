import { addDays, today, weekday } from "./dates";
import type { HabitLog, Item } from "./os";
import { upsert } from "./store";

/**
 * Atomic Habits rules: one missed day is an accident, two are a warning, and the third in a row ends the streak.
 * Only days the habit is scheduled for can be missed; doing it on a free day still counts.
 */
export const MISSES_TO_BREAK = 3;
export const MILESTONES = [3, 7, 14, 21, 30, 50, 66, 100, 150, 200, 300, 365, 500, 730, 1000];

export type Logs = Item<"hlog">[];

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
  /** Scheduled days missed in a row before today. */
  misses: number;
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

export function streakOf(h: Item<"habit">, logs: Logs, now = today()): Streak {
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
  let misses = 0;
  let due = 0;
  let hit = 0;
  const reached: Streak["reached"] = [];
  for (let d = first; d <= now; d = addDays(d, 1)) {
    const scheduled = h.days.includes(weekday(d));
    if (done(d)) {
      count++;
      misses = 0;
      if (count > best) {
        best = count;
        if (MILESTONES.includes(count)) reached.push({ days: count, date: d });
      }
    } else if (scheduled && d !== now && ++misses >= MISSES_TO_BREAK) count = 0;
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
    misses,
    doneToday,
    dueToday,
    atRisk: count > 0 && !doneToday && dueToday && misses === MISSES_TO_BREAK - 1,
    rate: due ? hit / due : 0,
    reached,
    next: MILESTONES.find((m) => m > count),
  };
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
