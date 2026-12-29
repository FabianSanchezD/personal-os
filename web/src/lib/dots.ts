/**
 * Plays a dithered picture: the dots shimmer and sway on their own and ignore the pointer.
 * With "reduce motion" on, it draws the picture once and leaves it still.
 */
/** Pixels between dots. */
export const CELL = 2;
/** Dots per unit: pictures are drawn in units of 4 px, so a finer grid adds detail without shrinking anything. */
export const FINE = 4 / CELL;
const SOFT = CELL * 0.62;
const SOLID = CELL * 0.8;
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

/** How a cell moves. */
export const STILL = 0;
export const SKY = 1;
export const STAR = 2;
export const CLOUD = 3;
export const WATER = 4;
export const FLAG = 5;

/** A picture as a grid of cells; each array has one entry per cell. */
export interface Picture {
  w: number;
  h: number;
  ink: Float32Array;
  color: string[];
  /** 1 for bigger dots without dithering. */
  solid: Uint8Array;
  motion: Uint8Array;
  /** How much the wind moves it: 0 at the root of a plant, near 1 at the top. For FLAG, how far it is from the pole. */
  lift: Float32Array;
}

const FRAME = 1000 / 30;

interface Group {
  color: string;
  alpha: number;
  cells: number[];
}

/** `paint` gets the size in pixels and is called again when it changes. Returns the function that stops it. */
export function play(canvas: HTMLCanvasElement, paint: (width: number, height: number) => Picture) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let pic: Picture | null = null;
  let groups: Group[] = [];
  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;
  let visible = true;

  const resize = () => {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    ({ width, height } = box);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.scale(dpr, dpr);
    const p = (pic = paint(width, height));
    // Grouped by color, because changing it is the slow part of drawing.
    const by = new Map<string, Group>();
    for (let i = 0; i < p.ink.length; i++) {
      const v = p.ink[i];
      if (v <= 0.01) continue;
      const alpha = !p.solid[i] ? 1 : v < 0.5 ? 0.4 : v < 0.9 ? 0.7 : 1;
      const key = `${p.solid[i]}${alpha}${p.color[i]}`;
      const g = by.get(key) ?? by.set(key, { color: p.color[i], alpha, cells: [] }).get(key)!;
      g.cells.push(i);
    }
    // Solid dots go on top of the landscape they sway over.
    groups = [...by].sort((a, b) => a[0].charCodeAt(0) - b[0].charCodeAt(0)).map(([, g]) => g);
    draw(performance.now());
  };

  const draw = (now: number) => {
    if (!pic) return;
    const { w, ink, solid, motion, lift } = pic;
    const t = calm.matches ? 0 : now / 1000;
    const drift = Math.sin(t * 0.16) * 9;
    ctx.clearRect(0, 0, width, height);
    for (const g of groups) {
      ctx.fillStyle = g.color;
      ctx.globalAlpha = g.alpha;
      for (const i of g.cells) {
        const cx = i % w;
        const cy = (i - cx) / w;
        const px = cx * CELL;
        const py = cy * CELL;
        let x = px;
        let y = py;
        let v = ink[i];
        let size = solid[i] ? SOLID : SOFT;
        const kind = motion[i];

        if (kind === SKY) v += 0.07 * Math.sin(px * 0.0175 + py * 0.04 - t * 0.7);
        else if (kind === WATER) v += 0.2 * Math.sin(px * 0.075 + py * 0.425 + t * 1.5);
        else if (kind === STAR) size = 1.3 + 0.8 * Math.sin(t * 1.4 + i);
        else if (kind === CLOUD) x += drift;
        else if (kind === FLAG) y += Math.sin(t * 4.5 - px * 0.2) * 3 * lift[i];
        if (kind !== FLAG && lift[i] > 0) {
          const wind = Math.sin(t * 1.25 + px * 0.0125) * (0.65 + 0.35 * Math.sin(t * 0.4 + px * 0.00275));
          x += wind * lift[i] ** 1.4 * 13;
        }

        if (!solid[i]) {
          const over = v - (BAYER[cy & 7][cx & 7] + 0.5) / 64;
          if (over <= 0) continue;
          // Dots grow into place instead of blinking.
          if (over < 0.04) size *= over / 0.04;
        }
        ctx.fillRect(x, y, size, size);
      }
    }
    ctx.globalAlpha = 1;
  };

  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    // It moves slowly, so 30 frames a second are enough.
    if (now - last < FRAME - 2) return;
    last = now;
    draw(now);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (visible && !calm.matches) frame = requestAnimationFrame(loop);
    else draw(performance.now());
  };

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const seen = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    run();
  });
  seen.observe(canvas);
  calm.addEventListener("change", run);
  run();
  return () => {
    cancelAnimationFrame(frame);
    sizes.disconnect();
    seen.disconnect();
    calm.removeEventListener("change", run);
  };
}
