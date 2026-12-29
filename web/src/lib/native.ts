/** Bridge to the Mac app (desktop/main.swift). Does nothing in a browser. */
type Message =
  | { type: "theme"; dark: boolean; background?: string }
  | { type: "lang"; lang: "en" | "es" }
  | { type: "badge"; count: number }
  | { type: "reminders"; items: { at: number; tag: string; title: string; body: string; url: string }[] }
  | { type: "notifyPermission" };

const handler = (window as { webkit?: { messageHandlers?: { os?: { postMessage(m: Message): Promise<unknown> } } } }).webkit
  ?.messageHandlers?.os;

export const inMacApp = !!handler;
export const native = (m: Message) => handler?.postMessage(m).catch(() => undefined);
