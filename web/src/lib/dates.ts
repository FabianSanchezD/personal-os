import { lang, tx } from "./i18n";

/** Days are local "YYYY-MM-DD" strings everywhere; they sort and compare as text. */
const pad = (n: number) => String(n).padStart(2, "0");

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());

/** Local midnight of a day. */
export function day(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number) {
  const d = day(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** Whole days from a to b (negative when b is earlier). Rounds away daylight-saving hours. */
export const daysBetween = (a: string, b: string) => Math.round((+day(b) - +day(a)) / 86_400_000);

/** 0 = Monday ... 6 = Sunday. */
export const weekday = (s: string) => (day(s).getDay() + 6) % 7;
export const startOfWeek = (s: string) => addDays(s, -weekday(s));

const en = lang === "en";
export const WEEKDAYS = (en ? "M T W T F S S" : "L M X J V S D").split(" ");
export const WEEKDAYS_LONG = (en ? "Monday Tuesday Wednesday Thursday Friday Saturday Sunday" : "lunes martes miércoles jueves viernes sábado domingo").split(" ");
export const MONTHS_LONG = (
  en
    ? "January February March April May June July August September October November December"
    : "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre"
).split(" ");
export const MONTHS = MONTHS_LONG.map((m) => m.slice(0, 3));

/** A date for the middle of a sentence. English keeps the capitals of days and months. */
export const inline = (s: string) => (en ? s.replace(/^(Today|Tomorrow|Yesterday)$/, (w) => w.toLowerCase()) : s.toLowerCase());

/** "28 dic", with the year when it isn't the current one. */
export function shortDate(s: string) {
  const d = day(s);
  const year = d.getFullYear() === new Date().getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
}

/** "Hoy", "Mañana", "jueves" within a week, otherwise the short date. */
export function relDate(s: string) {
  const n = daysBetween(today(), s);
  if (n === 0) return tx("Hoy");
  if (n === 1) return tx("Mañana");
  if (n === -1) return tx("Ayer");
  return n > 1 && n < 7 ? WEEKDAYS_LONG[weekday(s)] : shortDate(s);
}

/** Share of the year gone, 0..1. */
export function yearProgress(d = new Date()) {
  const a = +new Date(d.getFullYear(), 0, 1);
  return (+d - a) / (+new Date(d.getFullYear() + 1, 0, 1) - a);
}
