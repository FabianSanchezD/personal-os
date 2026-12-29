import { CELL, CLOUD, FINE as F, FLAG, SKY, STAR, STILL, WATER, type Picture } from "@/lib/dots";
import { isDark } from "@/lib/theme";

/**
 * The picture of the banners: a lake at the hour it really is, with one plant per habit or with the stock exchange.
 * Everything is painted on a grid of cells (color, ink and movement per cell) that lib/dots.ts turns into dots,
 * so the same data always gives the same picture. The landscape is measured in units of 4 px, with F cells in each,
 * and the plants directly in cells.
 */
export interface Plant {
  id: string;
  /** Resolved CSS color of the habit. */
  color: string;
  streak: number;
  /** 1 droops, 2 dries. */
  misses: number;
}

export interface Tones {
  dark: boolean;
  fg: string;
  faint: string;
  accent: string;
  blue: string;
  green: string;
  amber: string;
  orange: string;
  pink: string;
}

const noise = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: string, b: string, pct: number) => `color-mix(in oklab, ${a} ${pct}%, ${b})`;

/** Stable number from an id. */
function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

const SPECIES = ["daisy", "tulip", "lupin", "bells", "allium"] as const;
export const speciesOf = (id: string) => SPECIES[hash(id) % SPECIES.length];

/** 0 sprout, 1 stem, 2 bud, 3 flower, 4 two flowers, 5 three flowers. */
export const stageOf = (streak: number) => (streak < 3 ? 0 : streak < 7 ? 1 : streak < 14 ? 2 : streak < 30 ? 3 : streak < 100 ? 4 : 5);

const HEIGHT = [0.12, 0.27, 0.39, 0.5, 0.56, 0.64];

/** Width of each plant's plot, in cells. A few plants gather in the middle instead of standing at the edges. */
export const plantSlot = (n: number, w: number) => Math.min(w * 0.94, n * 40 * F) / n;

/** Column of each plant's stem, in cells. */
export const plantX = (i: number, n: number, w: number) => {
  const slot = plantSlot(n, w);
  return Math.round((w - slot * n) / 2 + slot * (i + 0.5));
};

/** The colors of the current theme, for a canvas. */
export function readTones() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const tones: Tones = {
    dark: isDark(),
    fg: v("--fg"),
    faint: v("--faint"),
    accent: v("--scene"),
    blue: v("--c-blue"),
    green: v("--c-green"),
    amber: v("--c-amber"),
    orange: v("--c-orange"),
    pink: v("--c-pink"),
  };
  return { tones, v };
}

