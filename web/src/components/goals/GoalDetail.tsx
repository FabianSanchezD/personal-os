import { useState } from "react";
import { day, shortDate } from "@/lib/dates";
import { goalAmount, goalSummary, type GoalProgress } from "@/lib/goals";
import type { Item } from "@/lib/os";
import { go } from "@/lib/route";
import { patch, remove } from "@/lib/store";
import { Link, Page } from "../kit";
import { LineChart } from "../LineChart";
import { toast } from "../Toast";
import { Button } from "../ui";
import { GoalForm } from "./GoalForm";
import { GoalActions, GoalBar } from "./parts";
import { locale, tx } from "@/lib/i18n";

function History({ goal, progress }: { goal: Item<"goal">; progress: GoalProgress }) {
  const days = Object.keys(goal.log ?? {}).sort();
  if (!days.length) return <p className="text-sm text-muted">{tx("Cada valor que registres aparece aquí.")}</p>;
  const points = days.map((d) => ({ t: +day(d), v: goal.log![d] }));
  if (days[0] > goal.created) points.unshift({ t: +day(goal.created), v: goal.start });
  const date = (t: number) => new Date(t).toLocaleDateString(locale, { day: "numeric", month: "short" });
  return (
    <LineChart
      points={points}
      baseline={progress.target}
      baselineLabel={tx("Meta {0}", goalAmount(progress.target, progress.unit))}
      label={tx("Historial de {0}", goal.name)}
      formatAxis={(v) => v.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 })}
      formatTime={date}
      tooltip={(i) => (
        <>
          <div className="num text-fg">{goalAmount(points[i].v, progress.unit)}</div>
          <div className="text-faint">{date(points[i].t)}</div>
        </>
      )}
    />
  );
}

export function GoalDetail({ goal, progress }: { goal: Item<"goal">; progress: GoalProgress }) {
  const [editing, setEditing] = useState(false);
  return (
    <Page
      title={goal.name}
      sub={
        <Link to="/metas" className="inline-block py-2 hover:text-fg max-md:py-3">
          {tx("← Metas")}
        </Link>
      }
      actions={
        <div className="flex gap-2 max-md:[&_button]:min-h-11">
          <Button variant="ghost" onClick={() => setEditing(true)}>
            {tx("Editar")}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              const undo = remove("goal", goal.id);
              go("/metas", true);
              toast(tx("Meta borrada"), undo);
            }}
          >
            {tx("Borrar")}
          </Button>
        </div>
      }
    >
      <div className="max-w-3xl space-y-8">
        <section className="space-y-3">
          <div className="num text-3xl tracking-tight">{goalSummary(progress)}</div>
          <GoalBar goal={goal} progress={progress} />
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-muted">
            <span>{progress.pace}</span>
            {goal.due && <span>{tx("Fecha límite")} {shortDate(goal.due)}</span>}
          </div>
          <GoalActions goal={goal} progress={progress} />
          {goal.done && (
            <Button variant="ghost" className="max-md:min-h-11" onClick={() => patch("goal", goal.id, { done: null })}>
              {tx("Marcar como no lograda")}
            </Button>
          )}
        </section>

        {goal.why && (
          <section>
            <h2 className="mb-1 text-sm font-medium">{tx("Por qué")}</h2>
            <p className="text-sm whitespace-pre-wrap text-muted">{goal.why}</p>
          </section>
        )}

        {goal.source === "manual" && (
          <section>
            <h2 className="mb-3 text-sm font-medium">{tx("Historial")}</h2>
            <History goal={goal} progress={progress} />
          </section>
        )}
      </div>
      {editing && <GoalForm goal={goal} onClose={() => setEditing(false)} />}
    </Page>
  );
}
