import { addDays, day, weekday, ymd } from "./dates";
import type { Item, Task } from "./os";

export type Quick = Pick<Task, "title" | "due" | "time" | "priority" | "project" | "repeat">;

const WEEKDAY = "lunes|martes|miercoles|jueves|viernes|sabado|domingo";
const MONTH = "ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|mayo?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sept?(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?";
const MONTH_KEYS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const START = "(?<![\\w#/:.,-])";
const END = "(?![\\w/:%-]|[.,]\\d)";
const rx = (body: string) => new RegExp(START + body + END, "g");

const RULES = {
  priority: rx("p([1-4])"),
  time: rx("(a las? )?(\\d{1,2})(?::(\\d\\d))?(?: ?(am|pm|a\\. ?m\\.|p\\. ?m\\.)| de la (manana|tarde|noche))?"),
  weekdays: rx("(?:de lunes a viernes|entre semana)"),
  everyWeekday: rx(`(?:cada|todos los|los) (${WEEKDAY})s?`),
  every: rx("(?:cada (dia|semana|mes)|todos los (dias|meses)|todas las (semanas))"),
  relative: rx("(?<!\\b(?:de|la|las|esta|cada) )(?:para )?(hoy|pasado manana|manana)"),
  dayMonth: rx(`(?:para )?(?:el )?(\\d{1,2})(?: de | )(${MONTH})(?:(?: de | del | )(\\d{4}))?`),
  slashes: rx("(?:para )?(?:el )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d\\d))?"),
  weekday: rx(`(?<!\\b(?:del?|al?) )(?:para )?(?:el |este )?(?:proximo )?(${WEEKDAY})`),
  dayOnly: rx("(?:para )?el (?:dia )?(\\d{1,2})(?! de )"),
};

/** Lowercase without accents, same length as the original so positions match. */
const fold = (s: string) => s.replace(/[À-ÿ]/g, (c) => c.normalize("NFD")[0]).toLowerCase();
const pad = (n: number) => String(n).padStart(2, "0");

/** The date if it exists in the calendar (no 31 feb). */
function valid(y: number, m: number, d: number) {
  const s = ymd(new Date(y, m - 1, d));
  return s === `${y}-${pad(m)}-${pad(d)}` ? s : undefined;
}

/** Next time that day and month come, today included. */
function nextDate(today: string, d: number, m: number, year?: string) {
  if (year) return valid(Number(year.length === 2 ? `20${year}` : year), m, d);
  const y = day(today).getFullYear();
  for (let k = 0; k <= 8; k++) {
    const s = valid(y + k, m, d);
    if (s && s >= today) return s;
  }
}

/** Next month that has that day, today included. */
function nextDay(today: string, d: number) {
  const now = day(today);
  for (let k = 0; k < 3; k++) {
    const first = new Date(now.getFullYear(), now.getMonth() + k, 1);
    const s = valid(first.getFullYear(), first.getMonth() + 1, d);
    if (s && s >= today) return s;
  }
}

function clock(m: RegExpExecArray) {
  const [, at, hour, minutes, half, part] = m;
  if (!at && !minutes && !half && !part) return;
  let h = Number(hour);
  if (h > 23 || Number(minutes ?? 0) > 59) return;
  const pm = half?.startsWith("p") || part === "tarde" || part === "noche";
  if (half || part) {
    if ((half && !h) || (half && h > 12)) return;
    if (h < 12 && pm) h += 12;
    else if (h === 12 && (half?.startsWith("a") || part === "noche")) h = 0;
  } else if (at && hour.length === 1 && h >= 1 && h <= 6) h += 12; // "a las 5" is the afternoon; "05:00" and "a las 05" aren't
  return `${pad(h)}:${minutes ?? "00"}`;
}

/** Reads date, time, priority, #project and repetition from a line in Spanish and leaves the rest as the title. */
export function parseQuick(input: string, today: string, projects: Pick<Item<"project">, "id" | "name">[]): Quick {
  let text = input.normalize("NFC");
  let plain = fold(text);
  // Uses the first match `read` accepts and cuts it out.
  const take = <T,>(re: RegExp, read: (m: RegExpExecArray) => T | undefined): T | undefined => {
    for (const m of plain.matchAll(re)) {
      const value = read(m);
      if (value === undefined) continue;
      const cut = (s: string) => `${s.slice(0, m.index)}\n${s.slice(m.index + m[0].length)}`;
      text = cut(text);
      plain = cut(plain);
      return value;
    }
  };
  const next = (name: string, from: string) => addDays(from, (WEEKDAY.split("|").indexOf(name) - weekday(from) + 7) % 7);

  // Whole names first, longest first ("#casa nueva" before "#casa"); then an unambiguous beginning.
  const names = projects.map((p) => ({ id: p.id, name: fold(p.name.normalize("NFC")) })).sort((a, b) => b.name.length - a.name.length);
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let project: string | undefined;
  for (const p of names) {
    project ??= take(new RegExp(`(?<!\\S)#${escape(p.name).replace(/\s+/g, "[\\s_-]?")}(?![\\w-])`, "g"), () => p.id);
  }
  project ??= take(/(?<!\S)#([\w-]{2,})/g, (m) => {
    const hits = names.filter((p) => p.name.startsWith(m[1]));
    return hits.length === 1 ? hits[0].id : undefined;
  });

  const priority = take(RULES.priority, (m) => Number(m[1]) as Task["priority"]);
  const time = take(RULES.time, clock);

  let repeat: Task["repeat"];
  let due: string | undefined;
  if (take(RULES.weekdays, () => true)) {
    repeat = "weekdays";
    due = weekday(today) > 4 ? addDays(today, 7 - weekday(today)) : today;
  } else {
    due = take(RULES.everyWeekday, (m) => next(m[1], today));
    if (due) repeat = "weekly";
    else {
      const unit = take(RULES.every, (m) => m[1] ?? m[2] ?? m[3]);
      if (unit) repeat = unit.startsWith("d") ? "daily" : unit.startsWith("s") ? "weekly" : "monthly";
    }
  }

  due =
    take(RULES.relative, (m) => addDays(today, { hoy: 0, manana: 1 }[m[1]] ?? 2)) ??
    take(RULES.dayMonth, (m) => nextDate(today, Number(m[1]), MONTH_KEYS.indexOf(m[2].slice(0, 3)) + 1, m[3])) ??
    take(RULES.slashes, (m) => nextDate(today, Number(m[1]), Number(m[2]), m[3])) ??
    take(RULES.weekday, (m) => next(m[1], addDays(today, 1))) ??
    take(RULES.dayOnly, (m) => nextDay(today, Number(m[1]))) ??
    due;
  // A time or a repetition needs a day to start from.
  if (time || repeat) due ??= today;

  const title = text.replace(/\s+/g, " ").replace(/ ?([,;])(?: ?[,;])*/g, "$1").replace(/^[\s,;]+|[\s,;]+$/g, "");
  return { title, due, time, priority, project, repeat };
}
