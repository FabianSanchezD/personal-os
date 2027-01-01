import { tx } from "./i18n";
import type { Content, Item } from "./os";
import { hostOf } from "./wishes";

export const STAGES: { value: Content["stage"]; label: string }[] = [
  { value: "idea", label: tx("Idea") },
  { value: "script", label: tx("Guion") },
  { value: "post", label: tx("Publicación") },
];

/** Reads "My idea https://...": the link can be anywhere, the rest is the title. */
export function parseContent(text: string): { title: string; url?: string } {
  const url = /https?:\/\/\S+/i.exec(text)?.[0];
  const title = (url ? text.replace(url, " ") : text).replace(/\s+/g, " ").trim();
  return { title: title || (url ? hostOf(url) : ""), url };
}

const since = (c: Content) => c.moved ?? c.created ?? "";

/** Newest first: posts by the day they were published, and everything by when it entered the stage. */
export const inStage = (list: Item<"content">[], stage: Content["stage"]) =>
  list
    .filter((c) => c.stage === stage)
    .sort((a, b) => (stage === "post" ? (b.posted ?? "").localeCompare(a.posted ?? "") : 0) || since(b).localeCompare(since(a)));
