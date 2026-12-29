import type { ReactNode } from "react";
import { CheckIcon } from "@/components/icons";
import { Segmented } from "@/components/ui";
import { tx } from "@/lib/i18n";
import { colorVar, type Color } from "@/lib/os";
import { ACCENTS, PALETTES, type Palette } from "@/lib/palettes";
import { paletteAttr, setAccent, setPalette, setTheme, useAccent, useDark, usePalette, useTheme, type Theme } from "@/lib/theme";

const MODES: { value: Theme; label: string }[] = [
  { value: "system", label: tx("Sistema") },
  { value: "light", label: tx("Claro") },
  { value: "dark", label: tx("Oscuro") },
];

const COLOR_NAMES: Record<Color, string> = {
  indigo: tx("Índigo"),
  blue: tx("Azul"),
  teal: tx("Turquesa"),
  green: tx("Verde"),
  amber: tx("Ámbar"),
  orange: tx("Naranja"),
  red: tx("Rojo"),
  pink: tx("Fucsia"),
  purple: tx("Morado"),
};

/** Mode, color theme and accent of this device. */
export function Appearance() {
  const mode = useTheme();
  const palette = usePalette();
  const accent = useAccent();
  const dark = useDark();
  /** Gives an element the colors of a theme in the current mode, whatever the page has. */
  const look = (p: Palette) => ({ "data-theme": dark ? "dark" : "light", "data-palette": paletteAttr(p) });

  return (
    <div className="space-y-5">
      <Part title={tx("Modo")}>
        <div role="group" aria-label={tx("Modo")} className="max-w-xs pointer-coarse:[&_button]:min-h-11">
          <Segmented value={mode} options={MODES} onChange={setTheme} />
        </div>
      </Part>
      <Part title={tx("Tema de color")}>
        <div role="radiogroup" aria-label={tx("Tema de color")} className="grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4">
          {PALETTES.map(({ id, label }) => (
            <label key={id} className="group relative block cursor-pointer text-xs text-muted hover:text-fg has-checked:text-fg">
              <input type="radio" name="palette" value={id} checked={palette === id} onChange={() => setPalette(id)} className="peer sr-only" />
              <span className="block rounded-xl border border-line p-1 group-hover:border-line-strong peer-checked:border-accent peer-checked:ring-1 peer-checked:ring-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                <Preview {...look(id)} />
              </span>
              <span className="mt-1.5 block text-center">{label}</span>
            </label>
          ))}
        </div>
      </Part>
      <Part title={tx("Color de acento")}>
        <div role="radiogroup" aria-label={tx("Color de acento")} className="-ml-1 flex flex-wrap items-center gap-1">
          {ACCENTS.map((a) => (
            <label
              key={a}
              title={a === "theme" ? undefined : COLOR_NAMES[a]}
              className="relative flex h-9 min-w-9 cursor-pointer items-center justify-center gap-2 rounded-lg px-1 text-xs text-muted hover:bg-hover hover:text-fg has-checked:bg-active has-checked:text-fg has-focus-visible:outline-2 has-focus-visible:outline-accent pointer-coarse:h-11 pointer-coarse:min-w-11"
            >
              <input
                type="radio"
                name="accent"
                value={a}
                checked={accent === a}
                onChange={() => setAccent(a)}
                aria-label={a === "theme" ? undefined : COLOR_NAMES[a]}
                className="peer sr-only"
              />
              <span
                {...look(palette)}
                className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-transparent peer-checked:text-on-accent"
                style={a === "theme" ? undefined : { background: colorVar(a) }}
              >
                <CheckIcon size={12} />
              </span>
              {a === "theme" && <span className="pr-1.5">{tx("El del tema")}</span>}
            </label>
          ))}
        </div>
      </Part>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-xs text-muted">{title}</h3>
      {children}
    </div>
  );
}

/** A tiny page painted with the colors of a theme. */
function Preview(look: { "data-theme": string; "data-palette"?: string }) {
  return (
    <span {...look} aria-hidden className="flex h-16 gap-1.5 overflow-hidden rounded-lg border border-line bg-bg p-1.5">
      <span className="flex w-3 flex-col gap-1 pt-0.5">
        <span className="h-2 w-2 rounded-sm bg-logo" />
        <span className="h-1 w-3 rounded-full bg-line-strong" />
        <span className="h-1 w-3 rounded-full bg-line-strong" />
      </span>
      <span className="flex flex-1 flex-col gap-1.5 rounded-md border border-line bg-surface p-1.5">
        <span className="h-1.5 w-3/4 rounded-full bg-fg" />
        <span className="h-1 w-full rounded-full bg-muted" />
        <span className="mt-auto flex items-center gap-1">
          <span className="h-2 flex-1 rounded-full bg-surface-2" />
          <span className="h-2 w-4 rounded-full bg-accent" />
        </span>
      </span>
    </span>
  );
}
