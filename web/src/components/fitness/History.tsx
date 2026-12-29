import { useMemo, useState } from "react";
import { CheckIcon } from "@/components/icons";
import { Card, Empty, Link, Page } from "@/components/kit";
import { LineChart } from "@/components/LineChart";
import { toast } from "@/components/Toast";
import { Button, Field, inputCls } from "@/components/ui";
import { day, inline, MONTHS, MONTHS_LONG, relDate, shortDate, WEEKDAYS_LONG, weekday, ymd } from "@/lib/dates";
import { useExercises } from "@/lib/exercises";
import {
  applyChanges,
  bestOf,
  count,
  fmtMinutes,
  fmtNum,
  fmtSecs,
  fmtVolume,
  minutes,
  newestFirst,
  newRecords,
  parseNum,
  planText,
  routineChanges,
  scoreOf,
  sessionsOf,
  setCount,
  setText,
  volume,
  type Change,
} from "@/lib/fitness";
import type { Item, WorkoutSet } from "@/lib/os";
import { go } from "@/lib/route";
import { patch, remove, useItem, useItems, useSync } from "@/lib/store";
import { finished, toDraft } from "./draft";
import { big, capital } from "./Picker";
import { WorkoutRow } from "./Home";
import { Delta, ProgressCard } from "./Progress";
import { SetsEditor } from "./Sets";
import { tr, tx } from "@/lib/i18n";

const longDate = (s: string) => `${capital(WEEKDAYS_LONG[weekday(s)])} ${shortDate(s)}`;

export function Back({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="-mt-2 mb-1 inline-flex items-center text-xs text-muted hover:text-fg max-md:h-11">
      {children}
    </Link>
  );
}

