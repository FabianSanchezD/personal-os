/**
 * The picture behind the garden: a lake at the hour it really is, with one plant per habit.
 * Everything is painted on a grid of cells first (color and ink per cell) and then dithered into dots,
 * so the same data always gives the same picture.
 */
export const CELL = 4;
const BAYER = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

export interface Plant {
  id: string;
  /** Resolved CSS color of the habit. */
  color: string;
  streak: number;
  /** Days missed in a row: 1 droops, 2 dries. */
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

/** Column of each plant's stem, in cells. */
export const plantX = (i: number, n: number, w: number) => {
  // A few plants gather in the middle instead of standing at the edges.
  const span = Math.min(w * 0.94, n * 40);
  return Math.round((w - span) / 2 + (span / n) * (i + 0.5));
};

export function paint(ctx: CanvasRenderingContext2D, width: number, height: number, hour: number, plants: Plant[], t: Tones) {
  const w = Math.ceil(width / CELL);
  const h = Math.ceil(height / CELL);
  const ink = new Float32Array(w * h);
  const color: string[] = Array.from({ length: w * h }, () => t.accent);
  /** Cells drawn by plants use a bigger dot and no dithering, so they stand out from the landscape. */
  const solid = new Uint8Array(w * h);

  const put = (x: number, y: number, c: string, v: number) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    ink[y * w + x] = v;
    color[y * w + x] = c;
    solid[y * w + x] = 0;
  };

  // ---- landscape ----
  const night = hour < 6 || hour >= 20;
  const low = !night && (hour < 8 || hour >= 18);
  const horizon = Math.round(h * 0.6);
  const p = night ? ((hour + 4) % 24) / 10 : (hour - 6) / 13.5;
  const slot = plants.length ? Math.min(w * 0.94, plants.length * 40) / plants.length : w;
  // The sun and the moon cross from left to right, stopping at the gaps between plants.
  const path = w * (0.12 + 0.76 * p);
  const gaps = plants.map((_, i) => plantX(i, plants.length, w) + slot / 2);
  const light = night ? (t.dark ? t.fg : t.accent) : low ? t.orange : t.amber;
  const land = mix(t.green, t.accent, 55);

