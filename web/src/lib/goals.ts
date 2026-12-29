import { daysBetween, shortDate } from "./dates";
import { lang, tx } from "./i18n";
import { useToday } from "./now";
import type { Goal, Item } from "./os";
import { netWorth, usePortfolio } from "./portfolio";
import { useMoneyHidden } from "./privacy";
import { useItems } from "./store";
import { fmtUsd } from "@/components/ui";

export interface GoalProgress {
  /** null while the portfolio of a net worth goal hasn't loaded. */
  value: number | null;
  start: number;
  target: number;
  unit: string;
  /** Share of the way from start to target, 0..1. Works for goals that go down. */
  pct: number;
  /** Where `pct` should be today to arrive on the due date; null without one. */
  expected: number | null;
  reached: boolean;
  /** One plain sentence, or null when there is nothing to say. */
  pace: string | null;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const isMoney = (unit: string) => unit === "USD" || unit === "$";

const figure = (n: number, unit: string) => (isMoney(unit) ? fmtUsd(n) : n.toLocaleString("en-US", { maximumFractionDigits: 2 }));

function singular(unit: string) {
  return unit.replace(/iones$/, "ión").replace(/s$/, "");
}

/** "19 libros", "1 libro", "$34,000.00". */
export function goalAmount(n: number, unit: string) {
  if (isMoney(unit) || !unit) return figure(n, unit);
  return `${figure(n, unit)} ${n === 1 ? singular(unit) : unit}`;
}

/** "19 de 24 libros". */
export function goalSummary(p: GoalProgress) {
  return tx("{0} de {1}", p.value === null ? "--" : figure(p.value, p.unit), goalAmount(p.target, p.unit));
}

function span(days: number) {
  const [n, one, many] =
    days < 14 ? [days, tx("día"), tx("días")] : days < 60 ? [Math.round(days / 7), tx("semana"), tx("semanas")] : [Math.round(days / 30.4), tx("mes"), tx("meses")];
  return `${n} ${n === 1 ? one : many}`;
}

function paceOf(g: Item<"goal">, p: Omit<GoalProgress, "pace">, today: string) {
  if (g.done) return tx("Lograda el {0}", shortDate(g.done));
  if (p.reached) return tx("Ya llegaste a la meta");
  if (!g.due || p.value === null) return null;
  const rest = Math.round(Math.abs(p.target - p.value) * 100) / 100;
  const missing = rest === 1 && lang === "es" ? `Te falta ${goalAmount(rest, p.unit)}` : tx("Te faltan {0}", goalAmount(rest, p.unit));
  const left = daysBetween(today, g.due);
  if (left < 0) return tx("Venció hace {0}. {1}", span(-left), missing);
  // How many days of schedule the progress is worth, against the days that have gone by.
  const total = daysBetween(g.created, g.due);
  const ahead = Math.round(p.pct * total - daysBetween(g.created, today));
  if (ahead >= 1) return tx("Vas {0} adelante", span(ahead));
  if (ahead === 0 && left > 14) return tx("Vas al día");
  return left === 0 ? tx("{0} y vence hoy", missing) : tx("{0} en {1}", missing, span(left));
}

/**
 * Progress of any goal, wherever its value comes from. The portfolio is only fetched when one of
 * `goals` tracks net worth.
 */
export function useGoalProgress(goals: Pick<Goal, "source">[]) {
  const today = useToday();
  useMoneyHidden();
  const portfolio = usePortfolio(goals.some((g) => g.source === "networth"));
  const tasks = useItems("task");
  const habits = useItems("habit");
  const hlogs = useItems("hlog");
  const workouts = useItems("workout");

  return (g: Item<"goal">): GoalProgress => {
    let { start, target } = g;
    let unit = g.unit ?? "";
    let value: number | null = start;
    if (g.source === "manual") {
      const last = Object.keys(g.log ?? {}).sort().at(-1);
      if (last) value = g.log![last];
    } else if (g.source === "project") {
      // Repeating tasks are never finished, so they would hold the goal back forever.
      const mine = tasks.filter((t) => t.project === g.ref && !t.repeat);
      start = 0;
      target = mine.length;
      value = mine.filter((t) => t.done).length;
      unit = tx("tareas");
    } else if (g.source === "habit") {
      const need = habits.find((h) => h.id === g.ref)?.target || 1;
      let count = 0;
      for (const log of hlogs) {
        const [id, year] = log.id.split(":");
        if (id !== g.ref) continue;
        for (const [k, v] of Object.entries(log)) if (k !== "id" && `${year}-${k}` >= g.created && (v as unknown as number) >= need) count++;
      }
      value = start + count;
    } else if (g.source === "workouts") {
      value = start + workouts.filter((w) => w.day >= g.created).length;
    } else {
      value = portfolio ? netWorth(portfolio) : null;
      unit = "USD";
    }

    const empty = g.source === "project" && !target;
    const reached = value !== null && !empty && (target >= start ? value >= target : value <= target);
    const pct = value === null || empty ? 0 : target === start ? Number(reached) : clamp((value - start) / (target - start));
    const total = g.due ? daysBetween(g.created, g.due) : 0;
    const expected = g.due ? (total > 0 ? clamp(daysBetween(g.created, today) / total) : 1) : null;
    const p = { value, start, target, unit, pct, expected, reached };
    return { ...p, pace: empty ? tx("El proyecto aún no tiene tareas") : paceOf(g, p, today) };
  };
}
