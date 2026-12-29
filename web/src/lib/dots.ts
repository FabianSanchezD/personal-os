/**
 * Plays a dithered picture: the dots shimmer and sway on their own, make room for the pointer and ripple on a click.
 * With "reduce motion" on, it draws the picture once and leaves it still.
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
  /** Bigger dots without dithering. */
  solid: Uint8Array;
  motion: Uint8Array;
  /** How much the wind moves it: 0 at the root of a plant, near 1 at the top. For FLAG, how far it is from the pole. */
  lift: Float32Array;
}

const FRAME = 1000 / 30;
const REACH = 90;
const PUSH = 15;
const RIPPLE = { life: 1300, speed: 0.34, band: 34, push: 13 };

interface Group {
  color: string;
  alpha: number;
  cells: number[];
}

/** `paint` gets the size in pixels and is called again when it changes. Returns the function that stops it. */
export function play(canvas: HTMLCanvasElement, paint: (width: number, height: number) => Picture) {
  const ctx = canvas.getContext("2d");
  // The whole banner reacts, including the text and links above the canvas.
  const area = canvas.parentElement;
  if (!ctx || !area) return () => {};
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let pic: Picture | null = null;
  let groups: Group[] = [];
  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;
  let visible = true;
  const pointer = { x: 0, y: 0, toX: 0, toY: 0, on: false, force: 0 };
  let ripples: { x: number; y: number; at: number }[] = [];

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
        let x = cx * CELL;
        let y = cy * CELL;
        let v = ink[i];
        let size = solid[i] ? 3 : 2;
        const kind = motion[i];

        if (kind === SKY) v += 0.07 * Math.sin(cx * 0.07 + cy * 0.16 - t * 0.7);
        else if (kind === WATER) v += 0.2 * Math.sin(cx * 0.3 + cy * 1.7 + t * 1.5);
        else if (kind === STAR) size = 1.7 + 1.1 * Math.sin(t * 1.4 + i);
        else if (kind === CLOUD) x += drift;
        else if (kind === FLAG) y += Math.sin(t * 4.5 - cx * 0.8) * 3 * lift[i];
        if (kind !== FLAG && lift[i] > 0) {
          const wind = Math.sin(t * 1.25 + cx * 0.05) * (0.65 + 0.35 * Math.sin(t * 0.4 + cx * 0.011));
          x += wind * lift[i] ** 1.4 * 13;
        }

        if (pointer.force > 0.01) {
          const dx = x - pointer.x;
          const dy = y - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < REACH * REACH) {
            const d = Math.sqrt(d2) || 1;
            const near = (1 - d / REACH) ** 2 * pointer.force;
            x += (dx / d) * near * PUSH;
            y += (dy / d) * near * PUSH;
            v += near * 0.25;
          }
        }
        for (const r of ripples) {
          const age = now - r.at;
          const dx = x - r.x;
          const dy = y - r.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const off = Math.abs(d - age * RIPPLE.speed) / RIPPLE.band;
          if (off >= 1) continue;
          const wave = (1 - off) ** 2 * (1 - age / RIPPLE.life);
          x += (dx / d) * wave * RIPPLE.push;
          y += (dy / d) * wave * RIPPLE.push;
          v += wave * 0.35;
          size += wave;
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
    const busy = pointer.on || pointer.force > 0.01 || ripples.length > 0;
    // Alone it moves slowly, so 30 frames a second are enough.
    if (!busy && now - last < FRAME - 2) return;
    const dt = Math.min(64, now - last);
    last = now;
    const follow = 1 - Math.exp(-dt / 90);
    pointer.x += (pointer.toX - pointer.x) * follow;
    pointer.y += (pointer.toY - pointer.y) * follow;
    pointer.force += ((pointer.on ? 1 : 0) - pointer.force) * (1 - Math.exp(-dt / 160));
    ripples = ripples.filter((r) => now - r.at < RIPPLE.life);
    draw(now);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (visible && !calm.matches) frame = requestAnimationFrame(loop);
    else draw(performance.now());
  };

  const move = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    pointer.toX = e.clientX - box.left;
    pointer.toY = e.clientY - box.top;
    if (!pointer.on && pointer.force < 0.05) {
      pointer.x = pointer.toX;
      pointer.y = pointer.toY;
    }
    pointer.on = true;
  };
  const leave = () => (pointer.on = false);
  const press = (e: PointerEvent) => {
    move(e);
    ripples = [...ripples.slice(-3), { x: pointer.toX, y: pointer.toY, at: performance.now() }];
  };
  const lift = (e: PointerEvent) => e.pointerType !== "mouse" && leave();

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const seen = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    run();
  });
  seen.observe(canvas);
  calm.addEventListener("change", run);
  area.addEventListener("pointermove", move);
  area.addEventListener("pointerdown", press);
  area.addEventListener("pointerup", lift);
  area.addEventListener("pointerleave", leave);
  area.addEventListener("pointercancel", leave);
  run();
  return () => {
    cancelAnimationFrame(frame);
    sizes.disconnect();
    seen.disconnect();
    calm.removeEventListener("change", run);
    area.removeEventListener("pointermove", move);
    area.removeEventListener("pointerdown", press);
    area.removeEventListener("pointerup", lift);
    area.removeEventListener("pointerleave", leave);
    area.removeEventListener("pointercancel", leave);
  };
}
