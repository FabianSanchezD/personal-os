import { useMemo } from "react";
import { Bars, Link, Progress } from "@/components/kit";
import { addDays, daysBetween, relDate, shortDate } from "@/lib/dates";
import { goalSummary, useGoalProgress } from "@/lib/goals";
import { colorVar } from "@/lib/os";
import { useItems } from "@/lib/store";
import { dayScore } from "@/lib/streak";
import { tasksDone } from "@/lib/tasks";
import { inDays, lastMonths, monthName, upcoming } from "./data";
import { Block } from "./parts";
import { tx } from "@/lib/i18n";

/** Four figures of the month against the five before it. Hidden until there is something to compare. */
export function Months({ today }: { today: string }) {
  const days = useItems("day");
  const habits = useItems("habit");
  const logs = useItems("hlog");
  const workouts = useItems("workout");
  const study = useItems("slog");

  const cards = useMemo(() => {
    const months = lastMonths(today);
    const per = (add: (put: (date: string, n: number) => void) => void) => {
      const sums = months.map(() => 0);
      add((date, n) => {
        const i = months.indexOf(date.slice(0, 7));
        if (i >= 0) sums[i] += n;
      });
      return sums;
    };
    const scored = months.map(() => 0);
    const score = per((put) => {
      for (let d = `${months[0]}-01`; d <= today; d = addDays(d, 1)) {
        const s = dayScore(habits, logs, d);
        // Today isn't over, so it only counts when it is the first day of the month or already complete.
        if (s === null || (d === today && s < 1 && !d.endsWith("-01"))) continue;
        scored[months.indexOf(d.slice(0, 7))]++;
        put(d, s);
      }
    }).map((v, i) => (scored[i] ? Math.round((v / scored[i]) * 100) : 0));
    const minutes = per((put) =>
      study.forEach((l) => {
        const year = l.id.split(":")[1];
        for (const [k, v] of Object.entries(l)) if (k !== "id") put(`${year}-${k}`, v as unknown as number);
      }),
    );
    const last = monthName(months[4]);
    return [
      { label: tx("Tareas hechas"), to: "/tareas", color: "indigo" as const, values: per((put) => days.forEach((d) => put(d.id, tasksDone(d)))), unit: "", diff: "", last },
      { label: tx("Consistencia de hábitos"), to: "/habitos", color: "green" as const, values: score, unit: "%", diff: tx(" puntos"), last },
      { label: tx("Entrenos"), to: "/fitness", color: "orange" as const, values: per((put) => workouts.forEach((w) => put(w.day, 1))), unit: "", diff: "", last },
      { label: tx("Horas de aprendizaje"), to: "/aprendizaje", color: "teal" as const, values: minutes.map((m) => Math.round(m / 6) / 10), unit: " h", diff: " h", last },
    ];
  }, [today, days, habits, logs, workouts, study]);

  if (cards.every((c) => c.values.every((v) => !v))) return null;
  return (
    <section aria-label={tx("Este mes")} className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
      {cards.map((c) => {
        const now = c.values[5];
        const change = Math.round((now - c.values[4]) * 10) / 10;
        return (
          <Link key={c.label} to={c.to} className="bg-surface p-4 -outline-offset-2 hover:bg-surface-2">
            <div className="text-xs text-muted">{c.label}</div>
            <div className="mt-1.5 text-2xl font-medium tracking-tight tabular-nums">
              {now}
              {c.unit}
            </div>
            <div className="mt-0.5 mb-3 text-xs text-muted">{change ? tx("{0}{1}{2} contra {3}", change > 0 ? "+" : "−", Math.abs(change), c.diff, c.last) : tx("Igual que en {0}", c.last)}</div>
            <Bars values={c.values} color={colorVar(c.color)} label={tx("Últimos seis meses: {0}", c.values.join(", "))} />
          </Link>
        );
      })}
    </section>
  );
}

export function GoalsNext({ today }: { today: string }) {
  const goals = useItems("goal").filter((g) => !g.done);
  const progress = useGoalProgress(goals);
  const next = goals.toSorted((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9")).slice(0, 3);
  if (!next.length) return null;
  return (
    <Block title={tx("Metas")} to="/metas">
      <ul className="divide-y divide-line border-y border-line">
        {next.map((g) => {
          const p = progress(g);
          return (
            <li key={g.id}>
              <Link to={`/metas/${g.id}`} className="block py-3 hover:bg-hover">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm">{g.name}</span>
                  {g.due && (
                    <span className={`shrink-0 text-xs ${g.due < today ? "text-down" : "text-muted"}`}>
                      {g.due < today ? tx("Venció el {0}", shortDate(g.due)) : daysBetween(today, g.due) < 31 ? inDays(daysBetween(today, g.due)) : relDate(g.due)}
                    </span>
                  )}
                </div>
                <Progress value={p.pct} color={colorVar(g.color)} className="my-2" />
                <div className="flex justify-between gap-3 text-xs text-muted">
                  <span className="truncate">{goalSummary(p)}</span>
                  <span className="num">{Math.round(p.pct * 100)}%</span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

export function CountdownsNext({ today }: { today: string }) {
  const next = upcoming(useItems("countdown"), today).slice(0, 4);
  if (!next.length) return null;
  return (
    <Block title={tx("Cuentas regresivas")} to="/cuentas">
      <ul className="divide-y divide-line border-y border-line">
        {next.map((c) => (
          <li key={c.id} className="flex items-center gap-4 py-2.5">
            <span className="num w-10 shrink-0 text-right text-xl" style={{ color: colorVar(c.color) }}>
              {c.left}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{c.title}</span>
              <span className="block text-xs text-muted">
                {c.left === 1 ? tx("día") : tx("días")}, {shortDate(c.date)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}
