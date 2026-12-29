import { addDays, day, inline, WEEKDAYS_LONG, weekday, ymd } from "./dates";
import { tx } from "./i18n";
import type { Repeat } from "./os";

export type Unit = "d" | "w" | "m" | "y";

/** Same day some months later, or the last one of a shorter month. */
export function addMonths(from: string, n: number) {
  const d = day(from);
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return ymd(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)));
}

/** "days:0,2" -> [0, 2]; null for the other kinds. */
export const daysOf = (r: Repeat | undefined) => (r?.startsWith("days:") ? r.slice(5).split(",").map(Number) : null);

/** Weekdays (0 = Monday) in their shortest form; undefined without any. */
export function onDays(days: number[]): Repeat | undefined {
  const list = [...new Set(days)].sort();
  return list.length ? (list.join() === "0,1,2,3,4" ? "weekdays" : list.length === 7 ? "daily" : `days:${list.join()}`) : undefined;
}

/** How many of which unit: "2w" -> [2, "w"]; null for weekdays. */
export function everyOf(r: Repeat): [number, Unit] | null {
  const plain = { daily: "1d", weekly: "1w", monthly: "1m", yearly: "1y" }[r as string] ?? r;
  const m = /^(\d+)([dwmy])$/.exec(plain);
  return m && [Number(m[1]), m[2] as Unit];
}
export const every = (n: number, unit: Unit): Repeat => (n > 1 ? `${n}${unit}` : ({ d: "daily", w: "weekly", m: "monthly", y: "yearly" } as const)[unit]);

/** The date after `from`. */
export function nextDue(from: string, r: Repeat): string {
  const step = everyOf(r);
  if (step) {
    const [n, unit] = step;
    return unit === "d" ? addDays(from, n) : unit === "w" ? addDays(from, 7 * n) : addMonths(from, unit === "m" ? n : 12 * n);
  }
  const days = daysOf(r) ?? [0, 1, 2, 3, 4];
  for (let k = 1; k < 7; k++) if (days.includes(weekday(addDays(from, k)))) return addDays(from, k);
  return addDays(from, 7);
}

export function repeatText(r: Repeat): string {
  if (r === "daily") return tx("Cada día");
  if (r === "weekdays") return tx("Entre semana");
  if (r === "weekly") return tx("Cada semana");
  if (r === "monthly") return tx("Cada mes");
  if (r === "yearly") return tx("Cada año");
  const days = daysOf(r);
  if (days) return tx("Cada {0}", days.map((d) => (days.length > 1 ? inline(WEEKDAYS_LONG[d]).slice(0, 3) : WEEKDAYS_LONG[d])).join(", "));
  const [n, unit] = everyOf(r) ?? [1, "d"];
  return tx("Cada {0} {1}", n, { d: tx("días"), w: tx("semanas"), m: tx("meses"), y: tx("años") }[unit]);
}
