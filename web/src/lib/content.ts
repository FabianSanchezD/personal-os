import { today } from "./dates";
import { tx } from "./i18n";
import type { Color, Content, Item } from "./os";
import { hostOf } from "./wishes";

export const STAGES: { value: Content["stage"]; label: string }[] = [
  { value: "idea", label: tx("Idea") },
  { value: "script", label: tx("Guion") },
  { value: "post", label: tx("Publicación") },
];

export type Platform = NonNullable<Content["platform"]>;
export const PLATFORMS: { value: Platform; label: string; color: Color; hosts: RegExp }[] = [
  { value: "instagram", label: "Instagram", color: "pink", hosts: /(^|\.)instagram\.com$/ },
  { value: "linkedin", label: "LinkedIn", color: "blue", hosts: /(^|\.)(linkedin\.com|lnkd\.in)$/ },
];

/** Its tag or, for a post without one, the site it was published on. */
export const platformOf = (c: Content) =>
  PLATFORMS.find((p) => (c.platform ? p.value === c.platform : c.stage === "post" && !!c.postUrl && p.hosts.test(hostOf(c.postUrl))));

/** Reads "My idea https://...": the link can be anywhere, the rest is the title. */
export function parseContent(text: string): { title: string; url?: string } {
  const url = /https?:\/\/\S+/i.exec(text)?.[0];
  const title = (url ? text.replace(url, " ") : text).replace(/\s+/g, " ").trim();
  return { title: title || (url ? hostOf(url) : ""), url };
}

/** When it entered its stage. */
const since = (c: Content) => c.moved ?? c.created ?? "";
/** Small first. Pieces nobody dragged count back from their time, so a new one goes above everything. */
const rank = (c: Content) => c.order ?? -(Date.parse(since(c)) || 0) / 1000;

/** Posts by the day they were published, newest first; ideas and scripts as they were dragged, and new ones on top. */
export const inStage = (list: Item<"content">[], stage: Content["stage"]) =>
  list
    .filter((c) => c.stage === stage)
    .sort((a, b) => (stage === "post" ? (b.posted ?? "").localeCompare(a.posted ?? "") || since(b).localeCompare(since(a)) : rank(a) - rank(b)));

/** The fields that change when a piece moves to another stage. Its place was of the old one. */
export const moved = (c: Content, stage: Content["stage"]) => ({
  stage,
  moved: new Date().toISOString(),
  order: undefined,
  ...(stage === "post" && !c.posted && { posted: today() }),
});

/** The new `order` of what has to change to put `id` at `index` of `rest`, the other pieces of the column. */
export function placeAt(rest: Item<"content">[], index: number, id: string): { id: string; order: number }[] {
  const prev = rest[index - 1] && rank(rest[index - 1]);
  const next = rest[index] && rank(rest[index]);
  const order = prev === undefined ? (next ?? -Date.now() / 1000) - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
  if (prev === undefined || next === undefined || (prev < order && order < next)) return [{ id, order }];
  // No room between them: number the column again. New pieces are negative, so they still go on top.
  const ids = rest.map((c) => c.id);
  ids.splice(index, 0, id);
  return ids.map((x, n) => ({ id: x, order: n + 1 }));
}
