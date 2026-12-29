/**
 * Plays a dithered picture: the dots shimmer on their own and ignore the pointer.
 * With "reduce motion" on, it draws the picture once and leaves it still.
 */

/** Pixels between dots. */
export const CELL = 2;
const DOT = CELL * 0.72;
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

/** A picture as a grid of cells. */
export interface Picture {
  w: number;
  h: number;
  /** How likely each cell is to have a dot, from 0 to 1. */
  ink: Float32Array;
  color: string;
}

const FRAME = 1000 / 30;

/** `paint` gets the size in pixels and is called again when it changes. Returns the function that stops it. */
export function play(canvas: HTMLCanvasElement, paint: (width: number, height: number) => Picture) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let pic: Picture | null = null;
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
    pic = paint(width, height);
    draw(performance.now());
  };

  const draw = (now: number) => {
    if (!pic) return;
    const { w, ink, color } = pic;
    const t = calm.matches ? 0 : now / 1000;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = color;
    for (let i = 0; i < ink.length; i++) {
      if (ink[i] <= 0.01) continue;
      const cx = i % w;
      const cy = (i - cx) / w;
      const shimmer = 0.03 * Math.sin(cx * 0.035 + cy * 0.08 - t * 0.7);
      const over = ink[i] + shimmer - (BAYER[cy & 7][cx & 7] + 0.5) / 64;
      if (over <= 0) continue;
      // Dots grow into place instead of blinking.
      const size = over < 0.04 ? (DOT * over) / 0.04 : DOT;
      ctx.fillRect(cx * CELL, cy * CELL, size, size);
    }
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