function Stats({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid grid-cols-3 gap-4 border-y border-line py-4">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="num mt-1 text-lg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function History() {
  const workouts = useItems("workout");
  const loading = useSync() === "loading";
  const months = useMemo(() => Map.groupBy(newestFirst(workouts), (w) => w.day.slice(0, 7)), [workouts]);
  return (
    <div className="mx-auto max-w-3xl">
      <Back to="/fitness">Fitness</Back>
      <Page title={tx("Historial")} sub={workouts.length ? count(workouts.length, tx("entreno")) : undefined}>
        {!workouts.length && !loading && (
          <Empty action={<Button className={big} onClick={() => go("/fitness")}>{tx("Ver rutinas")}</Button>}>{tx("Aquí quedan tus entrenos terminados, por mes.")}</Empty>
        )}
        {[...months].map(([m, list]) => (
          <section key={m}>
            <div className="flex items-baseline justify-between border-b border-line pb-2">
              <h2 className="text-sm font-medium">
                {capital(MONTHS_LONG[+m.slice(5) - 1])} <span className="num text-muted">{m.slice(0, 4)}</span>
              </h2>
              <span className="num text-xs text-muted">
                {count(list.length, tx("entreno"))}, {fmtVolume(list.reduce((n, w) => n + volume(w), 0))}
              </span>
            </div>
            <ul>
              {list.map((w) => (
                <WorkoutRow key={w.id} w={w} />
              ))}
            </ul>
          </section>
        ))}
      </Page>
    </div>
  );
}

function Gone({ children }: { children: string }) {
  if (useSync() === "loading") return null;
  return <Empty action={<Button className={big} onClick={() => go("/fitness/historial")}>{tx("Ver historial")}</Button>}>{children}</Empty>;
}
const useWorkout = (id: string | undefined) => useItem("workout", id);

function Records({ w }: { w: Item<"workout"> }) {
  const { find } = useExercises();
  const workouts = useItems("workout");
  const records = newRecords(w, workouts, (ex) => find(ex).type);
  if (!records.length) return null;
  return (
    <section>
      <h2 className="text-sm font-medium">{records.length === 1 ? tx("1 récord nuevo") : tx("{0} récords nuevos", records.length)}</h2>
      <ul className="mt-2 border-t border-line">
        {records.map((r) => (
          <li key={r.ex + r.label} className="flex items-center justify-between gap-4 border-b border-line py-2.5 text-sm last:border-0">
            <span className="min-w-0">
              {find(r.ex).name}
              <span className="block text-xs text-muted">{r.label}</span>
            </span>
            <span className="num shrink-0 text-up">{r.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Shown right after finishing. Everything is computed from the saved workout, so it can be opened again. */
export function Summary({ id }: { id: string | undefined }) {
  const w = useWorkout(id);
  if (!w) return <Gone>{tx("Este entreno ya no existe.")}</Gone>;
  return (
    <div className="mx-auto max-w-xl">
      <Page title={tx("Entreno guardado")} sub={`${w.name}, ${inline(relDate(w.day))}`}>
        <Stats items={[[tx("Duración"), fmtMinutes(minutes(w))], [tx("Series"), String(setCount(w))], [tx("Volumen"), fmtVolume(volume(w))]]} />
        <Records w={w} />
        <ProgressCard id={w.routine} />
        <UpdateRoutine w={w} />
        <div className="flex gap-2">
          <Button variant="ghost" className={big} onClick={() => go(`/fitness/historial/${w.id}`)}>
            {tx("Ver detalle")}
          </Button>
          <Button className={`flex-1 ${big}`} onClick={() => go("/fitness", true)}>
            {tx("Listo")}
          </Button>
        </div>
      </Page>
    </div>
  );
}

function UpdateRoutine({ w }: { w: Item<"workout"> }) {
  const { find } = useExercises();
  const routine = useItem("routine", w.routine);
  const [flipped, setFlipped] = useState<string[]>([]);
  if (!routine) return null;
  const changes = routineChanges(routine, w).map((c, i) => ({ ...c, key: `${c.at}:${i}` }));
  if (!changes.length) return null;
  // Doing fewer sets is often just a short day, so those start off.
  const isOn = (c: (typeof changes)[number]) => (!c.old || c.next.sets >= c.old.sets) !== flipped.includes(c.key);
  const chosen = changes.filter(isOn);
  return (
    <section>
      <h2 className="text-sm font-medium">{tx("Hiciste cambios a")} {routine.name}</h2>
      <ul className="mt-2 border-t border-line">
        {changes.map((c) => {
          const on = isOn(c);
          return (
            <li key={c.key} className="border-b border-line">
              <button
                role="checkbox"
                aria-checked={on}
                onClick={() => setFlipped((f) => (f.includes(c.key) ? f.filter((k) => k !== c.key) : [...f, c.key]))}
                className="flex min-h-14 w-full items-center gap-3 py-2 text-left text-sm"
              >
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${on ? "border-accent bg-accent text-on-accent" : "border-line-strong text-transparent"}`}>
                  <CheckIcon size={14} />
                </span>
                <span className="min-w-0">
                  {find(c.next.ex).name}
                  <span className="num block text-xs text-muted">{changeText(c)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Button
        variant="ghost"
        className={`mt-3 ${big}`}
        disabled={!chosen.length}
        onClick={() => {
          const old = routine.exercises;
          patch("routine", routine.id, { exercises: applyChanges(routine, chosen) });
          toast(tx("Rutina actualizada"), () => patch("routine", routine.id, { exercises: old }));
        }}
      >
        {tx("Actualizar rutina")}
      </Button>
    </section>
  );
}

function changeText({ old, set, next }: Change) {
  if (!old) return tx("Se agrega: {0}", planText(next));
  if (set.kg) return old.kg ? `${fmtNum(old.kg)} → ${fmtNum(set.kg)} kg` : tx("Sin peso → {0} kg", fmtNum(set.kg));
  return `${old.sets} → ${count(next.sets, tx("serie"))}`;
}

function SetList({ sets, type }: { sets: WorkoutSet[]; type: Parameters<typeof setText>[1] }) {
  return (
    <ol className="num mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {sets.map((s, i) => (
        <li key={i} className={s.warmup ? "text-faint" : ""}>
          {setText(s, type)}
          {s.warmup && <span className="ml-1 text-xs text-(--c-amber)" title={tx("Calentamiento")}>C</span>}
        </li>
      ))}
    </ol>
  );
}

export function WorkoutDetail({ id }: { id: string }) {
  const w = useWorkout(id);
  const { find } = useExercises();
  const [editing, setEditing] = useState(false);
  if (!w) return <Gone>{tx("Este entreno ya no existe.")}</Gone>;
  if (editing) return <EditWorkout w={w} onClose={() => setEditing(false)} />;
  return (
    <div className="mx-auto max-w-6xl">
      <Back to="/fitness/historial">{tx("Historial")}</Back>
      <Page
        title={w.name}
        sub={longDate(w.day)}
        actions={
          <>
            <Button variant="ghost" className={big} onClick={() => setEditing(true)}>
              {tx("Editar")}
            </Button>
            <Button
              variant="danger"
              className={big}
              onClick={() => {
                toast(tx("Entreno borrado"), remove("workout", w.id));
                go("/fitness/historial", true);
              }}
            >
              {tx("Borrar")}
            </Button>
          </>
        }
      >
        <div className="gap-10 space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:space-y-0">
          <div className="space-y-6 lg:order-last">
            <Stats items={[[tx("Duración"), fmtMinutes(minutes(w))], [tx("Series"), String(setCount(w))], [tx("Volumen"), fmtVolume(volume(w))]]} />
            <Records w={w} />
            {w.note && <p className="text-sm text-muted">{w.note}</p>}
          </div>
          <ul className="border-t border-line">
            {w.exercises.map((x, i) => {
              const e = find(x.ex);
              return (
                <li key={i} className="border-b border-line py-3">
                  <Link to={`/fitness/ejercicio/${x.ex}`} className="text-sm font-medium hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">
                    {e.name}
                  </Link>
                  <SetList sets={x.sets} type={e.type} />
                  {x.note && <p className="mt-1.5 text-xs text-muted">{x.note}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      </Page>
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

function EditWorkout({ w, onClose }: { w: Item<"workout">; onClose: () => void }) {
  const { find } = useExercises();
  const at = new Date(w.start);
  const [name, setName] = useState(w.name);
  const [date, setDate] = useState(w.day);
  const [time, setTime] = useState(`${pad(at.getHours())}:${pad(at.getMinutes())}`);
  const [mins, setMins] = useState(String(minutes(w)));
  const [note, setNote] = useState(w.note ?? "");
  const [list, setList] = useState(() => toDraft(w, find));
  const { exercises, left } = finished(list, find, () => undefined);

  const save = () => {
    const [h, m] = time.split(":").map(Number);
    const start = day(date);
    start.setHours(h || 0, m || 0);
    const end = new Date(+start + (parseNum(mins) ?? 0) * 60_000);
    patch("workout", w.id, { name: name.trim() || w.name, day: ymd(start), start: start.toISOString(), end: end.toISOString(), note: note.trim() || null, exercises });
    toast(tx("Entreno guardado"));
    onClose();
  };
  return (
    <div className="mx-auto max-w-3xl">
      <Page title={tx("Editar entreno")}>
        <div className="grid grid-cols-6 gap-3">
          <div className="col-span-4 md:col-span-2">
            <Field label={tx("Nombre")}>
              <input className={`${inputCls} h-11 md:h-9`} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          </div>
          <div className="col-span-2 md:order-last md:col-span-1">
            <Field label="Min">
              <input inputMode="numeric" className={`${inputCls} num h-11 !px-1 text-center md:h-9`} value={mins} onChange={(e) => setMins(e.target.value.replace(/\D/g, ""))} />
            </Field>
          </div>
          <div className="col-span-3 md:col-span-2">
            <Field label={tx("Día")}>
              <input type="date" required className={`${inputCls} h-11 md:h-9`} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            </Field>
          </div>
          <div className="col-span-3 md:col-span-1">
            <Field label={tx("Hora")}>
              <input type="time" className={`${inputCls} h-11 !px-2 md:h-9`} value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
        </div>
        <SetsEditor exercises={list} onChange={setList} />
        <textarea aria-label={tx("Nota del entreno")} placeholder={tx("Nota del entreno")} rows={2} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
        {left > 0 && <p className="text-xs text-muted">{left === 1 ? tx("1 serie está incompleta y no se guardará.") : tx("{0} series están incompletas y no se guardarán.", left)}</p>}
        <div className="flex gap-2">
          <Button variant="ghost" className={big} onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button className={`flex-1 md:flex-none ${big}`} onClick={save} disabled={!exercises.length}>
            {tx("Guardar cambios")}
          </Button>
        </div>
      </Page>
    </div>
  );
}

export function ExercisePage({ id }: { id: string }) {
  const { find } = useExercises();
  const workouts = useItems("workout");
  const loading = useSync() === "loading";
  const e = find(id);
  const sessions = useMemo(() => sessionsOf(workouts, id), [workouts, id]);
  const best = useMemo(() => bestOf(sessions.flatMap((s) => s.sets)), [sessions]);
  const weight = e.type === "weight";
  const fmt = (v: number) => (weight ? `${fmtNum(v, 1)} kg` : e.type === "time" ? fmtSecs(Math.round(v)) : fmtNum(v, 0));
  const points = sessions
    .map((s) => ({ t: Date.parse(s.start), v: scoreOf(s.sets, e.type), s }))
    .filter((p) => p.v > 0)
    .reverse();
  const stats: [string, string][] = weight
    ? [
        [tx("Mejor serie"), best.set ? setText(best.set, e.type) : "-"],
        [tx("1RM estimado"), best.e1rm ? `${fmtNum(best.e1rm, 1)} kg` : "-"],
        [tx("Peso máximo"), best.kg ? `${fmtNum(best.kg)} kg` : "-"],
      ]
    : [
        [tx("Mejor serie"), best.set ? setText(best.set, e.type) : "-"],
        [tx("Sesiones"), String(sessions.length)],
        [tx("Última vez"), sessions[0] ? relDate(sessions[0].day) : "-"],
      ];
  const date = (t: number) => `${new Date(t).getDate()} ${MONTHS[new Date(t).getMonth()]}`;

  return (
    <div className="mx-auto max-w-6xl">
      <button onClick={() => history.back()} className="-mt-2 mb-1 text-xs text-muted hover:text-fg max-md:h-11">
        {tx("Volver")}
      </button>
      <Page title={e.name} sub={capital(tr(e.muscle))}>
        {!sessions.length ? (
          !loading && <Empty>{tx("Cuando hagas este ejercicio verás aquí tu mejor serie, tu progreso y cada sesión.")}</Empty>
        ) : (
          <>
            <Stats items={stats} />
            <div className="gap-10 space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:space-y-0">
              <div className="space-y-6">
                {points.length > 1 && (
                  <Card title={weight ? tx("1RM estimado") : e.type === "time" ? tx("Mayor tiempo por sesión") : tx("Más repeticiones por sesión")} action={<Delta value={(points.at(-1)!.v / points[0].v - 1) * 100} />}>
                    <LineChart
                      points={points}
                      height={220}
                      formatAxis={(v) => (weight ? fmtNum(v, 1) : fmt(v))}
                      formatTime={date}
                      label={tx("Progreso de {0}: de {1} a {2}", e.name, fmt(points[0].v), fmt(points.at(-1)!.v))}
                      tooltip={(i) => (
                        <>
                          <span className="num">{fmt(points[i].v)}</span>
                          <span className="ml-2 text-muted">{shortDate(points[i].s.day)}</span>
                        </>
                      )}
                    />
                  </Card>
                )}
                {best.repsAt.size > 0 && weight && (
                  <section>
                    <h2 className="text-sm font-medium">{tx("Más repeticiones por peso")}</h2>
                    <ul className="num mt-2 border-t border-line text-sm">
                      {[...best.repsAt]
                        .sort((a, b) => b[0] - a[0])
                        .slice(0, 6)
                        .map(([kg, reps]) => (
                          <li key={kg} className="flex justify-between border-b border-line py-2">
                            <span className="text-muted">{fmtNum(kg)} kg</span>
                            {count(reps, "rep")}
                          </li>
                        ))}
                    </ul>
                  </section>
                )}
              </div>
              <section>
                <h2 className="text-sm font-medium">{tx("Sesiones")}</h2>
                <ul className="mt-2 border-t border-line">
                  {sessions.map((s) => (
                    <li key={s.id} className="border-b border-line">
                      <Link to={`/fitness/historial/${s.id}`} className="-mx-2 block rounded-lg px-2 py-3 hover:bg-hover">
                        <span className="text-xs text-muted">{longDate(s.day)}</span>
                        <SetList sets={s.sets} type={e.type} />
                        {s.note && <span className="mt-1 block text-xs text-muted">{s.note}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </>
        )}
      </Page>
    </div>
  );
}
