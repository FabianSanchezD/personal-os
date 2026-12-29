import { CELL, type Picture } from "@/lib/dots";
import { isDark } from "@/lib/theme";
import colosseum from "./colosseum.webp";
import exchange from "./exchange.webp";

/**
 * The pictures of the banners: a photo of a building, cut out of its surroundings, over a quiet background.
 * Around the exchange the mask is gray, which keeps its neighbors dim.
 * Each file has two halves of the same size: the light of the photo on top and below it the mask, white on the building.
 * Sources, both free of copyright, on Wikimedia Commons:
 * - Colosseum: Giorgio Sommer, "n. 1067 - Colosseo (Roma)", 19th century (public domain).
 * - Exchange: "Wide-Angle New York Stock Exchange (51680640260)" (CC0).
 */
export type Subject = "colosseum" | "exchange";

/** Where each building goes: `zoom` is its height in banners, and `x` goes from 0 (left) to 1 (right). */
const SCENES: Record<Subject, { url: string; zoom: number; x: number }> = {
  colosseum: { url: colosseum, zoom: 1, x: 0.5 },
  // The figures of the portfolio are on its left.
  exchange: { url: exchange, zoom: 1.24, x: 1 },
};

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth noise from 0 to 1. */
const noise = (x: number, y: number) => {
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const ease = (v: number) => v * v * (3 - 2 * v);
  const [u, v] = [ease(x - x0), ease(y - y0)];
  const top = hash(x0, y0) * (1 - u) + hash(x0 + 1, y0) * u;
  return top * (1 - v) + (hash(x0, y0 + 1) * (1 - u) + hash(x0 + 1, y0 + 1) * u) * v;
};

export async function load(subject: Subject) {
  const image = new Image();
  image.src = SCENES[subject].url;
  await image.decode();
  return image;
}

export function paint(width: number, height: number, subject: Subject, image: HTMLImageElement): Picture {
  const w = Math.ceil(width / CELL);
  const h = Math.ceil(height / CELL);
  const ink = new Float32Array(w * h);
  const dark = isDark();
  const { zoom, x } = SCENES[subject];

  // Behind the Colosseum, two rows of bare hills and the ground. The exchange brings the buildings around it in its photo.
  const land = (cx: number, cy: number) => {
    if (subject === "exchange") return 0;
    const x = cx / h;
    const y = cy / h;
    const far = 0.5 + 0.09 * Math.sin(x * 1.9 + 0.6) + 0.04 * Math.sin(x * 4.7);
    const near = 0.68 + 0.05 * Math.sin(x * 1.3 + 2.4) + 0.025 * Math.sin(x * 5.3 + 1);
    const grain = (noise(cx / 7, cy / 3) - 0.5) * 0.12;
    if (y > 0.86) return 0.2 - (y - 0.86) * 0.6 + grain;
    // Each row is brightest along its top and fades towards its foot.
    if (y > near) return 0.27 - (y - near) * 0.75 + grain;
    if (y > far) return 0.17 - (y - far) * 0.55 + grain;
    return 0;
  };
  // Thin drifts of dots in the sky.
  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      const drift = noise(cx / 34, cy / 9) * 0.65 + noise(cx / 11, cy / 4) * 0.35;
      const side = subject === "exchange" ? clamp((cx / w - 0.35) / 0.3) : 1;
      ink[cy * w + cx] = clamp(Math.max((drift - 0.62) * 0.4, land(cx, cy))) * side;
    }
  }

  const tall = Math.round(h * zoom);
  const wide = Math.round((tall * image.width) / (image.height / 2));
  const left = Math.round((w - wide) * x);
  const canvas = document.createElement("canvas");
  canvas.width = wide;
  canvas.height = tall * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, wide, tall * 2);
  const { data } = ctx.getImageData(0, 0, wide, tall * 2);
  for (let cy = 0; cy < Math.min(h, tall); cy++) {
    for (let cx = Math.max(0, -left); cx < Math.min(wide, w - left); cx++) {
      const light = data[(cy * wide + cx) * 4] / 255;
      // Fades out before it reaches the figures; on a phone they go on top and the whole picture is dim.
      const clear = subject === "exchange" && width >= 600 ? clamp(((left + cx) / w - 0.3) / 0.2) : 1;
      const mask = (data[((cy + tall) * wide + cx) * 4] / 255) * clear;
      const i = cy * w + left + cx;
      // On black the dots are the light; on paper they are the shadows.
      ink[i] = ink[i] * (1 - mask) + (0.07 + (dark ? light * 0.8 : (1 - light) * 0.75)) * mask;
    }
  }
  return { w, h, ink, color: getComputedStyle(document.documentElement).getPropertyValue("--dots").trim() };
}
