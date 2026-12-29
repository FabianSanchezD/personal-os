/** Achievement marks in the same pixel language as the monogram: one shape per type. */
const SHAPES = {
  streak: ["....1....", "...11....", "...111...", "..1111.1.", ".11111111", ".111.1111", ".11...111", ".11...11.", "..11111.."],
  goal: ["..11111..", ".1.....1.", "1..111..1", "1.1...1.1", "1.1.1.1.1", "1.1...1.1", "1..111..1", ".1.....1.", "..11111.."],
  learn: [".........", "111...111", "1..1.1..1", "1...1...1", "1...1...1", "1...1...1", "111.1.111", "...111...", "........."],
  workout: [".........", ".1.....1.", "11.....11", "11.....11", "111111111", "11.....11", "11.....11", ".1.....1.", "........."],
};

export type BadgeType = keyof typeof SHAPES;

export function Badge({ type, color, size = 27 }: { type: BadgeType; color: string; size?: number }) {
  const d = SHAPES[type].flatMap((row, y) => [...row].map((c, x) => (c === "1" ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg width={size} height={size} viewBox="0 0 9 9" shapeRendering="crispEdges" className="shrink-0" aria-hidden>
      <path d={d} fill={color} />
    </svg>
  );
}
