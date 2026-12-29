import { addDays, day, weekday, ymd } from "./dates";
import type { Item, Task } from "./os";
import { addMonths, every, onDays, type Unit } from "./repeat";

export type Quick = Pick<Task, "title" | "due" | "time" | "priority" | "project" | "repeat">;

// Spanish and English both work, whatever the language of the app.
const DAYS = [
  "lunes|monday",
  "martes|tuesday|teusday",
  "miercoles|wednesday|wensday|wednsday|wendsday",
  "jueves|thursday|tursday|thrusday|thurday|thursay",
  "viernes|friday",
  "sabado|saturday|saterday",
  "domingo|sunday",
];
// Only read after "on", "next", "every"...: alone, "sun" or "wed" are words.
const SHORT = ["lun|mon", "tues|tue", "mie|wed", "jue|thurs|thur|thu", "vie|fri", "sab|sat", "dom|sun"];
const WEEKDAY = DAYS.join("|");
const ANY_DAY = `(?:${WEEKDAY}|${SHORT.join("|")})s?`;
const dayOf = (name: string): number => {
  const i = DAYS.findIndex((names, n) => `${names}|${SHORT[n]}`.split("|").includes(name));
  return i < 0 && name.endsWith("s") ? dayOf(name.slice(0, -1)) : i;
};
const NUMBERS: Record<string, number> = { other: 2, two: 2, dos: 2, three: 3, tres: 3, four: 4, cuatro: 4 };
const amount = (s: string) => NUMBERS[s] ?? Number(s);
const PERIOD = "(dias?|days?|semanas?|weeks?|mes(?:es)?|months?|anos?|years?)";
const unitOf = (s: string) => ({ d: "d", s: "w", w: "w", m: "m", a: "y", y: "y" })[s[0]] as Unit;
const MONTH = "ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|mayo?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sept?(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?";
const MONTH_EN = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const MONTH_KEYS = "ene feb mar abr may jun jul ago sep oct nov dic jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const monthOf = (name: string) => (MONTH_KEYS.indexOf(name.slice(0, 3)) % 12) + 1;
const NTH = "(?:st|nd|rd|th)";
const START = "(?<![\\w#/:.,-])";
const END = "(?![\\w/:%-]|[.,]\\d|['’]\\w)";
const rx = (body: string) => new RegExp(START + body + END, "g");

