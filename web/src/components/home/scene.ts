import { CELL, CLOUD, FINE as F, FLAG, SKY, STAR, STILL, WATER, type Picture } from "@/lib/dots";
import { isDark } from "@/lib/theme";

/**
 * The pictures of the banners at the hour it really is, all in blue: the Colosseum, or the stock exchange by a lake.
 * Everything is painted on a grid of cells (color, ink and movement per cell) that lib/dots.ts turns into dots.
 * They are measured in units of 4 px, with F cells in each.
 */
export type Subject = "colosseum" | "exchange";

/** Three shades of the blue of the theme. */
export interface Tones {
  dark: boolean;
  blue: string;
  /** Nearer the text: what catches the light. */
  bright: string;
  /** Nearer the paper: what is far away. */
  soft: string;
}

const noise = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: string, b: string, pct: number) => `color-mix(in oklab, ${a} ${pct}%, ${b})`;

/** The blues of the current theme, for a canvas. */
export function readTones(): Tones {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const blue = v("--c-blue");
  const dark = isDark();
  return { dark, blue, bright: mix(blue, v("--fg"), dark ? 62 : 80), soft: mix(blue, v("--surface"), 68) };
}

export function paint(width: number, height: number, hour: number, subject: Subject, t: Tones): Picture {
  const exchange = subject === "exchange";
  const w = Math.ceil(width / CELL);
  const h = Math.ceil(height / CELL);
  /** The size in units. */
  const W = w / F;
  const H = h / F;
  const ink = new Float32Array(w * h);
  const color: string[] = Array.from({ length: w * h }, () => t.blue);
  /** Cells with a bigger dot and no dithering, which stand out from the landscape. */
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
  const stone = t.blue;
  // The Colosseum stands on open ground; the lake is only by the exchange.
  const ground = H * 0.8;
  const radius = Math.min(W * 0.43, H * 1.35);

  const far = (x: number) => horizon - 2.5 - 4 * Math.sin(x * 0.031 + 2) - 2.2 * Math.sin(x * 0.083) - 7 * Math.abs(x / W - 0.5) ** 1.5 * 2;
  // A jagged ridge behind the hills, with snow on its peaks.
  const zig = (x: number, every: number) => Math.abs((((x / every) % 1) + 1) % 1 - 0.5) * 2;
  const ridge = (x: number) => horizon - H * (0.08 + 0.13 * zig(x + 9, 47) + 0.07 * zig(x, 19) + 0.02 * zig(x, 5.3));
  const sr = H * (low ? 0.135 : night ? 0.115 : 0.09);
  const front = Math.round(Math.min(H * 1.7, W * 0.5));
  const left = Math.round(W - front - H * 0.3);
  // Next to the exchange the sky has one free spot, between the figures and the facade. The Colosseum fills the middle,
  // so there the sun and the moon rise on its left and set on its right.
  const margin = Math.max(sr + 2, (W / 2 - radius) * 0.9);
  const sx = exchange ? left - sr - 5 : p < 0.5 ? margin * (0.45 + p) : W - margin * (1.45 - p);
  // A low sun sits half behind the hills.
  const sy = low ? far(sx) - 1.5 : H * (0.38 - 0.18 * Math.sin(Math.PI * p));
  const near = (x: number) => (exchange ? H * 0.77 : ground) + 1.8 * Math.sin(x * 0.035 + 0.6) + 0.9 * Math.sin(x * 0.11);

  for (let cx = 0; cx < w; cx++) {
    const x = cx / F;
    const [shore, hills, peaks] = [near(x), far(x), exchange ? ridge(x) : H];
    for (let cy = 0; cy < h; cy++) {
      const y = cy / F;
      const up = y / horizon;
      const grain = (noise(cx, cy) - 0.5) * 0.12;
      const d = Math.hypot(x - sx, y - sy);
      moving = y >= shore ? STILL : exchange && y >= horizon ? WATER : y >= Math.min(hills, peaks) ? STILL : SKY;
      if (y >= shore) {
        const depth = (y - shore) / (H * 0.23);
        // Furrows follow the shape of the shore.
        const furrow = 0.1 * Math.sin((y - shore) * 2.6 + Math.sin(x * 0.12) * 1.5);
        put(cx, cy, t.blue, y - shore < 0.6 ? 0.9 : 0.5 - depth * 0.2 + furrow + grain);
      } else if (exchange && y >= horizon) {
        // Water: short horizontal glints and the reflection of the hills, the sun or the moon.
        const row = Math.floor(cy / 1.5);
        const glint = noise(Math.floor(cx / (3 * F)) + (row % 2) * 0.5, row * 3) > 0.76 ? 0.5 : 0.16;
        const spread = sr * (0.5 + (y - horizon) * 0.12);
        const shine = Math.abs(x - sx + Math.sin(y * 2.1) * 1.5) < spread && Math.floor(y * 1.5) % 2 === 0;
        const shade = Math.max(0, 0.2 - (y - horizon) * 0.03);
        put(cx, cy, shine ? t.bright : t.blue, shine ? 0.85 : glint + shade);
      } else if (y >= hills) {
        // Lit from above, with slopes that catch the light.
        const slope = 0.1 * Math.sin(x * 0.42 + y * 0.9) * Math.sin(x * 0.13);
        put(cx, cy, exchange ? t.blue : t.soft, y - hills < 0.6 ? 0.8 : Math.max(0.2, 0.52 - (y - hills) * 0.022) + slope + grain);
      } else if (y >= peaks) {
        const snow = y - peaks < (horizon - H * 0.185 - peaks) * 0.9 + noise(cx, 31) * 1.2 - 0.6;
        // On paper the snow is the paper itself.
        const face = !snow && zig(x + 9, 47) > zig(x + 9.4, 47) ? 0.14 : 0;
        put(cx, cy, snow ? t.bright : t.soft, (snow ? (t.dark ? 0.6 : 0.04) : 0.36) + face + grain);
      } else if (night) {
        // On paper the night is the ink, densest at the top; on black the light is, densest near the horizon.
        const star = noise(cx, cy) > (t.dark ? 0.996 - (1 - up) * 0.003 : 0.9955);
        if (star) moving = STAR;
        const band = Math.exp(-(((y - H * (0.22 + 0.07 * Math.sin(x * 0.03 + 1))) / (H * 0.09)) ** 2));
        if (t.dark) put(cx, cy, star ? t.bright : t.blue, star ? 1 : 0.05 + up ** 3 * 0.28 + band * 0.18 + grain);
        else put(cx, cy, star ? t.bright : t.blue, star ? 1 : 0.6 - up * 0.42 + grain);
      } else if (low) {
        const v = 0.05 + up ** 2 * 0.42 + Math.max(0, 1 - d / (H * 0.55)) * 0.3;
        put(cx, cy, up > 0.78 - noise(cx, cy) * 0.12 ? t.bright : up > 0.45 - noise(cy, cx) * 0.12 ? t.blue : t.soft, v + 0.03 + grain);
      } else put(cx, cy, t.blue, 0.28 - up * 0.2 + grain);
      if (y < hills && y < horizon) {
        if (d < sr + 1.6) moving = STILL;
        if (d < sr) {
          const bite = night && t.dark && Math.hypot(x - sx - sr * 0.5, y - sy + sr * 0.35) < sr * 0.82;
          if (!bite) put(cx, cy, t.bright, night && !t.dark ? 0 : 1);
        } else if (d < sr + 1.6) put(cx, cy, t.bright, night && !t.dark ? 1 : 0);
        // Short rays around the midday sun.
        else if (!warm && d < sr + 5 && d > sr + 2.4 && Math.abs(((Math.atan2(y - sy, x - sx) / Math.PI) * 6 + 12) % 1 - 0.5) < 0.12) put(cx, cy, t.bright, 0.8);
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
          if (inside) put((cx + x) * F, (cy + y) * F, low ? t.blue : t.bright, 0.42 + (-y / size) * 0.5 + 0.08 * Math.sin(x * 1.3));
        }
      }
    }
    // A few birds.
    for (let k = 0; k < 5; k++) {
      const bx = W * (exchange ? 0.36 : 0.62) + k * 5 + noise(k, 41) * 5;
      const by = H * 0.3 + noise(k, 43) * H * 0.12;
      for (let q = -1.8; q <= 1.8; q += 0.5 / F) put((bx + q) * F, (by - Math.abs(Math.sin(q * 1.7)) * 0.9) * F, t.blue, 1);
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
        else if (at(x - e, y) || at(x + e, y) || at(x, y + e)) put(cx, cy, t.blue, 0);
      }
    }
  };
  // Pines on the far shore.
  const pine = (x: number, tall: number) => {
    const base = far(x) + 2;
    shape(x - 5, x + 5, base - tall, base, (px, py) => {
      const y = py - base + tall;
      if (y < 0 || y > tall) return null;
      const dx = px - x;
      if (y > tall - 1) return Math.abs(dx) < 0.5 ? [t.blue, 1] : null;
      // Three tiers of branches, darker on the side away from the light.
      return Math.abs(dx) <= (y % 3) * 0.75 + y * 0.28 ? [t.blue, dx * (sx - x) > 0 || y % 3 < 1 ? 1 : 0.72] : null;
    });
  };
  for (let k = 0; exchange && k < W / 6; k++) {
    const x = k * 6 + noise(k, 1) * 5;
    if (Math.abs(x / W - 0.5) > 0.25 && noise(k, 3) > 0.35) pine(x, 5.5 + noise(k, 7) * 5.5);
  }
  if (exchange) facade();
  else colosseum();

  function block(cx: number, cy: number, c: string, v: number) {
    put(cx, cy, c, v);
    if (cx >= 0 && cy >= 0 && cx < w && cy < h) solid[cy * w + cx] = v > 0 ? 1 : 0;
  }

  /** The Colosseum: the outer wall with its attic on the left, broken down to two storeys of the inner ring on the right. */
  function colosseum() {
    const mid = W / 2;
    const top = H * 0.16;
    const base = H * 0.88;
    const bend = H * 0.09;
    const BAYS = Math.round(clamp(radius / 2.6, 15, 27));
    /** Where the outer wall starts to come down, and where it is gone, from -1 to 1 across the building. */
    const CUT = 0.2;
    const END = 0.4;
    /** Where each storey starts, from 0 at the top of the outer wall to 1 at the ground. */
    const STOREYS = [0, 0.21, 0.47, 0.73, 1];
    // On black the stone is lit and the arches are holes. On paper it is the other way around, except at night.
    const hole = t.dark ? 0 : night ? 0 : 1;
    const face = (u: number) => {
      const lit = clamp(0.5 + 0.5 * Math.cos(Math.asin(u) - Math.asin(clamp((sx - mid) / radius, -0.8, 0.8))));
      return t.dark ? (night ? 0.2 : 0.28) + lit * 0.34 : 0.5 - lit * 0.34;
    };

    /** Stone of a curved wall: [color, ink, solid]. `v` goes down the wall and `u` across it. */
    const wall = (u: number, v: number): [string, number, boolean] => {
      const n = STOREYS.findLastIndex((from) => v >= from);
      const s = (v - STOREYS[n]) / (STOREYS[n + 1] - STOREYS[n]);
      const at = (Math.asin(u) / Math.PI + 0.5) * BAYS;
      const c = Math.abs((at % 1) - 0.5);
      const shade = face(u);
      if (s < 0.1) return [t.bright, t.dark ? 1 : 0.95, true];
      if (s < 0.17) return [stone, 0, false];
      // Near the sides the bays are too narrow to draw.
      const cells = ((radius * Math.PI) / BAYS) * Math.sqrt(1 - u * u) * F;
      if (cells < 3.5) return [stone, shade, false];
      if (n === 0) return c < 0.15 && s > 0.42 && s < 0.72 && Math.floor(at) % 2 === 0 ? [t.bright, hole, true] : [stone, c > 0.44 ? shade + 0.3 : shade, false];
      const arch = c < 0.3 && (s > 0.55 || (c / 0.3) ** 2 + ((0.55 - s) / 0.27) ** 2 < 1);
      if (arch) {
        // The lamps inside shine from the floor of each arch.
        if (night && t.dark) return [t.bright, s > 0.72 ? 1 : 0.55, true];
        return [stone, hole, true];
      }
      return c > 0.42 ? [stone, t.dark ? 0.95 : 0.7, true] : [stone, shade, false];
    };

    const at = (x: number, y: number): [string, number, boolean] | null => {
      const u = (x - mid) / radius;
      if (Math.abs(u) >= 1) return null;
      const k = 1 - Math.sqrt(1 - u * u);
      const v = (y - top - k * bend) / (base - top - k * bend * 1.7);
      if (v >= 1) return null;
      // The break comes down in steps, as the bricks that hold it do.
      const step = Math.floor(((u - CUT) / (END - CUT)) * 5) / 5;
      const edge = u < CUT ? 0 : (step + 0.1) * 0.47;
      if (u < END && v >= edge) return v < 0 ? null : v < edge + 0.03 ? [t.bright, 1, true] : wall(u, v);
      const ring = (x - mid) / (radius * 0.94);
      if (u < CUT || ring >= 1) return null;
      const ruin = 0.4 + 0.05 * noise(Math.floor(x / 3), 17);
      if (v >= ruin) return v < 0.47 ? [stone, face(ring) + 0.12, false] : wall(ring, Math.min(v, 0.999));
      // Over the low side shows the far wall, from the inside.
      const back = 0.2 + 0.14 * clamp((u - CUT) / (1 - CUT)) + 0.03 * noise(Math.floor(x / 5), 23);
      if (v < back || u > 0.86) return null;
      const bay = Math.abs(((x / 3.4) % 1) - 0.5);
      return [t.soft, v < back + 0.025 ? 0.9 : bay < 0.24 && v > back + 0.07 ? (t.dark ? 0 : 0.95) : t.dark ? 0.42 : 0.25, false];
    };

    const e = 1.5 / F;
    for (let cy = Math.floor((top - 2) * F); cy <= (base + 1) * F; cy++) {
      for (let cx = Math.floor((mid - radius - 2) * F); cx <= (mid + radius + 2) * F; cx++) {
        const [x, y] = [cx / F, cy / F];
        const cell = at(x, y);
        if (cell) {
          if (cell[2]) block(cx, cy, cell[0], cell[1]);
          else put(cx, cy, cell[0], cell[1] > 0 ? cell[1] + (noise(cx, cy) - 0.5) * 0.1 : 0);
        } else if (at(x - e, y) || at(x + e, y) || at(x, y + e) || at(x, y - e)) put(cx, cy, stone, 0);
      }
    }

    // Umbrella pines on both sides, a few in front of the walls.
    for (const [side, away, tall] of [[-1, 0.98, 0.42], [-1, 1.2, 0.52], [-1, 1.5, 0.36], [1, 1.02, 0.46], [1, 1.27, 0.38], [1, 1.55, 0.5]]) umbrella(mid + side * radius * away, H * (0.9 + 0.04 * noise(away * 10, 3)), H * tall);
  }

  /** An umbrella pine: a bare trunk that opens into a flat crown. */
  function umbrella(x0: number, foot: number, tall: number) {
    const wide = tall * 0.42;
    const thick = tall * 0.17;
    const crown = foot - tall + thick;
    const cell = (x: number, y: number): number => {
      const dx = x - x0;
      const lumps = 1 + 0.12 * Math.sin(dx * 1.7 + x0);
      const dy = (y - crown) / (y < crown ? thick * lumps : thick * 0.5);
      if ((dx / wide) ** 2 + dy ** 2 < 1) return y < crown - thick * 0.25 ? 1 : 0.7;
      if (y <= crown || y > foot) return 0;
      // Two branches hold the crown.
      const open = Math.max(0, crown + tall * 0.28 - y) * 0.7;
      return Math.abs(Math.abs(dx) - open) < 0.55 ? 1 : 0;
    };
    for (let cy = Math.floor((foot - tall - 2) * F); cy <= foot * F; cy++) {
      for (let cx = Math.floor((x0 - wide - 2) * F); cx <= (x0 + wide + 2) * F; cx++) {
        const [x, y] = [cx / F, cy / F];
        const v = cell(x, y);
        if (v) {
          block(cx, cy, stone, v);
          if (cx >= 0 && cy >= 0 && cx < w && cy < h) lift[cy * w + cx] = clamp((foot - y) / tall) * 0.16;
        } else if (cell(x - 1, y) || cell(x + 1, y) || cell(x, y + 1) || cell(x, y - 1)) put(cx, cy, stone, 0);
      }
    }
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
    for (let cy = Math.floor((top - 1) * F); cy <= base * F; cy++) {
      for (let cx = Math.floor((left - 6) * F); cx <= (left + front + 6) * F; cx++) {
        const [x, y] = [cx / F, cy / F];
        const odd = (cx + cy) % 2 !== 0;
        const out = Math.abs(x - mid) - front / 2;
        if (y < eaves) {
          const slope = out + front / 2 - ((y - top) / (eaves - top)) * (front / 2 + 1);
          // A round relief in the middle of the pediment.
          const ring = Math.hypot(x - mid, (y - eaves + (eaves - top) * 0.36) * 1.1);
          if (slope < 0) block(cx, cy, t.blue, slope > -2.4 || (ring < 2.2 && ring > 1.2) ? 1 : slope > -3.4 ? 0 : odd ? 0.45 : 0);
          else if (slope < 2.5) block(cx, cy, t.blue, 0);
        } else if (y < capital) {
          // Two bands with a row of dentils between them.
          const band = y - eaves;
          if (out < 1) block(cx, cy, t.blue, band < 1 || band > 2.6 ? 1 : band > 1.4 && x % 1.5 < 0.8 ? 0.75 : 0);
          else if (out < 2) block(cx, cy, t.blue, 0);
        } else if (y < floor) {
          if (out >= 0) {
            if (out < 1) block(cx, cy, t.blue, 0);
            continue;
          }
          const c = ((x - left) / bay) % 1;
          const wide = y < capital + 1 || y >= floor - 1 ? 0.38 : 0.27;
          const side = Math.abs(c - 0.5);
          if (side < wide) {
            // Fluted shafts, in shadow on one side.
            const flute = wide < 0.3 && Math.floor((c - 0.5 + wide) * bay * F) % 3 === 2;
            block(cx, cy, t.blue, flute ? 0.45 : c > 0.6 ? 0.7 : 1);
          } else {
            // Between the columns, the light of the hall: brighter near the floor.
            const glow = warm && y > capital + 2 && odd;
            block(cx, cy, t.bright, glow ? ((y - capital) / (floor - capital) > 0.45 ? 0.8 : 0.4) : 0);
          }
        } else {
          const step = Math.floor((y - floor) / 1.5);
          if (out < 1 + step * 1.2) block(cx, cy, t.blue, (y - floor) % 1.5 < 0.9 ? 0.7 : 0);
        }
      }
    }
    const pole = Math.round(mid * F);
    const tip = Math.max(1, Math.round((top - 9) * F));
    for (let cy = tip; cy < top * F; cy++) block(pole, cy, t.blue, 1);
    moving = FLAG;
    const length = 9 * F;
    for (let cy = tip; cy < tip + 5 * F; cy++) {
      for (let k = 1; k <= length; k++) {
        block(pole + k, cy, t.bright, 1);
        if (cy >= 0 && cy < h && pole + k < w) lift[cy * w + pole + k] = k / length;
      }
    }
    moving = STILL;
  }

  // Grass blades, with a few seed heads and wild flowers.
  for (let cx = 1; cx < w; cx++) {
    if (noise(cx, 77) < 0.55) continue;
    const y0 = (exchange ? near(cx / F) + 1 : H * 0.93) + noise(cx, 13) * H * (exchange ? 0.2 : 0.09);
    const tall = Math.round((1.6 + noise(cx, 21) * 2.6) * F);
    const flower = noise(cx, 57) > 0.93 ? t.bright : null;
    for (let k = 0; k < tall; k++) {
      const gx = cx + (k > tall * 0.6 && noise(cx, 4) > 0.5 ? 1 : 0);
      const gy = Math.round(y0 * F - k);
      if (gx >= w || gy >= h || gy < 0) continue;
      // Not inside the exchange or over its steps.
      if (exchange && gx > (left - 6) * F && gx < (left + front + 6) * F && gy < H * 0.95 * F) continue;
      const head = flower && k >= tall - 2;
      for (const x of head ? [gx - 1, gx, gx + 1] : [gx]) {
        if (x >= w) continue;
        put(x, gy, head ? flower : t.blue, 1);
        lift[gy * w + x] = (k / F) * 0.14;
      }
    }
  }

  // The figures of the portfolio sit on the left of the exchange, so the picture fades out there.
  if (exchange) {
    for (let i = 0; i < ink.length; i++) if (!solid[i]) ink[i] *= clamp(((i % w) / w - 0.2) / 0.3);
  }
  return { w, h, ink, color, solid, motion, lift };
}
