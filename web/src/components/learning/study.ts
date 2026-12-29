import { addDays, day, MONTHS, startOfWeek, ymd } from "@/lib/dates";
import type { Item } from "@/lib/os";

export type StudyLogs = Item<"slog">[];

/** Every logged day of the given learning items as [date, minutes]. */
function entries(logs: StudyLogs, ids: Set<string>) {
  return logs.flatMap((log) => {
    const [id, year] = log.id.split(":");
    if (!ids.has(id)) return [];
    return Object.entries(log).flatMap(([k, v]) => (k === "id" ? [] : [[`${year}-${k}`, v as unknown as number] as const]));
  });
}

export function minutesOn(logs: StudyLogs, id: string, date: string) {
  const log = logs.find((l) => l.id === `${id}:${date.slice(0, 4)}`);
  return (log as unknown as Record<string, number> | undefined)?.[date.slice(5)] ?? 0;
}

export function weekMinutes(logs: StudyLogs, ids: Set<string>, today: string) {
  const from = startOfWeek(today);
  const to = addDays(from, 6);
  return entries(logs, ids).reduce((s, [d, m]) => s + (d >= from && d <= to ? m : 0), 0);
}

/** The last six months, oldest first. */
export function monthlyMinutes(logs: StudyLogs, ids: Set<string>, today: string) {
  const all = entries(logs, ids);
  const now = day(today);
  return Array.from({ length: 6 }, (_, i) => {
    const first = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const prefix = ymd(first).slice(0, 7);
    return { label: MONTHS[first.getMonth()], minutes: all.reduce((s, [d, m]) => s + (d.startsWith(prefix) ? m : 0), 0) };
  });
}

export function duration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}
