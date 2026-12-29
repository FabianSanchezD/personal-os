import { useState } from "react";
import type { GoalProgress } from "@/lib/goals";
import { useToday } from "@/lib/now";
import { colorVar, type Item } from "@/lib/os";
import { patch } from "@/lib/store";
import { Progress } from "../kit";
import { toast } from "../Toast";
import { Button } from "../ui";
import { NumberModal } from "./NumberModal";
import { tx } from "@/lib/i18n";

/** Progress in the goal's color, with a tick where it should be today. */
export function GoalBar({ goal, progress }: { goal: Item<"goal">; progress: GoalProgress }) {
  const tick = goal.done || progress.reached ? null : progress.expected;
  return (
    <div className="relative py-1">
      <Progress value={progress.pct} color={colorVar(goal.color)} />
      {tick !== null && (
        <span
          role="img"
          aria-label={tx("Hoy deberías ir en {0}%", Math.round(tick * 100))}
          title={tx("Hoy deberías ir en {0}%", Math.round(tick * 100))}
          className="absolute top-0 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-fg"
          style={{ left: `${tick * 100}%` }}
        />
      )}
    </div>
  );
}

/** One-tap logging for manual goals, and marking a reached one as done. */
export function GoalActions({ goal, progress }: { goal: Item<"goal">; progress: GoalProgress }) {
  const today = useToday();
  const [asking, setAsking] = useState(false);
  if (goal.done) return null;
  const { value, start, target, unit, reached } = progress;
  const manual = goal.source === "manual";
  const countable = manual && target > start && target - start <= 1000 && unit !== "USD" && unit !== "$" && Number.isInteger(value);

  // Reaching the target is recorded here, once, by the reading that caused it.
  const log = (n: number) => {
    const done = target >= start ? n >= target : n <= target;
    const before = goal.log;
    patch("goal", goal.id, { log: { ...before, [today]: n }, ...(done ? { done: today } : {}) });
    toast(done ? tx("Meta lograda") : tx("Registrado"), () => patch("goal", goal.id, { log: before ?? null, done: null }));
  };

  if (!manual && !reached) return null;
  return (
    <div className="flex flex-wrap gap-2 max-md:[&_button]:min-h-11 max-md:[&_button]:min-w-11">
      {countable && (
        <Button variant="ghost" className="num" onClick={() => log(value! + 1)} aria-label={tx("Sumar 1 a {0}", goal.name)}>
          +1
        </Button>
      )}
      {manual && (
        <Button variant="ghost" onClick={() => setAsking(true)} aria-label={tx("Registrar valor de {0}", goal.name)}>
          {tx("Registrar")}
        </Button>
      )}
      {reached && (
        <Button
          onClick={() => {
            patch("goal", goal.id, { done: today });
            toast(tx("Meta lograda"), () => patch("goal", goal.id, { done: null }));
          }}
        >
          {tx("Marcar como lograda")}
        </Button>
      )}
      {asking && (
        <NumberModal title={goal.name} label={unit ? tx("Valor de hoy ({0})", unit) : tx("Valor de hoy")} initial={value} onClose={() => setAsking(false)} onSave={log} />
      )}
    </div>
  );
}
