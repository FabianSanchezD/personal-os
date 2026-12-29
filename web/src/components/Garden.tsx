import { useEffect, useMemo, useRef, useState } from "react";
import { useNow, useToday } from "@/lib/now";
import type { Item } from "@/lib/os";
import { useItems } from "@/lib/store";
import { rescueOf, streakOf, type Streak } from "@/lib/streak";
import { useDark } from "@/lib/theme";
import { CELL, play } from "@/lib/dots";
import { paint, plantSlot, plantX, readTones } from "./home/scene";
import { Link } from "./kit";
import { tx } from "@/lib/i18n";

const days = (n: number) => `${n} ${n === 1 ? tx("día") : tx("días")}`;

/** Streak in words: "12 días", "perdió 12 días". */
export const streakText = (s: Streak, lost: number) => (lost ? tx("perdió {0}, el salvador la recupera", days(lost)) : s.count ? days(s.count) : tx("sin racha"));

/** Habits in use with their streak. `lost` is how long it was, while the streak saver can bring it back. */
export function useHabits(): { habit: Item<"habit">; streak: Streak; lost: number }[] {
  const habits = useItems("habit");
  const logs = useItems("hlog");
  const savers = useItems("saver");
  const today = useToday();
  return useMemo(() => {
    const rescue = rescueOf(habits, logs, savers, today);
    return habits
      .filter((h) => !h.archived)
      .map((habit) => ({ habit, streak: streakOf(habit, logs, savers, today), lost: rescue?.habits.find((x) => x.id === habit.id)?.count ?? 0 }));
  }, [habits, logs, savers, today]);
}

/** Banner where every habit is a plant that grows with its streak and droops while a lost one can still be saved. */
export function Garden({ className = "" }: { className?: string }) {

  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [shown, setShown] = useState<string | null>(null);
  const touch = useRef(false);
  const list = useHabits();
  const hour = new Date(useNow()).getHours();
  const dark = useDark();
  // Only what the picture depends on, so unrelated changes don't repaint it.
  const key = JSON.stringify(list.map(({ habit: h, streak: s, lost }) => [h.id, h.color ?? "indigo", lost || s.count, lost ? 1 : 0]));

  useEffect(
    () =>
      play(canvas.current!, (width, height) => {
        setWidth(width);
        const { tones, v } = readTones(dark);
        const plants = (JSON.parse(key) as [string, string, number, number][]).map(([id, color, streak, misses]) => ({ id, color: v(`--c-${color}`), streak, misses }));
        return paint(width, height, hour, plants, tones);
      }),
    [key, hour, dark],
  );

  const cells = Math.ceil(width / CELL);
  const slot = cells ? plantSlot(list.length, cells) * CELL : 0;
  const active = list.findIndex(({ habit }) => habit.id === shown);
  const x = (i: number) => plantX(i, list.length, cells) * CELL + CELL / 2;

  return (
    <section aria-label={tx("Jardín de hábitos")} className={`relative overflow-hidden rounded-2xl border border-line bg-surface ${className}`}>
      <canvas ref={canvas} aria-hidden className="absolute inset-0 h-full w-full" />
      {!list.length && <p className="sr-only">{tx("Todavía no hay hábitos. Cada hábito que agregues será una planta.")}</p>}
      {width > 0 && (
        <ul>
          {list.map(({ habit, streak, lost }, i) => (
            <li key={habit.id}>
              <Link
                to={`/habitos/${habit.id}`}
                aria-label={`${habit.name}: ${streakText(streak, lost)}`}
                className="absolute bottom-0 h-[85%] rounded-lg"
                style={{ left: x(i) - slot / 2, width: slot }}
                onPointerDown={(e) => (touch.current = e.pointerType === "touch")}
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
          <span className="font-medium">{list[active].habit.name}</span> <span className="text-muted">{streakText(list[active].streak, list[active].lost)}</span>
        </div>
      )}
    </section>
  );
}
