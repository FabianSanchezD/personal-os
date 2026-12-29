import { useSyncExternalStore } from "react";

/** Whether this device keeps the desktop sidebar as a rail of icons. Read before the first render, so it never flashes wide. */
const KEY = "os:sidebar";
const listeners = new Set<() => void>();
/** The sidebar only exists from this width up; the phone has its tabs. */
export const wide = matchMedia("(min-width: 48rem)");

let rail = false;
try {
  rail = localStorage.getItem(KEY) === "rail";
} catch {}

export function toggleSidebar() {
  rail = !rail;
  try {
    if (rail) localStorage.setItem(KEY, "rail");
    else localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}

const sub = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useRail = () => useSyncExternalStore(sub, () => rail);