export function paint(width: number, height: number, hour: number, subject: Plant[] | "exchange", t: Tones): Picture {
  const exchange = subject === "exchange";
  const plants = exchange ? [] : subject;
  const w = Math.ceil(width / CELL);
  const h = Math.ceil(height / CELL);
  /** The size in units. */
  const W = w / F;
  const H = h / F;
  const ink = new Float32Array(w * h);
  const color: string[] = Array.from({ length: w * h }, () => t.accent);
  /** Cells drawn by plants use a bigger dot and no dithering, so they stand out from the landscape. */
  const solid = new Uint8Array(w * h);
  const motion = new Uint8Array(w * h);
  const lift = new Float32Array(w * h);
  /** Movement of the cells painted from here on. */
  let moving = STILL;

  const put = (x: number, y: number, c: string, v: number) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    ink[y * w + x] = v;
    color[y * w + x] = c;
    solid[y * w + x] = 0;
    motion[y * w + x] = moving;
    lift[y * w + x] = 0;
  };

  // ---- landscape, in units ----
  const night = hour < 6 || hour >= 20;
  const low = !night && (hour < 8 || hour >= 18);
  const warm = night || low;
  const horizon = H * 0.6;
  const p = night ? ((hour + 4) % 24) / 10 : (hour - 6) / 13.5;
  const slot = plants.length ? plantSlot(plants.length, w) : w;
  // The sun and the moon cross from left to right, stopping at the gaps between plants.
  const path = W * (0.12 + 0.76 * p);
  const gaps = plants.map((_, i) => (plantX(i, plants.length, w) + slot / 2) / F);
  const light = night ? (t.dark ? t.fg : t.accent) : low ? t.orange : t.amber;
  const land = mix(t.green, t.accent, 55);

  const far = (x: number) => horizon - 2.5 - 4 * Math.sin(x * 0.031 + 2) - 2.2 * Math.sin(x * 0.083) - 7 * Math.abs(x / W - 0.5) ** 1.5 * 2;
  // A jagged ridge behind the hills, with snow on its peaks.
  const zig = (x: number, every: number) => Math.abs((((x / every) % 1) + 1) % 1 - 0.5) * 2;
  const ridge = (x: number) => horizon - H * (0.08 + 0.13 * zig(x + 9, 47) + 0.07 * zig(x, 19) + 0.02 * zig(x, 5.3));
  const sr = H * (low ? 0.135 : night ? 0.115 : 0.09);
  const front = Math.round(Math.min(H * 1.7, W * 0.5));
  const left = Math.round(W - front - H * 0.3);
  // Next to the exchange the sky has one free spot, between the figures and the facade.
  const sx = exchange ? left - sr - 5 : clamp(gaps.reduce((a, b) => (Math.abs(b - path) < Math.abs(a - path) ? b : a), plants.length ? gaps[0] - slot / F : path), sr + 1, W - sr - 2);
  // A low sun sits half behind the hills.
  const sy = low ? far(sx) - 1.5 : H * (0.38 - 0.18 * Math.sin(Math.PI * p));
  const near = (x: number) => H * 0.77 + 1.8 * Math.sin(x * 0.035 + 0.6) + 0.9 * Math.sin(x * 0.11);

  for (let cx = 0; cx < w; cx++) {
    const x = cx / F;
    const [shore, hills, peaks] = [near(x), far(x), ridge(x)];
    for (let cy = 0; cy < h; cy++) {
      const y = cy / F;
      const up = y / horizon;
      const grain = (noise(cx, cy) - 0.5) * 0.12;
      const d = Math.hypot(x - sx, y - sy);
      moving = y >= shore ? STILL : y >= horizon ? WATER : y >= Math.min(hills, peaks) ? STILL : SKY;
      if (y >= shore) {
        const depth = (y - shore) / (H * 0.23);
        // Furrows follow the shape of the shore.
        const furrow = 0.1 * Math.sin((y - shore) * 2.6 + Math.sin(x * 0.12) * 1.5);
        put(cx, cy, land, y - shore < 0.6 ? 0.9 : 0.5 - depth * 0.2 + furrow + grain);
      } else if (y >= horizon) {
        // Water: short horizontal glints and the reflection of the hills, the sun or the moon.
        const row = Math.floor(cy / 1.5);
        const glint = noise(Math.floor(cx / (3 * F)) + (row % 2) * 0.5, row * 3) > 0.76 ? 0.5 : 0.16;
        const spread = sr * (0.5 + (y - horizon) * 0.12);
        const shine = Math.abs(x - sx + Math.sin(y * 2.1) * 1.5) < spread && Math.floor(y * 1.5) % 2 === 0;
        const shade = Math.max(0, 0.2 - (y - horizon) * 0.03);
        put(cx, cy, shine ? light : low ? mix(t.accent, t.pink, 65) : t.blue, shine ? 0.85 : glint + shade);
      } else if (y >= hills) {
        // Lit from above, with slopes that catch the light.
        const slope = 0.1 * Math.sin(x * 0.42 + y * 0.9) * Math.sin(x * 0.13);
        put(cx, cy, t.accent, y - hills < 0.6 ? 0.8 : 0.52 - (y - hills) * 0.022 + slope + grain);
      } else if (y >= peaks) {
        const snow = y - peaks < (horizon - H * 0.185 - peaks) * 0.9 + noise(cx, 31) * 1.2 - 0.6;
        // On paper the snow is the paper itself.
        const face = !snow && zig(x + 9, 47) > zig(x + 9.4, 47) ? 0.14 : 0;
        put(cx, cy, snow ? (night ? t.accent : t.fg) : low ? mix(t.accent, t.pink, 60) : mix(t.accent, t.blue, 45), (snow ? (t.dark ? 0.6 : 0.04) : 0.36) + face + grain);
      } else if (night) {
        // On paper the night is the ink, densest at the top; on black the light is, densest near the horizon.
        const star = noise(cx, cy) > (t.dark ? 0.996 - (1 - up) * 0.003 : 0.9955);
        if (star) moving = STAR;
        const band = Math.exp(-(((y - H * (0.22 + 0.07 * Math.sin(x * 0.03 + 1))) / (H * 0.09)) ** 2));
        if (t.dark) put(cx, cy, star ? t.fg : t.accent, star ? 1 : 0.05 + up ** 3 * 0.28 + band * 0.18 + grain);
        else put(cx, cy, star ? t.amber : t.accent, star ? 1 : 0.6 - up * 0.42 + grain);
      } else if (low) {
        const v = 0.05 + up ** 2 * 0.42 + Math.max(0, 1 - d / (H * 0.55)) * 0.3;
        put(cx, cy, up > 0.78 - noise(cx, cy) * 0.12 ? t.orange : up > 0.45 - noise(cy, cx) * 0.12 ? t.pink : t.accent, v + 0.03 + grain);
      } else put(cx, cy, t.blue, 0.28 - up * 0.2 + grain);
      if (y < hills && y < horizon) {
        if (d < sr + 1.6) moving = STILL;
        if (d < sr) {
          const bite = night && t.dark && Math.hypot(x - sx - sr * 0.5, y - sy + sr * 0.35) < sr * 0.82;
          if (!bite) put(cx, cy, light, night && !t.dark ? 0 : 1);
        } else if (d < sr + 1.6) put(cx, cy, light, night && !t.dark ? 1 : 0);
        // Short rays around the midday sun.
        else if (!warm && d < sr + 5 && d > sr + 2.4 && Math.abs(((Math.atan2(y - sy, x - sx) / Math.PI) * 6 + 12) % 1 - 0.5) < 0.12) put(cx, cy, light, 0.8);
      }
    }
  }

  // Clouds by day, drawn as flat-bottomed puffs with a darker belly.
  moving = CLOUD;
  if (!night) {
    const n = Math.max(2, Math.round(W / 60));
    for (let k = 0; k < n; k++) {
      const cx = ((k + 0.3 + noise(k, 5) * 0.5) * W) / n;
      const cy = H * (0.13 + 0.17 * noise(k, 9));
      const size = 5 + noise(k, 2) * 4;
      if (Math.abs(cx - sx) < size * 2 + sr + 3) continue;
      for (let y = -size; y <= 0; y += 1 / F) {
        for (let x = -size * 2; x <= size * 2; x += 1 / F) {
          const inside = Math.hypot(x, y * 1.1) < size * 0.72 || Math.hypot(x - size * 0.9, y) < size * 0.45 || Math.hypot(x + size, y) < size * 0.38;
          if (inside) put((cx + x) * F, (cy + y) * F, low ? t.pink : mix(t.fg, t.blue, t.dark ? 60 : 25), 0.42 + (-y / size) * 0.5 + 0.08 * Math.sin(x * 1.3));
        }
      }
    }
    // A few birds.
    for (let k = 0; k < 5; k++) {
      const bx = W * (exchange ? 0.36 : 0.3) + k * 5 + noise(k, 41) * 5;
      const by = H * 0.3 + noise(k, 43) * H * 0.12;
      for (let q = -1.8; q <= 1.8; q += 0.5 / F) put((bx + q) * F, (by - Math.abs(Math.sin(q * 1.7)) * 0.9) * F, t.accent, 1);
    }
  }
  moving = STILL;

  /** Paints the cells of a box, given in units, with a clear edge around them. */
  const shape = (x0: number, x1: number, y0: number, y1: number, at: (x: number, y: number) => [string, number] | null) => {
    const e = 1 / F;
    for (let cy = Math.floor((y0 - 1) * F); cy <= y1 * F; cy++) {
      for (let cx = Math.floor((x0 - 1) * F); cx <= (x1 + 1) * F; cx++) {
        const [x, y] = [cx / F, cy / F];
        const v = at(x, y);
        if (v) put(cx, cy, ...v);
        else if (at(x - e, y) || at(x + e, y) || at(x, y + e)) put(cx, cy, t.accent, 0);
      }
    }
  };
  // Pines and a cabin on the far shore.
  const pine = (x: number, tall: number) => {
    const base = far(x) + 2;
    shape(x - 5, x + 5, base - tall, base, (px, py) => {
      const y = py - base + tall;
      if (y < 0 || y > tall) return null;
      const dx = px - x;
      if (y > tall - 1) return Math.abs(dx) < 0.5 ? [t.accent, 1] : null;
      // Three tiers of branches, darker on the side away from the light.
      return Math.abs(dx) <= (y % 3) * 0.75 + y * 0.28 ? [t.accent, dx * (sx - x) > 0 || y % 3 < 1 ? 1 : 0.72] : null;
    });
  };
  for (let k = 0; k < W / 6; k++) {
    const x = k * 6 + noise(k, 1) * 5;
    if (Math.abs(x / W - 0.5) > 0.25 && noise(k, 3) > 0.35) pine(x, 5.5 + noise(k, 7) * 5.5);
  }
  if (exchange) facade();
  else cabin();

  function cabin() {
    const hx = W * 0.72;
    const hy = far(hx) + 3;
    shape(hx - 7, hx + 7, hy - 10, hy, (x, y) => {
      const dx = Math.abs(x - hx);
      const dy = y - hy;
      if (dy > 0) return null;
      if (dy < -4) {
        if (Math.abs(x - hx - 3) < 0.7 && dy > -11) return [t.accent, 1];
        // Rows of shingles.
        return dx <= dy + 11 ? [t.accent, (dy + 11) % 1.5 < 0.5 && dx < dy + 10 ? 0.55 : 1] : null;
      }
      if (dx > 5) return null;
      if (dx < 0.9 && dy > -3) return [t.accent, 0.95];
      const pane = dy >= -3.2 && dy <= -1.4 && dx > 1.9 && dx < 3.7;
      if (pane) return Math.abs(dx - 2.8) < 0.2 ? [t.accent, 0.9] : [t.amber, warm ? 1 : 0.15];
      // Logs.
      return [t.accent, (dy + 4) % 1 < 0.5 ? 0.6 : 0.25];
    });
    if (!warm) return;
    // Smoke from the chimney while the lights are on.
    moving = CLOUD;
    for (let k = 0; k < 9; k += 0.5 / F) {
      const wide = 0.4 + k * 0.16;
      for (let q = -wide; q <= wide; q += 1 / F) put((hx + 3 + Math.sin(k * 0.8) * (0.5 + k * 0.12) + q) * F, (hy - 11.5 - k) * F, mix(t.fg, t.accent, 45), 0.62 - k * 0.055);
    }
    moving = STILL;
  }

  /** The stock exchange: a pediment on eight columns, with the lights on when it gets dark and a flag on top. */
  function facade() {
    const top = H * 0.26;
    const eaves = H * 0.42;
    const capital = eaves + 4;
    const floor = H * 0.8;
    const base = H * 0.94;
    const mid = left + front / 2;
    const bay = front / 8;
    const block = (cx: number, cy: number, c: string, v: number) => {
      put(cx, cy, c, v);
      if (cx >= 0 && cy >= 0 && cx < w && cy < h) solid[cy * w + cx] = v > 0 ? 1 : 0;
    };
    for (let cy = Math.floor((top - 1) * F); cy <= base * F; cy++) {
      for (let cx = Math.floor((left - 6) * F); cx <= (left + front + 6) * F; cx++) {
        const [x, y] = [cx / F, cy / F];
        const odd = (cx + cy) % 2 !== 0;
        const out = Math.abs(x - mid) - front / 2;
        if (y < eaves) {
          const slope = out + front / 2 - ((y - top) / (eaves - top)) * (front / 2 + 1);
          // A round relief in the middle of the pediment.
          const ring = Math.hypot(x - mid, (y - eaves + (eaves - top) * 0.36) * 1.1);
          if (slope < 0) block(cx, cy, t.accent, slope > -2.4 || (ring < 2.2 && ring > 1.2) ? 1 : slope > -3.4 ? 0 : odd ? 0.45 : 0);
          else if (slope < 2.5) block(cx, cy, t.accent, 0);
        } else if (y < capital) {
          // Two bands with a row of dentils between them.
          const band = y - eaves;
          if (out < 1) block(cx, cy, t.accent, band < 1 || band > 2.6 ? 1 : band > 1.4 && x % 1.5 < 0.8 ? 0.75 : 0);
          else if (out < 2) block(cx, cy, t.accent, 0);
        } else if (y < floor) {
          if (out >= 0) {
            if (out < 1) block(cx, cy, t.accent, 0);
            continue;
          }
          const c = ((x - left) / bay) % 1;
          const wide = y < capital + 1 || y >= floor - 1 ? 0.38 : 0.27;
          const side = Math.abs(c - 0.5);
          if (side < wide) {
            // Fluted shafts, in shadow on one side.
            const flute = wide < 0.3 && Math.floor((c - 0.5 + wide) * bay * F) % 3 === 2;
            block(cx, cy, t.accent, flute ? 0.45 : c > 0.6 ? 0.7 : 1);
          } else {
            // Between the columns, the light of the hall: brighter near the floor.
            const glow = warm && y > capital + 2 && odd;
            block(cx, cy, t.amber, glow ? ((y - capital) / (floor - capital) > 0.45 ? 0.8 : 0.4) : 0);
          }
        } else {
          const step = Math.floor((y - floor) / 1.5);
          if (out < 1 + step * 1.2) block(cx, cy, t.accent, (y - floor) % 1.5 < 0.9 ? 0.7 : 0);
        }
      }
    }
    const pole = Math.round(mid * F);
    const tip = Math.max(1, Math.round((top - 9) * F));
    for (let cy = tip; cy < top * F; cy++) block(pole, cy, t.accent, 1);
    moving = FLAG;
    const length = 9 * F;
    for (let cy = tip; cy < tip + 5 * F; cy++) {
      for (let k = 1; k <= length; k++) {
        block(pole + k, cy, t.orange, 1);
        if (cy >= 0 && cy < h && pole + k < w) lift[cy * w + pole + k] = k / length;
      }
    }
    moving = STILL;
  }

  // Grass blades, with a few seed heads and wild flowers.
  for (let cx = 1; cx < w; cx++) {
    if (noise(cx, 77) < 0.55) continue;
    const y0 = near(cx / F) + 1 + noise(cx, 13) * H * 0.2;
    const tall = Math.round((1.6 + noise(cx, 21) * 2.6) * F);
    const flower = noise(cx, 57) > 0.93 ? [t.pink, t.amber, t.fg][Math.floor(noise(cx, 58) * 3)] : null;
    for (let k = 0; k < tall; k++) {
      const gx = cx + (k > tall * 0.6 && noise(cx, 4) > 0.5 ? 1 : 0);
      const gy = Math.round(y0 * F - k);
      if (gx >= w || gy >= h || gy < 0) continue;
      // Not inside the exchange or over its steps.
      if (exchange && gx > (left - 6) * F && gx < (left + front + 6) * F && gy < H * 0.95 * F) continue;
      const head = flower && k >= tall - 2;
      for (const x of head ? [gx - 1, gx, gx + 1] : [gx]) {
        if (x >= w) continue;
        put(x, gy, head ? flower : land, 1);
        lift[gy * w + x] = (k / F) * 0.14;
      }
    }
  }

  // ---- plants ----
  const scale = clamp(slot / F / 17, 0.5, 1) * (H < 50 ? 0.88 : 1) * F;
  const heads = plants.map((plant, i) => ({ plant, x: plantX(i, plants.length, w), back: i % 2 === 1 }));
  // The ones behind first.
  heads.sort((a, b) => Number(b.back) - Number(a.back));
  for (const { plant, x, back } of heads) grow(plant, x, Math.round((near(x / F) + (back ? 2 : H * 0.13)) * F));
  if (!plants.length && !exchange) {
    const x = Math.round(w / 2);
    grow({ id: "a", color: t.green, streak: 1, misses: 0 }, x, Math.round((near(x / F) + 4) * F));
  }

  function grow(plant: Plant, x0: number, y0: number) {
    const seed = hash(plant.id);
    const kind = speciesOf(plant.id);
    const stage = stageOf(plant.streak);
    const dry = plant.misses >= 2;
    const limp = plant.misses === 1;
    const petal = dry ? mix(plant.color, t.faint, 40) : plant.color;
    const heart = dry ? t.faint : plant.color === t.amber ? t.orange : t.amber;
    const green = dry ? mix(t.amber, t.faint, 45) : limp ? mix(t.green, t.amber, 65) : t.green;
    const lean = seed & 1 ? 1 : -1;
    const cells = new Map<number, [string, number]>();
    const dot = (x: number, y: number, c: string, v = 1) => {
      x = Math.round(x);
      y = Math.round(y);
      if (x >= 0 && y >= 0 && x < w && y < h) cells.set(y * w + x, [c, v]);
    };

    const leaf = (x: number, y: number, dir: number, len: number, rise: number) => {
      for (let k = 1; k <= len; k++) {
        const f = k / len;
        const cy = y - rise * Math.sin(f * 1.9) * len;
        const fat = Math.sin(f * Math.PI) * len * 0.24;
        for (let q = -fat; q <= fat; q += 0.5) dot(x + dir * k, cy + q, green, Math.abs(q) < 0.5 && fat > 1.5 ? 0.45 : q > 0 ? 0.7 : 1);
      }
    };

    const stem = (dx: number, tall: number, size: number, main: boolean) => {
      const bent = limp || dry;
      const fall = main ? lean : -lean;
      const ex = bent ? dx + fall * tall * 0.42 : dx;
      const ey = bent ? -tall * (dry ? 0.52 : 0.64) : -tall;
      const cx = bent ? dx * 0.4 - fall * tall * 0.06 : dx * 0.2 - lean * 1.5 * F;
      const cy = bent ? -tall * 1.22 : -tall * 0.6;
      const at = (f: number) => [x0 + 2 * f * (1 - f) * cx + f * f * ex, y0 + 2 * f * (1 - f) * cy + f * f * ey];
      for (let f = 0; f <= 1; f += 0.5 / tall) {
        const [x, y] = at(f);
        for (let q = 0; q < F; q += 1.2) dot(x + q, y, green, q ? 0.7 : 1);
      }
      if (main) {
        const pairs = stage < 1 ? 0 : stage < 3 ? 1 : 2;
        for (let k = 0; k < pairs; k++) {
          const [lx, ly] = at(0.24 + k * 0.23);
          const len = Math.max(3 * F, (6.5 - k * 1.5) * scale * (stage < 2 ? 0.75 : 1));
          const rise = dry ? -0.75 : limp ? -0.25 : 0.55;
          leaf(lx, ly, lean, len, rise);
          leaf(lx, ly + 2 * F, -lean, len, rise);
        }
      }
      const [tx, ty] = at(1);
      bloom(tx, ty, size, bent, tall);
    };

    const bloom = (x: number, y: number, r: number, hang: boolean, tall: number) => {
      const down = hang ? -1 : 1;
      if (stage < 2) return;
      if (stage === 2) {
        // Closed bud: a drop of color held by green.
        for (let k = 0; k < r * 1.1; k++) {
          const half = k > r * 0.75 ? 0 : k < 1 ? 0.6 : r * 0.38;
          for (let q = -half; q <= half; q += 0.5) dot(x + q, y - down * k, k < r * 0.4 ? green : petal, 1);
        }
        return;
      }
      if (kind === "daisy") {
        const petals = 7;
        const R = r * 1.25;
        for (let dy = -R; dy <= R; dy++) {
          for (let dx = -R; dx <= R; dx++) {
            const d = Math.hypot(dx, dy);
            const a = Math.atan2(dy, dx);
            if (d < r * 0.36) dot(x + dx, y + dy, heart);
            else if (d < r * 0.5) continue;
            // Each petal is an ellipse pointing outwards, so the gaps between them stay open.
            else {
              const step = (Math.PI * 2) / petals;
              const off = a + Math.PI / 2 - Math.round((a + Math.PI / 2) / step) * step;
              const along = (d * Math.cos(off) - R * 0.7) / (R * 0.36);
              const across = (d * Math.sin(off)) / (R * 0.235);
              if (along * along + across * across <= 1) dot(x + dx, y + dy, petal);
            }
          }
        }
      } else if (kind === "tulip") {
        const H = r * 1.9;
        for (let k = 0; k <= H; k++) {
          const f = k / H;
          const half = r * 0.78 * Math.min(1, Math.sqrt(f * 3.2)) * (f > 0.7 ? 1.04 : 1);
          for (let q = -Math.round(half); q <= Math.round(half); q++) {
            const u = q / (half || 1);
            // Three points at the rim, and a seam that separates the front petal.
            if (f > 0.66 && Math.abs(((u * 1.5 + 1.5) % 1) - 0.5) * 2 < (f - 0.66) * 2.6 - 0.1) continue;
            const seam = Math.abs(Math.abs(u) - (0.62 - f * 0.25)) < 0.13 && f > 0.2;
            dot(x + q, y - down * k, petal, seam ? 0.7 : 1);
          }
        }
      } else if (kind === "lupin") {
        const H = Math.min(r * 3.1, tall * 0.55);
        for (let k = 0; k <= H; k++) {
          const f = k / H;
          // Round florets in whorls, narrow at both ends of the spike.
          const half = Math.round(r * 0.56 * Math.min(1, 0.55 + f * 2.5) * Math.sqrt(1 - f * 0.93));
          const yy = Math.round(hang ? y + k : y + H * 0.45 - k);
          for (let q = -half; q <= half; q++) {
            if (k % 3 === 2 ? q === 0 : (k % 6 < 3 ? Math.abs(q) : Math.abs(q) + 1) % 3 !== 1 || half < 2) dot(x + q, yy, k % 3 === 2 ? green : petal);
          }
        }
      } else if (kind === "bells") {
        // An arched tip with bells hanging from it.
        const arm = r * 2.7;
        for (let k = 0; k <= arm; k += 0.5) dot(x + lean * k, y - Math.sin((k / arm) * 2.4) * r * 0.65, green);
        for (let n = 0; n < 3; n++) {
          const k = arm * (0.2 + n * 0.4);
          const bx = x + lean * k;
          const by = y - Math.sin((k / arm) * 2.4) * r * 0.65 + 1;
          const L = Math.max(3 * F, Math.round(r * (0.85 - n * 0.12)));
          for (let j = 0; j < L; j++) {
            const half = j === 0 ? 0 : j === L - 1 ? Math.round(L * 0.5) : Math.round(L * 0.34);
            for (let q = -half; q <= half; q++) if (j < L - 1 || (q + half) % 2 === 0) dot(bx + q, by + j, petal);
          }
          dot(bx, by + L, heart);
        }
      } else {
        // Allium: a ball of small stars around a hollow center.
        const R = r * 1.08;
        const cy = y - down * R * 0.6;
        for (let dy = -Math.ceil(R); dy <= R; dy++) {
          for (let dx = -Math.ceil(R); dx <= R; dx++) {
            const d = Math.hypot(dx, dy);
            if (d > R + 0.2) continue;
            const checker = (Math.round(x + dx) + Math.round(cy + dy)) % 2 === 0;
            if (d > R - 1 ? checker : checker || d < R * 0.45) dot(x + dx, cy + dy, d < R * 0.3 ? heart : petal);
          }
        }
      }
    };

    if (stage === 0) {
      // Sprout: two leaves on a short stem; without a streak they are still small.
      const tall = (plant.streak ? 4 + plant.streak : 3) * F;
      for (let k = 0; k <= tall; k++) for (let q = 0; q < F; q += 1.2) dot(x0 + q, y0 - k, green, q ? 0.7 : 1);
      const len = (plant.streak ? 4 + plant.streak * 0.5 : 3) * F;
      leaf(x0, y0 - tall, lean, len, dry || limp ? -0.4 : 0.6);
      leaf(x0, y0 - tall + F, -lean, len * 0.8, dry || limp ? -0.4 : 0.5);
    } else {
      const wobble = 0.93 + ((seed >>> 5) % 15) / 100;
      const r = (stage >= 5 ? 6.8 : stage === 4 ? 6.2 : 5.4) * scale;
      // Room for the flower above the stem.
      const top = r * (kind === "tulip" || kind === "allium" || kind === "lupin" ? 2 : 1.3);
      const tall = Math.min(h * HEIGHT[stage] * wobble, y0 - top - 2);
      const side = Math.min(slot * 0.26, 8 * F);
      if (stage >= 5) stem(-lean * side * 0.9, tall * 0.44, r * 0.6, false);
      if (stage >= 4) stem(lean * side, tall * 0.6, r * 0.7, false);
      stem(lean * -0.8 * F, tall, r, true);
    }

    // Clear a margin so the plant doesn't melt into the hills behind it.
    const edge = Math.ceil(F * 0.75);
    for (const key of cells.keys()) {
      const x = key % w;
      const y = (key - x) / w;
      for (let dy = -edge; dy <= edge; dy++) for (let dx = -edge; dx <= edge; dx++) if (y + dy < y0) put(x + dx, y + dy, t.accent, 0);
    }
    for (const [key, [c, v]] of cells) {
      ink[key] = v;
      color[key] = c;
      solid[key] = 1;
      lift[key] = Math.max(0, y0 - (key - (key % w)) / w) / h;
    }
  }

  // The figures of the portfolio sit on the left of the exchange, so the picture fades out there.
  if (exchange) {
    for (let i = 0; i < ink.length; i++) if (!solid[i]) ink[i] *= clamp(((i % w) / w - 0.2) / 0.3);
  }
  return { w, h, ink, color, solid, motion, lift };
}
