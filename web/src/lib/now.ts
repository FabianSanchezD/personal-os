import { useSyncExternalStore } from "react";
import { today } from "./dates";

/** One shared clock, so views change by themselves at midnight. Ticks once a minute and only while visible. */
let now = Date.now();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  if (document.visibilityState !== "visible") return;
  now = Date.now();
  listeners.forEach((l) => l());
}

function sub(l: () => void) {
  if (!listeners.size) {
    now = Date.now();
    timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
  }
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (!listeners.size) {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    }
  };
}

/** Current time in ms, updated every minute. */
export const useNow = () => useSyncExternalStore(sub, () => now);
/** Current local day; only re-renders when it changes. */
export const useToday = () => useSyncExternalStore(sub, today);
