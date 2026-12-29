import { toast } from "@/components/Toast";
import { addDays, day, daysBetween, inline, MONTHS, relDate, ymd } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import type { Countdown, Item } from "@/lib/os";
import { parseQuick } from "@/lib/quickadd";
import { create, getItems, nextOrder } from "@/lib/store";
import type { Snapshot, StateResponse } from "@/lib/types";

/** Creates a task from a typed line ("pagar la luz mañana 10am #casa"). */
export function addTask(text: string, today: string) {
  const projects = getItems("project").filter((p) => !p.archived);
  const { title, ...rest } = parseQuick(text, today, projects);
  if (!title) return;
  const project = projects.find((p) => p.id === rest.project);
  create("task", { title, ...rest, column: project?.columns[0]?.id, order: nextOrder(getItems("task")), created: new Date().toISOString() });
  toast(rest.due ? tx("Tarea agregada: {0}", inline(relDate(rest.due))) : tx("Tarea agregada a {0}", project?.name ?? tx("la bandeja")));
}

/** Next day a countdown falls on, or undefined when it has passed. */
export function nextOf(c: Countdown, today: string) {
  if (c.date >= today) return c.date;
  if (!c.yearly) return undefined;
  const at = (year: number) => ymd(new Date(year, Number(c.date.slice(5, 7)) - 1, Number(c.date.slice(8))));
  const year = Number(today.slice(0, 4));
  return at(year) >= today ? at(year) : at(year + 1);
}

export function upcoming(list: Item<"countdown">[], today: string) {
  return list
    .flatMap((c) => {
      const date = nextOf(c, today);
      return date ? [{ ...c, date, left: daysBetween(today, date) }] : [];
    })
    .sort((a, b) => a.left - b.left);
}

export const inDays = (n: number) => (n === 0 ? tx("hoy") : n === 1 ? tx("mañana") : tx("en {0} días", n));

/** The last six months as "YYYY-MM", oldest first. */
export function lastMonths(today: string) {
  const d = day(today);
  return Array.from({ length: 6 }, (_, i) => ymd(new Date(d.getFullYear(), d.getMonth() - 5 + i, 1)).slice(0, 7));
}
export const monthName = (m: string) => MONTHS[Number(m.slice(5)) - 1];

/** Total PnL now, since local midnight (null without an earlier reading) and over the last 30 days. */
export function pnlSummary(d: StateResponse, today: string) {
  const total = d.positions.reduce((s, p) => s + (p.status === "open" ? p.pnl_usd : 0), 0) + d.events.reduce((s, e) => s + e.pnl_usd - e.fees_usd, 0);
  const time = (s: Snapshot) => Date.parse(`${s.bucket}:00:00Z`);
  const midnight = +day(today);
  const from = +day(addDays(today, -30));
  const last = new Map<string, number>();
  const sum = () => [...last.values()].reduce((a, b) => a + b, 0);
  let before: number | null = null;
  const points: number[] = [];
  let bucket = "";
  for (const s of d.snapshots.toSorted((a, b) => a.bucket.localeCompare(b.bucket))) {
    // Each portfolio keeps its last reading, so a missing hour doesn't look like a drop.
    last.set(s.portfolio_id, s.unrealized_usd + s.realized_usd);
    if (time(s) < midnight) before = sum();
    if (time(s) < from) continue;
    if (s.bucket === bucket) points[points.length - 1] = sum();
    else points.push(sum());
    bucket = s.bucket;
  }
  points.push(total);
  return { total, today: before === null ? null : total - before, points };
}
