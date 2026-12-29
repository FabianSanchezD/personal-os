import { addDays, day, today, weekday, ymd } from "./dates";
import type { Item, Task } from "./os";
import { patch, upsert } from "./store";

function nextDue(from: string, repeat: NonNullable<Task["repeat"]>) {
  if (repeat === "daily") return addDays(from, 1);
  if (repeat === "weekly") return addDays(from, 7);
  if (repeat === "weekdays") return addDays(from, weekday(from) >= 4 ? 7 - weekday(from) : 1);
  const d = day(from);
  const last = new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate();
  return ymd(new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), last)));
}

/** Completes a task, or reopens it. A repeating one moves to its next date after today instead. */
export function toggleTask(t: Item<"task">) {
  const now = today();
  if (t.done) {
    upsert("day", ymd(new Date(t.done)), { [`t:${t.id}` as const]: null });
    return patch("task", t.id, { done: null });
  }
  upsert("day", now, { [`t:${t.id}` as const]: 1 });
  if (!t.repeat) return patch("task", t.id, { done: new Date().toISOString() });
  let due = t.due ?? now;
  do due = nextDue(due, t.repeat);
  while (due <= now);
  patch("task", t.id, { due, steps: t.steps?.map((s) => ({ t: s.t })) });
}

/** Tasks completed on a day, counting repeating ones. */
export const tasksDone = (d: Item<"day"> | undefined) => (d ? Object.keys(d).filter((k) => k.startsWith("t:")).length : 0);

/** Urgent first, then by hour, then by hand order. */
export const byUrgency = (a: Item<"task">, b: Item<"task">) =>
  (a.due ?? "9").localeCompare(b.due ?? "9") ||
  (a.priority ?? 4) - (b.priority ?? 4) ||
  (a.time ?? "99").localeCompare(b.time ?? "99") ||
  a.order - b.order;
