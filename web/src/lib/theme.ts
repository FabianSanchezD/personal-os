import { useSyncExternalStore } from "react";
import { native } from "./native";
import { ACCENTS, PALETTES, type Accent, type Palette } from "./palettes";

export type Theme = "system" | "light" | "dark";
const media = matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

/** A choice saved on this device. The first value is the default, which isn't stored. */
function saved<T extends string>(key: string, values: readonly T[]) {
  let value = values[0];
  try {
    value = values.find((v) => v === localStorage.getItem(key)) ?? value;
  } catch {}
  return {
    get: () => value,
    set(next: T) {
      value = next;
      try {
        if (next === values[0]) localStorage.removeItem(key);
        else localStorage.setItem(key, next);
      } catch {}
      paint();
    },
  };
}
const mode = saved<Theme>("os:theme", ["system", "light", "dark"]);
const palette = saved<Palette>("os:palette", PALETTES.map((p) => p.id));
const accent = saved<Accent>("os:accent", ACCENTS);

export const isDark = () => mode.get() === "dark" || (mode.get() === "system" && media.matches);
/** Value of data-palette; the original theme goes without it. */
export const paletteAttr = (p: Palette) => (p === "original" ? undefined : p);

/** web/static/theme.js does the same before the first paint. */
function paint() {
  const root = document.documentElement;
  const dark = isDark();
  root.dataset.theme = dark ? "dark" : "light";
  if (palette.get() === "original") delete root.dataset.palette;
  else root.dataset.palette = palette.get();
  if (accent.get() === "theme") delete root.dataset.accent;
  else root.dataset.accent = accent.get();
  const background = getComputedStyle(root).getPropertyValue("--bg").trim();
  if (background) document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = background;
  native({ type: "theme", dark, background });
  listeners.forEach((l) => l());
}
media.addEventListener("change", paint);
paint();

export const setTheme = mode.set;
export const setPalette = palette.set;
export const setAccent = accent.set;

const sub = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useTheme = () => useSyncExternalStore(sub, mode.get);
export const usePalette = () => useSyncExternalStore(sub, palette.get);
export const useAccent = () => useSyncExternalStore(sub, accent.get);
export const useDark = () => useSyncExternalStore(sub, isDark);
/** Changes with anything that changes the colors; canvases need it to redraw. */
export const useLook = () => useSyncExternalStore(sub, () => `${isDark()} ${palette.get()} ${accent.get()}`);
