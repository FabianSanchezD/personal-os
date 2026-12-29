import { useSyncExternalStore } from "react";
import { native } from "./native";

export type Theme = "system" | "light" | "dark";
const KEY = "os:theme";
const media = matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

let choice: Theme = "system";
try {
  const t = localStorage.getItem(KEY);
  if (t === "light" || t === "dark") choice = t;
} catch {}

export const isDark = () => choice === "dark" || (choice === "system" && media.matches);

function paint() {
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = dark ? "#0b0b0c" : "#f5f5f4";
  native({ type: "theme", dark });
  listeners.forEach((l) => l());
}
media.addEventListener("change", paint);
paint();

export function setTheme(t: Theme) {
  choice = t;
  try {
    if (t === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {}
  paint();
}

const sub = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useTheme = () => useSyncExternalStore(sub, () => choice);
/** Re-renders on theme changes; canvases need it to redraw. */
export const useDark = () => useSyncExternalStore(sub, isDark);
