import { tx } from "./i18n";
import { COLORS } from "./os";

/** Color themes; their colors are in app.css. web/static/theme.js has the same ids. The first one is the default. */
export const PALETTES = [
  { id: "original", label: tx("Original") },
  { id: "paper", label: tx("Papel") },
  { id: "forest", label: tx("Bosque") },
  { id: "ocean", label: tx("Océano") },
  { id: "rose", label: tx("Rosa") },
  { id: "terracotta", label: tx("Terracota") },
  { id: "graphite", label: tx("Grafito") },
] as const;
export type Palette = (typeof PALETTES)[number]["id"];

/** "theme" is the accent of the theme itself. */
export const ACCENTS = ["theme", ...COLORS] as const;
export type Accent = (typeof ACCENTS)[number];