const RULES = {
  priority: rx("p([1-4])"),
  time: rx("(a las? |at )?(\\d{1,2})(?::(\\d\\d))?(?: ?(am|pm|a\\. ?m\\.|p\\. ?m\\.)| (?:de la|in the|at) (manana|tarde|noche|morning|afternoon|evening|night))?"),
  weekdays: rx("(?:de lunes a viernes|entre semana|every weekday|monday to friday)"),
  everyWeekday: rx(`(?:cada|todos los|los|every) (${ANY_DAY}(?:(?:, ?(?:y |and )?| y | and | & )${ANY_DAY})*)`),
  everyFew: rx(`(?:cada|every) (\\d{1,2}|${Object.keys(NUMBERS).join("|")}) ${PERIOD}`),
  every: rx("(?:cada|every|todos los|todas las) (dias?|days?|semanas?|weeks?|mes(?:es)?|months?|anos?|years?)"),
  everyDate: rx(`(?:cada|every)(?: dia)? (\\d{1,2})(?:${NTH}|(?! [a-z]))`),
  // At the end only: "weekly report" is a title.
  adverb: /(?<![\w#/:.,-])(daily|weekly|monthly|yearly)(?=\s*(?:\n|$))/g,
  after: rx(`(?:in|en|dentro de) (\\d{1,2}|${Object.keys(NUMBERS).slice(1).join("|")}) ${PERIOD}`),
  coming: rx("(?:la |el )?(?:next (week|month)|proxim[ao] (semana|mes)|(?:this |este )(weekend|fin de semana))"),
  relative: rx("(?<!\\b(?:de|la|las|esta|cada) )(?:para |for |by )?(hoy|pasado manana|manana|today|(?:the )?day after tomorrow|tomorrow|tomorow|tommorow|tommorrow|tmrw)"),
  dayMonth: rx(`(?:para )?(?:el )?(\\d{1,2})${NTH}?(?: de | of | )(${MONTH}|${MONTH_EN})(?:(?: de | del | )(\\d{4}))?`),
  monthDay: rx(`(?:for |by |on )?(${MONTH_EN}) (\\d{1,2})${NTH}?(?:,? (\\d{4}))?`),
  slashes: rx("(?:para )?(?:el )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d\\d))?"),
  weekday: rx(`(?<!\\b(?:del?|al?) )(?:(?:para |for |by )?(?:el |este |on |this |next )?(?:proximo )?(${WEEKDAY})|(?:el |este |on |by |this |next )(?:proximo )?(${SHORT.join("|")}))`),
  dayOnly: rx(`(?:para )?el (?:dia )?(\\d{1,2})(?! de )|(?:for |by |on )?the (\\d{1,2})${NTH}`),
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
  const pm = half?.startsWith("p") || /tarde|noche|afternoon|evening|night/.test(part ?? "");
  if (half || part) {
    if ((half && !h) || (half && h > 12)) return;
    if (h < 12 && pm) h += 12;
    else if (h === 12 && (half?.startsWith("a") || part === "noche" || part === "night")) h = 0;
  } else if (at && hour.length === 1 && h >= 1 && h <= 6) h += 12; // "a las 5" is the afternoon; "05:00" and "a las 05" aren't
  return `${pad(h)}:${minutes ?? "00"}`;
}

/** Reads date, time, priority, #project and repetition from a line in Spanish or English and leaves the rest as the title. */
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
  const next = (name: string, from: string) => addDays(from, (dayOf(name) - weekday(from) + 7) % 7);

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
    const days = take(RULES.everyWeekday, (m) => m[1].split(/, ?(?:y |and )?| y | and | & /));
    if (days) {
      repeat = days.length > 1 ? onDays(days.map(dayOf)) : "weekly";
      due = days.map((d) => next(d, today)).sort()[0];
    } else {
      repeat =
        take(RULES.everyFew, (m) => (amount(m[1]) ? every(amount(m[1]), unitOf(m[2])) : undefined)) ??
        take(RULES.every, (m) => every(1, unitOf(m[1]))) ??
        take(RULES.adverb, (m) => m[1] as Task["repeat"]);
      if (!repeat) {
        due = take(RULES.everyDate, (m) => nextDay(today, Number(m[1])));
        if (due) repeat = "monthly";
      }
    }
  }

  due =
    take(RULES.relative, (m) => addDays(today, /^(hoy|today)$/.test(m[1]) ? 0 : /after|pasado/.test(m[1]) ? 2 : 1)) ??
    take(RULES.after, (m) => {
      const n = amount(m[1]);
      const unit = unitOf(m[2]);
      return unit === "d" || unit === "w" ? addDays(today, unit === "d" ? n : 7 * n) : addMonths(today, unit === "m" ? n : 12 * n);
    }) ??
    take(RULES.coming, (m) => {
      if (m[3]) return next("sabado", today);
      return /week|semana/.test(m[1] ?? m[2]) ? next("lunes", addDays(today, 1)) : `${addMonths(today, 1).slice(0, 7)}-01`;
    }) ??
    take(RULES.dayMonth, (m) => nextDate(today, Number(m[1]), monthOf(m[2]), m[3])) ??
    take(RULES.monthDay, (m) => nextDate(today, Number(m[2]), monthOf(m[1]), m[3])) ??
    take(RULES.slashes, (m) => nextDate(today, Number(m[1]), Number(m[2]), m[3])) ??
    take(RULES.weekday, (m) => next(m[1] ?? m[2], addDays(today, 1))) ??
    take(RULES.dayOnly, (m) => nextDay(today, Number(m[1] ?? m[2]))) ??
    due;
  // A time or a repetition needs a day to start from.
  if (time || repeat) due ??= today;

  const title = text.replace(/\s+/g, " ").replace(/ ?([,;])(?: ?[,;])*/g, "$1").replace(/^[\s,;]+|[\s,;]+$/g, "");
  return { title, due, time, priority, project, repeat };
}
