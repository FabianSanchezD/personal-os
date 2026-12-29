import { useMemo } from "react";
import { Card, Empty, Link, Page } from "@/components/kit";
import { LineChart } from "@/components/LineChart";
import { Button } from "@/components/ui";
import { MONTHS, shortDate } from "@/lib/dates";
import { useExercises } from "@/lib/exercises";
import { fmtChange, routineProgress, setText, type Progress } from "@/lib/fitness";
import { tx } from "@/lib/i18n";
import type { Item } from "@/lib/os";
import { go } from "@/lib/route";
import { useItem, useItems, useSync } from "@/lib/store";
import { startWorkout, useDraft } from "./draft";
import { Back } from "./History";
import { big } from "./Picker";

/** A change in percent, colored only when it moved. */
export function Delta({ value, className = "" }: { value: number; className?: string }) {
  const text = fmtChange(value);
  return <span className={`num ${text === "0%" ? "text-muted" : value > 0 ? "text-up" : "text-down"} ${className}`}>{text}</span>;
}

function useProgress(routine: Item<"routine">) {
  const { find } = useExercises();
  const workouts = useItems("workout");
  return useMemo(() => routineProgress(routine, workouts, (ex) => find(ex).type), [routine, workouts, find]);
}

function Chart({ name, progress }: { name: string; progress: Progress }) {
  const { points, change } = progress;
  if (change === undefined) return null;
  const date = (t: number) => `${new Date(t).getDate()} ${MONTHS[new Date(t).getMonth()]}`;
  return (
    <LineChart
      points={points}
      height={200}
      baseline={0}
      fromBaseline
      formatAxis={fmtChange}
      formatTime={date}
      label={tx("Fuerza de {0}: {1} desde el inicio", name, fmtChange(change))}
      tooltip={(i) => (
        <>
          <span className="num">{fmtChange(points[i].v)}</span>
          <span className="ml-2 text-muted">{shortDate(points[i].day)}</span>
        </>
      )}
    />
  );
}

/** Every routine with how much it improved, on the Fitness page. */
export function RoutinesProgress() {
  const routines = useItems("routine");
  if (!routines.length) return null;
  return (
    <Card title={tx("Progreso")}>
      <ul className="-my-1">
        {routines.map((r) => (
          <Row key={r.id} routine={r} />
        ))}
      </ul>
    </Card>
  );
}

function Row({ routine }: { routine: Item<"routine"> }) {
  const { change, points } = useProgress(routine);
  return (
    <li className="border-b border-line last:border-0">
      <Link to={`/fitness/progreso/${routine.id}`} className="-mx-2 flex min-h-12 items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-hover">
        <span className="min-w-0">
          <span className="block truncate text-sm">{routine.name}</span>
          <span className="block text-xs text-muted">{change === undefined ? tx("Aún sin comparar") : tx("Desde {0}", shortDate(points[0].day))}</span>
        </span>
        {change !== undefined && <Delta value={change} className="shrink-0 text-sm" />}
      </Link>
    </li>
  );
}

/** Progress of the routine just finished. */
export function ProgressCard({ id }: { id: string | undefined }) {
  const routine = useItem("routine", id);
  return routine ? <Summary routine={routine} /> : null;
}

function Summary({ routine }: { routine: Item<"routine"> }) {
  const progress = useProgress(routine);
  if (progress.change === undefined) return null;
  return (
    <Card title={tx("Progreso")} action={<Delta value={progress.change} className="text-sm" />}>
      <Chart name={routine.name} progress={progress} />
      <Link to={`/fitness/progreso/${routine.id}`} className="mt-2 inline-flex items-center text-xs text-muted hover:text-fg max-md:h-11">
        {tx("Ver progreso")}
      </Link>
    </Card>
  );
}

export function RoutineProgress({ id }: { id: string }) {
  const routine = useItem("routine", id);
  const loading = useSync() === "loading";
  if (routine) return <Detail routine={routine} />;
  if (loading) return null;
  return <Empty action={<Button onClick={() => go("/fitness")}>{tx("Ver rutinas")}</Button>}>{tx("Esta rutina ya no existe.")}</Empty>;
}

function Detail({ routine }: { routine: Item<"routine"> }) {
  const { find } = useExercises();
  const draft = useDraft();
  const progress = useProgress(routine);
  const { change, points, exercises } = progress;
  return (
    <div className="mx-auto max-w-3xl">
      <Back to="/fitness">Fitness</Back>
      <Page
        title={routine.name}
        sub={points.length ? tx("Desde {0}", shortDate(points[0].day)) : undefined}
        actions={
          <Button className={big} onClick={() => (draft ? go("/fitness/entreno") : startWorkout(routine))}>
            {draft ? tx("Continuar") : tx("Empezar")}
          </Button>
        }
      >
        <Card title={tx("Fuerza frente al inicio")} action={change !== undefined && <Delta value={change} className="text-lg" />}>
          {change === undefined ? (
            <p className="py-6 text-center text-sm text-muted">
              {points.length && exercises.some((e) => e.first) && routine.exercises.some((p) => p.base)
                ? tx("Termina esta rutina y verás aquí cuánto avanzas desde tus pesos actuales.")
                : tx("Termina esta rutina dos veces y verás aquí cuánto avanzas.")}
            </p>
          ) : (
            <Chart name={routine.name} progress={progress} />
          )}
          <p className="mt-3 text-xs text-muted">{tx("Promedio de tus ejercicios: 1RM estimado con peso, repeticiones o tiempo en los demás.")}</p>
        </Card>
        <section>
          <h2 className="text-sm font-medium">{tx("Mejor serie")}</h2>
          <ul className="mt-2 border-t border-line">
            {exercises.map((e) => {
              const { name, type } = find(e.ex);
              return (
                <li key={e.ex} className="border-b border-line">
                  <Link to={`/fitness/ejercicio/${e.ex}`} className="-mx-2 flex min-h-14 items-center justify-between gap-4 rounded-lg px-2 py-2.5 text-sm hover:bg-hover">
                    <span className="min-w-0">
                      {name}
                      <span className="num block text-xs text-muted">
                        {[e.first, e.latest].flatMap((s) => (s ? setText(s, type) : [])).join(" → ") || "-"}
                      </span>
                    </span>
                    {e.change !== undefined && <Delta value={e.change} className="shrink-0" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </Page>
    </div>
  );
}
