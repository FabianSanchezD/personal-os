import { useMemo } from "react";
import { toast } from "@/components/Toast";
import { shortDate, WEEKDAYS_LONG, weekday } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { useNow, useToday } from "@/lib/now";
import type { Habit, Item } from "@/lib/os";
import { getItems, remove, useItems } from "@/lib/store";
import { MILESTONES, setValue, streakOf, type Logs, type Savers, type Streak } from "@/lib/streak";

/** Habits in use with their streak. */
export function useHabits(): { habit: Item<"habit">; streak: Streak }[] {
  const habits = useItems("habit");
  const logs = useItems("hlog");
  const savers = useItems("saver");
  const today = useToday();
  return useMemo(() => habits.filter((h) => !h.archived).map((habit) => ({ habit, streak: streakOf(habit, logs, savers, today) })), [habits, logs, savers, today]);
}

/** Every logged day of one habit, "YYYY-MM-DD" -> amount. */
export function valuesOf(logs: Logs, habitId: string) {
  const out = new Map<string, number>();
  for (const l of logs) {
    const [id, year] = l.id.split(":");
    if (id !== habitId) continue;
    for (const [k, v] of Object.entries(l)) if (k !== "id") out.set(`${year}-${k}`, v as number);
  }
  return out;
}

export const goalOf = (h: Habit) => h.target || 1;

/** Saves a day and announces a milestone when this change reaches it. */
export function logDay(h: Item<"habit">, date: string, value: number, now: string) {
  const before = streakOf(h, getItems("hlog"), getItems("saver"), now).count;
  setValue(h.id, date, value);
  const after = streakOf(h, getItems("hlog"), getItems("saver"), now).count;
  const hit = MILESTONES.filter((m) => m > before && m <= after).pop();
  if (hit) toast(tx("{0}: {1} días de racha", h.name, hit));
}

export function deleteHabit(id: string) {
  const undos = getItems("hlog")
    .filter((l) => l.id.startsWith(`${id}:`))
    .map((l) => remove("hlog", l.id));
  undos.push(remove("habit", id));
  toast(tx("Hábito borrado"), () => undos.forEach((u) => u()));
}

/** "Lunes 28 dic". */
export function longDate(date: string) {
  const name = WEEKDAYS_LONG[weekday(date)];
  return `${name[0].toUpperCase()}${name.slice(1)} ${shortDate(date)}`;
}

/** What a day looks like for one habit, in words. */
export function dayText(h: Habit, value: number, date: string, today: string, savers: Savers = []) {
  if (date > today) return tx("todavía no llega");
  if (goalOf(h) > 1 && value > 0 && !savers.some((x) => x.day === date)) return tx("{0} de {1} {2}", value, h.target, h.unit ?? "").trim();
  if (value >= goalOf(h)) return tx("hecho");
  if (!h.days.includes(weekday(date))) return tx("no tocaba");
  if (date >= h.created && savers.some((x) => x.day === date)) return tx("salvado");
  return date === today ? tx("pendiente") : tx("sin hacer");
}

/** From this hour a pending streak is shown as in danger; earlier in the day it would only be noise. */
const LATE = 18;
export const useLate = () => new Date(useNow()).getHours() >= LATE;
export const atStake = (count: number) => tx("Hoy, o se pierden {0} {1}", count, count === 1 ? tx("día") : tx("días"));
