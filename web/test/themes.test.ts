import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACCENTS, PALETTES } from "../src/lib/palettes";

/** Reads app.css like the browser would: enough of it to know the colors of a theme. */
const css = readFileSync("web/src/app.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
type Vars = Record<string, string>;
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(([, selector, body]) => ({
    selector: selector.trim(),
    vars: Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]])),
  }))
  .filter((r) => /^(:root|\[data-)/.test(r.selector));

function matches(selector: string, attrs: Vars): boolean {
  if (selector.includes(":is(")) {
    const [, before, inside] = selector.match(/^(.*):is\((.*)\)$/s)!;
    return matches(before, attrs) && matches(inside, attrs);
  }
  return selector.split(",").some((one) => {
    const parts = [...one.matchAll(/\[data-(\w+)(?:="([^"]+)")?\]/g)];
    return parts.every(([, name, value]) => attrs[name] !== undefined && (!value || attrs[name] === value));
  });
}
const weight = (selector: string) => (selector.split(",")[0].match(/\[|:root/g) ?? []).length;

function varsOf(theme: string, palette: string, accent: string) {
  const attrs: Vars = { theme };
  if (palette !== "original") attrs.palette = palette;
  if (accent !== "theme") attrs.accent = accent;
  const vars: Vars = {};
  for (const r of rules.filter((r) => matches(r.selector, attrs)).toSorted((a, b) => weight(a.selector) - weight(b.selector))) Object.assign(vars, r.vars);
  return vars;
}

type Rgb = [number, number, number];
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toLab = ([r, g, b]: Rgb): Rgb => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const fromLab = ([L, a, b]: Rgb): Rgb => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((c) =>
    Math.min(1, Math.max(0, c)),
  ) as Rgb;
};

/** Linear RGB of an opaque color. */
function color(value: string, vars: Vars): Rgb {
  const name = value.match(/^var\(--([\w-]+)\)$/)?.[1];
  if (name) return color(vars[name], vars);
  const mix = value.match(/^color-mix\(in oklab, (.+) (\d+)%, (.+)\)$/);
  if (mix) {
    const [a, b] = [toLab(color(mix[1], vars)), toLab(color(mix[3], vars))];
    return fromLab(a.map((c, i) => (c * +mix[2] + b[i] * (100 - +mix[2])) / 100) as Rgb);
  }
  if (value === "black") return [0, 0, 0];
  assert.match(value, /^#[0-9a-f]{6}$/);
  return [1, 3, 5].map((i) => toLinear(parseInt(value.slice(i, i + 2), 16) / 255)) as Rgb;
}
const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const SURFACES = ["bg", "surface", "surface-2"];
const MODES = ["light", "dark"];

test("theme.js knows the same themes and accents, and app.css has them all", () => {
  const list = (name: string) => JSON.parse(readFileSync("web/static/theme.js", "utf8").match(new RegExp(`${name} = (\\[.*\\]);`))![1]);
  const palettes = PALETTES.map((p) => p.id).slice(1);
  assert.deepEqual(list("palettes"), palettes);
  assert.deepEqual(list("accents"), ACCENTS.slice(1));
  const inCss = (re: RegExp) => new Set([...css.matchAll(re)].map((m) => m[1]));
  for (const mode of MODES) assert.deepEqual([...inCss(new RegExp(`\\[data-theme="${mode}"\\]\\[data-palette="(\\w+)"\\]`, "g"))], palettes);
  assert.deepEqual([...inCss(/\[data-accent="(\w+)"\]/g)], ACCENTS.slice(1));
});

test("every theme is readable in both modes and with every accent", (t) => {
  const failed: string[] = [];
  for (const mode of MODES) {
    const base = varsOf(mode, "original", "theme");
    for (const { id } of PALETTES) {
      const lowest: Record<string, number> = {};
      for (const accent of ACCENTS) {
        const vars = varsOf(mode, id, accent);
        const ratio = (a: string, b: string, v = vars) => {
          const [hi, lo] = [luminance(color(`var(--${a})`, v)), luminance(color(`var(--${b})`, v))].toSorted((x, y) => y - x);
          return (hi + 0.05) / (lo + 0.05);
        };
        const need = (a: string, b: string, min: number) => {
          const r = ratio(a, b);
          lowest[a] = Math.min(lowest[a] ?? 99, r);
          if (r < min - 1e-9) failed.push(`${mode} ${id}, accent ${accent}: ${a} on ${b} is ${r.toFixed(2)}, needs ${min.toFixed(2)}`);
        };
        for (const s of SURFACES) {
          need("accent-ink", s, 4.5);
          need("accent", s, 3);
          // The accent doesn't change the rest.
          if (accent !== "theme") continue;
          for (const text of ["fg", "muted"]) need(text, s, 4.5);
          for (const text of ["faint", "up", "down"]) need(text, s, Math.min(4.5, ratio(text, s, base)));
        }
        need("on-accent", "accent", 4.5);
        need("on-logo", "logo", 4.5);
      }
      t.diagnostic(`${mode} ${id}: ${Object.entries(lowest).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ")}`);
    }
  }
  assert.deepEqual(failed, []);
});