  const far = (x: number) => horizon - 2.5 - 4 * Math.sin(x * 0.031 + 2) - 2.2 * Math.sin(x * 0.083) - 7 * Math.abs(x / w - 0.5) ** 1.5 * 2;
  const sr = h * (low ? 0.135 : night ? 0.115 : 0.09);
  const sx = Math.round(clamp(gaps.reduce((a, b) => (Math.abs(b - path) < Math.abs(a - path) ? b : a), plants.length ? gaps[0] - slot : path), sr + 1, w - sr - 2));
  // A low sun sits half behind the hills.
  const sy = low ? far(sx) - 1.5 : h * (0.38 - 0.18 * Math.sin(Math.PI * p));
  const near = (x: number) => h * 0.77 + 1.8 * Math.sin(x * 0.035 + 0.6) + 0.9 * Math.sin(x * 0.11);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const up = y / horizon;
      const grain = (noise(x, y) - 0.5) * 0.08;
      const d = Math.hypot(x - sx, y - sy);
      if (y >= near(x)) {
        const depth = (y - near(x)) / (h * 0.23);
        put(x, y, land, y - near(x) < 1 ? 0.8 : 0.42 - depth * 0.22 + grain);
      } else if (y >= horizon) {
        // Water: short horizontal glints and the reflection of the sun or the moon.
        const glint = noise(x >> 2, y * 3) > 0.8 ? 0.4 : 0.1;
        const spread = sr * (0.5 + (y - horizon) * 0.12);
        const shine = Math.abs(x - sx + Math.sin(y * 2.1) * 1.5) < spread && y % 2 === 0;
        put(x, y, shine ? light : low ? mix(t.accent, t.pink, 65) : t.blue, shine ? 0.85 : glint);
      } else if (y >= far(x)) put(x, y, t.accent, 0.5 - (y - far(x)) * 0.025 + grain);
      else if (night) {
        // On paper the night is the ink, densest at the top; on black the light is, densest near the horizon.
        if (t.dark) {
          const star = noise(x, y) > 0.99 - (1 - up) * 0.006;
          const band = Math.exp(-(((y - h * (0.22 + 0.07 * Math.sin(x * 0.03 + 1))) / (h * 0.09)) ** 2));
          put(x, y, star ? t.fg : t.accent, star ? 1 : 0.02 + up ** 3 * 0.26 + band * 0.13 + grain);
        } else {
          const star = noise(x, y) > 0.988;
          put(x, y, star ? t.amber : t.accent, star ? 1 : 0.6 - up * 0.42 + grain);
        }
      } else if (low) {
        const v = up ** 2 * 0.42 + Math.max(0, 1 - d / (h * 0.55)) * 0.3;
        put(x, y, up > 0.78 - noise(x, y) * 0.12 ? t.orange : up > 0.45 - noise(y, x) * 0.12 ? t.pink : t.accent, v + 0.03 + grain);
      } else put(x, y, t.blue, 0.2 - up * 0.17 + grain);
      if (y < far(x) && y < horizon) {
        if (d < sr) {
          const bite = night && t.dark && Math.hypot(x - sx - sr * 0.5, y - sy + sr * 0.35) < sr * 0.82;
          if (!bite) put(x, y, light, night && !t.dark ? 0 : 1);
        } else if (d < sr + 1.6) put(x, y, light, night && !t.dark ? 1 : 0);
      }
    }
  }

  // Clouds by day, drawn as flat-bottomed puffs.
  if (!night) {
    for (let k = 0; k < Math.max(2, Math.round(w / 60)); k++) {
      const cx = ((k + 0.3 + noise(k, 5) * 0.5) * w) / Math.max(2, Math.round(w / 60));
      const cy = h * (0.13 + 0.17 * noise(k, 9));
      const size = 5 + noise(k, 2) * 4;
      if (Math.abs(cx - sx) < size + sr + 3) continue;
      for (let y = -size; y <= 0; y++) {
        for (let x = -size * 2; x <= size * 2; x++) {
          const inside = Math.hypot(x, y * 1.1) < size * 0.72 || Math.hypot(x - size * 0.9, y) < size * 0.45 || Math.hypot(x + size, y) < size * 0.38;
          if (inside) put(cx + x, cy + y, low ? t.pink : mix(t.fg, t.blue, t.dark ? 60 : 25), 0.5 + (-y / size) * 0.5);
        }
      }
    }
  }

  // Pines and a cabin on the far shore, with a clear edge around them.
  const shape = (x0: number, x1: number, y0: number, y1: number, at: (x: number, y: number) => [string, number] | null) => {
    for (let y = y0 - 1; y <= y1; y++) {
      for (let x = x0 - 1; x <= x1 + 1; x++) {
        const v = at(x, y);
        if (v) put(x, y, ...v);
        else if (at(x - 1, y) || at(x + 1, y) || at(x, y + 1)) put(x, y, t.accent, 0);
      }
    }
  };
  const pine = (x: number, tall: number) => {
    const base = Math.round(far(x)) + 2;
    const half = (y: number) => (y < 0 || y >= tall ? -1 : y === tall - 1 ? 0 : Math.floor((y % 3) * 0.7 + y * 0.28));
    shape(x - 5, x + 5, base - tall, base, (px, py) => (Math.abs(px - x) <= half(py - base + tall) ? [t.accent, 1] : null));
  };
  for (let k = 0; k < w / 9; k++) {
    const x = Math.round(k * 9 + noise(k, 1) * 5);
    if (Math.abs(x / w - 0.5) > 0.27 && noise(k, 3) > 0.4) pine(x, 7 + Math.round(noise(k, 7) * 4));
  }
  const hx = Math.round(w * 0.72);
  const hy = Math.round(far(hx)) + 3;
  const warm = night || low;
  shape(hx - 7, hx + 7, hy - 10, hy, (x, y) => {
    const dx = Math.abs(x - hx);
    if (y - hy > 0) return null;
    if (y - hy < -4) return dx <= y - hy + 11 || (x === hx + 3 && y - hy > -11) ? [t.accent, 1] : null;
    if (dx > 5) return null;
    const lit = y - hy >= -3 && y - hy <= -2 && (dx === 2 || dx === 3);
    return lit ? [t.amber, warm ? 1 : 0] : [t.accent, 0.3];
  });

  // Grass blades, with a few seed heads.
  for (let x = 1; x < w; x++) {
    if (noise(x, 77) < 0.72) continue;
    const y0 = near(x) + 1 + noise(x, 13) * h * 0.18;
    const tall = 2 + Math.floor(noise(x, 21) * 2.6);
    for (let k = 0; k < tall; k++) put(x + (k === tall - 1 && noise(x, 4) > 0.5 ? 1 : 0), y0 - k, land, 1);
  }

  // ---- plants ----
  const scale = clamp(slot / 17, 0.5, 1) * (h < 50 ? 0.88 : 1);
  const heads = plants.map((plant, i) => ({ plant, x: plantX(i, plants.length, w), back: i % 2 === 1 }));
  // The ones behind first.
  heads.sort((a, b) => Number(b.back) - Number(a.back));
  for (const { plant, x, back } of heads) grow(plant, x, Math.round(near(x) + (back ? 2 : h * 0.13)));
  if (!plants.length) {
    const x = Math.round(w / 2);
    grow({ id: "a", color: t.green, streak: 1, misses: 0 }, x, Math.round(near(x) + 4));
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
        for (let q = -fat; q <= fat; q += 0.5) dot(x + dir * k, cy + q, green, q > 0 ? 0.6 : 1);
      }
    };

    const stem = (dx: number, tall: number, size: number, main: boolean) => {
      const bent = limp || dry;
      const fall = main ? lean : -lean;
      const ex = bent ? dx + fall * tall * 0.42 : dx;
      const ey = bent ? -tall * (dry ? 0.52 : 0.64) : -tall;
      const cx = bent ? dx * 0.4 - fall * tall * 0.06 : dx * 0.2 - lean * 1.5;
      const cy = bent ? -tall * 1.22 : -tall * 0.6;
      const at = (f: number) => [x0 + 2 * f * (1 - f) * cx + f * f * ex, y0 + 2 * f * (1 - f) * cy + f * f * ey];
      for (let f = 0; f <= 1; f += 0.5 / tall) {
        const [x, y] = at(f);
        dot(x, y, green);
      }
      if (main) {
        const pairs = stage < 1 ? 0 : stage < 3 ? 1 : 2;
        for (let k = 0; k < pairs; k++) {
          const [lx, ly] = at(0.24 + k * 0.23);
          const len = Math.max(3, (6.5 - k * 1.5) * scale * (stage < 2 ? 0.75 : 1));
          const rise = dry ? -0.75 : limp ? -0.25 : 0.55;
          leaf(lx, ly, lean, len, rise);
          leaf(lx, ly + 2, -lean, len, rise);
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
          const L = Math.max(3, Math.round(r * (0.85 - n * 0.12)));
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
      const tall = plant.streak ? 4 + plant.streak : 3;
      for (let k = 0; k <= tall; k++) dot(x0, y0 - k, green);
      const len = plant.streak ? 4 + plant.streak * 0.5 : 3;
      leaf(x0, y0 - tall, lean, len, dry || limp ? -0.4 : 0.6);
      leaf(x0, y0 - tall + 1, -lean, len * 0.8, dry || limp ? -0.4 : 0.5);
    } else {
      const wobble = 0.93 + ((seed >>> 5) % 15) / 100;
      const r = (stage >= 5 ? 6.8 : stage === 4 ? 6.2 : 5.4) * scale;
      // Room for the flower above the stem.
      const top = r * (kind === "tulip" || kind === "allium" || kind === "lupin" ? 2 : 1.3);
      const tall = Math.min(h * HEIGHT[stage] * wobble, y0 - top - 2);
      const side = Math.min(slot * 0.26, 8);
      if (stage >= 5) stem(-lean * side * 0.9, tall * 0.44, r * 0.6, false);
      if (stage >= 4) stem(lean * side, tall * 0.6, r * 0.7, false);
      stem(lean * -0.8, tall, r, true);
    }

    // Clear a margin so the plant doesn't melt into the hills behind it.
    for (const key of cells.keys()) {
      const x = key % w;
      const y = (key - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (y + dy < y0) put(x + dx, y + dy, t.accent, 0);
    }
    for (const [key, [c, v]] of cells) {
      ink[key] = v;
      color[key] = c;
      solid[key] = 1;
    }
  }

  ctx.clearRect(0, 0, width, height);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!solid[i] && ink[i] <= (BAYER[y & 7][x & 7] + 0.5) / 64) continue;
      ctx.fillStyle = color[i];
      if (solid[i]) {
        ctx.globalAlpha = ink[i] < 0.5 ? 0.4 : ink[i] < 0.9 ? 0.7 : 1;
        ctx.fillRect(x * CELL, y * CELL, 3, 3);
        ctx.globalAlpha = 1;
      } else ctx.fillRect(x * CELL, y * CELL, 2, 2);
    }
  }
}
