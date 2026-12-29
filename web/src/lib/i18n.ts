import { EN, EN_DATA } from "./en";
import { native } from "./native";

/** The code is written in Spanish and lib/en.ts has the English. English unless the device chose Spanish. */
export type Lang = "en" | "es";
const KEY = "os:lang";

let saved: string | null = null;
try {
  saved = localStorage.getItem(KEY);
} catch {}
export const lang: Lang = saved === "es" ? "es" : "en";
/** For dates and lists. British English keeps the day first and the 24-hour clock, like the rest of the app. */
export const locale = lang === "es" ? "es" : "en-GB";

if (typeof document !== "undefined") document.documentElement.lang = lang;
native({ type: "lang", lang });

/** Texts are also read once when modules load, so changing the language starts the page again. */
export function setLang(l: Lang) {
  if (l === lang) return;
  try {
    localStorage.setItem(KEY, l);
  } catch {}
  location.reload();
}

/** The text in the chosen language, with {0}, {1}... replaced by the values. */
export function tx(es: keyof typeof EN, ...values: unknown[]): string {
  const text: string = lang === "es" ? es : EN[es];
  return values.length ? text.replace(/\{(\d)\}/g, (_, i) => String(values[i] ?? "")) : text;
}

/** For text that comes from data or from the server; without a translation it stays as it is. */
export function tr(es: string): string {
  if (lang === "es") return es;
  const n = es.match(/\d+/)?.[0];
  return EN_DATA[es] ?? (n && EN_DATA[es.replace(n, "{0}")]?.replace("{0}", n)) ?? es;
}
