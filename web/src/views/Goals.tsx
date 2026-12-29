import { useState } from "react";
import { GoalDetail } from "@/components/goals/GoalDetail";
import { GoalForm } from "@/components/goals/GoalForm";
import { GoalActions, GoalBar } from "@/components/goals/parts";
import { Empty, Link, Page } from "@/components/kit";
import { Button } from "@/components/ui";
import { shortDate } from "@/lib/dates";
import { goalSummary, useGoalProgress } from "@/lib/goals";
import { tx } from "@/lib/i18n";
import { useRoute } from "@/lib/route";
import { useItems } from "@/lib/store";

export function Goals() {
  const goals = useItems("goal");
  const progressOf = useGoalProgress(goals);
  const [, id] = useRoute();
  const [creating, setCreating] = useState(false);

  if (id) {
    const goal = goals.find((g) => g.id === id);
    if (goal) return <GoalDetail key={id} goal={goal} progress={progressOf(goal)} />;
    return (
      <Page title={tx("Metas")}>
        <Empty action={<Link to="/metas" className="text-sm text-accent-ink">{tx("Ver todas las metas")}</Link>}>{tx("Esta meta ya no existe.")}</Empty>
      </Page>
    );
  }

  const sorted = [...goals].sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.order - b.order);
  const add = (
    <Button className="max-md:min-h-11" onClick={() => setCreating(true)}>
      {tx("Nueva meta")}
    </Button>
  );

  return (
    <Page title={tx("Metas")} actions={goals.length ? add : undefined}>
      {!goals.length && <Empty action={add}>{tx("Lo que quieres lograr, con su avance y si vas a tiempo.")}</Empty>}
      <ul className="max-w-3xl divide-y divide-line">
        {sorted.map((goal) => {
          const p = progressOf(goal);
          return (
            <li key={goal.id} className={`py-4 ${goal.done ? "opacity-70" : ""}`}>
              <Link to={`/metas/${goal.id}`} className="block space-y-1.5 rounded-lg">
                <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="text-sm font-medium">{goal.name}</span>
                  <span className="num text-sm text-muted">{goalSummary(p)}</span>
                </span>
                <GoalBar goal={goal} progress={p} />
                <span className="flex flex-wrap justify-between gap-x-4 text-xs text-muted">
                  <span>{p.pace}</span>
                  {goal.due && !goal.done && <span className="text-faint">{tx("Fecha límite")} {shortDate(goal.due)}</span>}
                </span>
              </Link>
              {!goal.done && (goal.source === "manual" || p.reached) && (
                <div className="mt-2.5">
                  <GoalActions goal={goal} progress={p} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {creating && <GoalForm onClose={() => setCreating(false)} />}
    </Page>
  );
}
