import { useEffect } from "react";
import { api } from "./api";
import { hhmm, isOn, useEvents, type CalEvent } from "./calendar";
import { addDays, day, shortDate, today, weekday } from "./dates";
import { locale, tx } from "./i18n";
import { native } from "./native";
import { useToday } from "./now";
import type { Item, Prefs } from "./os";
import { subsHidden } from "./privacy";
import { session } from "./session";
import { useItem, useItems } from "./store";
import { rescueOf, streakOf, type Logs, type Savers } from "./streak";
import { chargeFrom, inTrial } from "./subs";

/**
 * The only place that decides what to notify. It lists every reminder for the next two weeks; the Mac app
 * schedules the list natively and the server pushes it to the phone (see AGENTS.md).
 */
const DAYS = 14;

export interface Reminder {
  at: number;
  tag: string;
  title: string;
  body: string;
  url: string;
}

export const NOTIFY_DEFAULTS: Required<NonNullable<Prefs["notify"]>> = {
  events: 10,
  tasks: true,
  habits: true,
  subs: 3,
  streakAt: "20:30",
  morning: "08:00",
};

/** Hour of the subscription notices. */
const SUBS_AT = "09:00";
/** Hour of the offer to save a streak lost the day before. */
const SAVER_AT = "10:00";

const at = (date: string, time: string) => {
  const [h, m] = time.split(":").map(Number);
  const d = day(date);
  d.setHours(h, m);
  return +d;
};
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const names = (l: { name: string }[]) => new Intl.ListFormat(locale).format(l.map((x) => x.name));

export function listReminders(
  prefs: Prefs | undefined,
  tasks: Item<"task">[],
  habits: Item<"habit">[],
  logs: Logs,
  savers: Savers,
  events: CalEvent[],
  subs: Item<"sub">[],
  now = Date.now(),
): Reminder[] {
  const on = { ...NOTIFY_DEFAULTS, ...prefs?.notify };
  const out: Reminder[] = [];
  const first = today();
  const open = tasks.filter((t) => !t.done);
  const active = habits.filter((h) => !h.archived).map((h) => ({ ...h, streak: streakOf(h, logs, savers) }));

  if (on.events) {
    for (const e of events) {
      if (e.allDay) continue;
      out.push({ at: +e.start - on.events * 60_000, tag: `e:${e.id}`, title: e.title, body: `${hhmm(e.start)}${e.location ? ` · ${e.location}` : ""}`, url: "/planner" });
    }
  }
  if (on.tasks) {
    for (const t of open) {
      if (t.due && t.time) out.push({ at: at(t.due, t.time), tag: `t:${t.id}`, title: t.title, body: tx("Tarea para ahora"), url: "/tareas" });
    }
  }

  for (let n = 0; n < DAYS; n++) {
    const date = addDays(first, n);
    const due = active.filter((h) => h.days.includes(weekday(date)) && !(n === 0 && h.streak.doneToday));

    if (on.subs) {
      const charge = addDays(date, on.subs);
      for (const s of subs) {
        if (s.canceled || chargeFrom(s, charge) !== charge) continue;
        const when = on.subs === 1 ? tx("mañana") : tx("el {0}", shortDate(charge));
        const text = inTrial(s, date) ? tx("La prueba gratis termina {0}", when) : tx("Se cobra {0}", when);
        out.push({ at: at(date, SUBS_AT), tag: `c:${s.id}:${charge}`, title: s.name, body: subsHidden() ? text : `${text} · $${s.amount.toFixed(2)}`, url: "/suscripciones" });
      }
    }

    if (on.habits) {
      const byHour = Map.groupBy(due.filter((h) => h.remind), (h) => h.remind!);
      for (const [time, list] of byHour) {
        const tiny = list.length === 1 && list[0].tiny;
        out.push({ at: at(date, time), tag: `h:${date}:${time}`, title: names(list), body: tiny ? tx("Empieza por: {0}", tiny) : tx("Es la hora"), url: "/habitos" });
      }
    }

    if (on.streakAt) {
      // Nothing done from now on: each streak is at stake on its first pending day and lost on the next.
      const pending = (h: (typeof active)[number], k: number) => h.days.includes(weekday(addDays(first, k))) && !(k === 0 && h.streak.doneToday);
      const falls = active.filter((h) => h.streak.count > 0).map((h) => ({ ...h, on: Array.from({ length: DAYS }, (_, k) => k).find((k) => pending(h, k)) }));
      const last = falls.filter((h) => h.on === n);
      if (last.length) {
        const body = last.length === 1 ? tx("{0}: {1} en juego", last[0].name, count(last[0].streak.count, tx("día"), tx("días"))) : names(last);
        out.push({ at: at(date, on.streakAt), tag: `s:${date}`, title: tx("Hoy, o se rompe la racha"), body, url: "/habitos" });
      }
      const yesterday = addDays(date, -1);
      const lost = n === 0 ? (rescueOf(habits, logs, savers)?.habits ?? []) : savers.some((x) => x.id === yesterday.slice(0, 7)) ? [] : falls.filter((h) => h.on === n - 1);
      if (lost.length) out.push({ at: at(date, SAVER_AT), tag: `r:${date}`, title: tx("Perdiste una racha"), body: tx("Usa tu salvador del mes: {0}", names(lost)), url: "/habitos" });
    }

    if (on.morning) {
      const parts = [
        [events.filter((e) => isOn(e, date)).length, tx("evento"), tx("eventos")],
        [open.filter((t) => t.due && (n === 0 ? t.due <= date : t.due === date)).length, tx("tarea"), tx("tareas")],
        [due.length, tx("hábito"), tx("hábitos")],
      ] as const;
      const body = parts.filter(([k]) => k).map(([k, one, many]) => count(k, one, many));
      if (body.length) {
        out.push({ at: at(date, on.morning), tag: `m:${date}`, title: prefs?.name ? tx("Buenos días, {0}", prefs.name) : tx("Buenos días"), body: body.join(" · "), url: "/" });
      }
    }
  }
  return out.filter((r) => r.at > now).sort((a, b) => a.at - b.at).slice(0, 400);
}

let sent = "";

/** Keeps the Mac app and the server up to date. Mount once. */
export function useReminders() {
  const from = useToday();
  const tasks = useItems("task");
  const habits = useItems("habit");
  const logs = useItems("hlog");
  const savers = useItems("saver");
  const subs = useItems("sub");
  const prefs = useItem("prefs", "prefs");
  const events = useEvents(from, addDays(from, DAYS));

  useEffect(() => {
    native({ type: "badge", count: tasks.filter((t) => !t.done && t.due && t.due <= from).length });
    const t = setTimeout(async () => {
      const items = listReminders(prefs, tasks, habits, logs, savers, events, subs);
      const key = JSON.stringify(items);
      if (key === sent) return;
      native({ type: "reminders", items });
      try {
        if ((await session).cloud) await api("/api/reminders", { items });
        sent = key;
      } catch {} // retried with the next change
    }, 2500);
    return () => clearTimeout(t);
  }, [from, tasks, habits, logs, savers, prefs, events, subs]);
}
