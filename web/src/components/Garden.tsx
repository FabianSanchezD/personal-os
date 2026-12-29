import { useEffect, useMemo, useRef, useState } from "react";
import { useNow, useToday } from "@/lib/now";
import type { Item } from "@/lib/os";
import { useItems } from "@/lib/store";
import { streakOf, type Streak } from "@/lib/streak";
import { useDark } from "@/lib/theme";
import { paint, plantX, CELL, type Tones } from "./home/scene";
import { Link } from "./kit";
import { tx } from "@/lib/i18n";

const days = (n: number) => `${n} ${n === 1 ? tx("día") : tx("días")}`;

/** Streak in words: "12 días", "12 días, en riesgo". */
export function streakText(s: Streak) {
  if (!s.count) return tx("sin racha");
  return days(s.count) + (s.misses >= 2 ? tx(", en riesgo") : s.misses === 1 ? tx(", ayer faltó") : "");
}

export function useHabits(): { habit: Item<"habit">; streak: Streak }[] {
  const habits = useItems("habit");
  const logs = useItems("hlog");
  const today = useToday();
  return useMemo(
    () => habits.filter((h) => !h.archived).map((habit) => ({ habit, streak: streakOf(habit, logs, today) })),
    [habits, logs, today],
  );
}

/** Banner where every habit is a plant that grows with its streak. */
export function Garden({ className = "" }: { className?: string }) {

  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [shown, setShown] = useState<string | null>(null);
  const touch = useRef(false);
  const list = useHabits();
  const hour = new Date(useNow()).getHours();
  const dark = useDark();
  // Only what the picture depends on, so unrelated changes don't repaint it.
  const key = JSON.stringify(list.map(({ habit: h, streak: s }) => [h.id, h.color ?? "indigo", s.count, s.count ? s.misses : 0]));

  useEffect(() => {
    const c = canvas.current!;
    const draw = () => {
      const { width, height } = c.getBoundingClientRect();
      const ctx = c.getContext("2d");
      if (!width || !height || !ctx) return;
      setWidth(width);
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.round(width * dpr);
      c.height = Math.round(height * dpr);
      ctx.scale(dpr, dpr);
      const css = getComputedStyle(document.documentElement);
      const v = (name: string) => css.getPropertyValue(name).trim();
      const tones: Tones = {
        dark,
        fg: v("--fg"),
        faint: v("--faint"),
        accent: v("--c-indigo"),
        blue: v("--c-blue"),
        green: v("--c-green"),
        amber: v("--c-amber"),
        orange: v("--c-orange"),
        pink: v("--c-pink"),
      };
      const plants = (JSON.parse(key) as [string, string, number, number][]).map(([id, color, streak, misses]) => ({ id, color: v(`--c-${color}`), streak, misses }));
      paint(ctx, width, height, hour, plants, tones);
    };
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [key, hour, dark]);

  const cells = Math.ceil(width / CELL);
  const slot = cells ? (Math.min(cells * 0.94, list.length * 40) / list.length) * CELL : 0;
  const active = list.findIndex(({ habit }) => habit.id === shown);
  const x = (i: number) => plantX(i, list.length, cells) * CELL + CELL / 2;

  return (
    <section aria-label={tx("Jardín de hábitos")} className={`relative overflow-hidden rounded-2xl border border-line bg-surface ${className}`}>
      <canvas ref={canvas} aria-hidden className="absolute inset-0 h-full w-full" />
      {!list.length && <p className="sr-only">{tx("Todavía no hay hábitos. Cada hábito que agregues será una planta.")}</p>}
      {width > 0 && (
        <ul>
          {list.map(({ habit, streak }, i) => (
            <li key={habit.id}>
              <Link
                to={`/habitos/${habit.id}`}
                aria-label={`${habit.name}: ${streakText(streak)}`}
                className="absolute bottom-0 h-[85%] rounded-lg"
                style={{ left: x(i) - slot / 2, width: slot }}
                onPointerDown={(e) => (touch.current = e.pointerType === "touch")}
                onPointerEnter={(e) => e.pointerType === "mouse" && setShown(habit.id)}
                onPointerLeave={(e) => e.pointerType === "mouse" && setShown(null)}
                onFocus={(e) => e.currentTarget.matches(":focus-visible") && !touch.current && setShown(habit.id)}
                onBlur={() => setShown(null)}
                onClick={(e) => {
                  // With a finger the first tap shows the name and the second one opens it.
                  if (touch.current && shown !== habit.id) {
                    e.preventDefault();
                    setShown(habit.id);
                  }
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {active >= 0 && (
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-2.5 max-w-[60%] truncate rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-xs whitespace-nowrap"
          style={x(active) < width / 2 ? { left: Math.max(10, x(active) - 60) } : { right: Math.max(10, width - x(active) - 60) }}
        >
          <span className="font-medium">{list[active].habit.name}</span> <span className="text-muted">{streakText(list[active].streak)}</span>
        </div>
      )}
    </section>
  );
}
