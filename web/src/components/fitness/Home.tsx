import { useMemo, useState } from "react";
import { MoreIcon, PlusIcon } from "@/components/icons";
import { Card, Empty, Link, Page, pixel } from "@/components/kit";
import { toast } from "@/components/Toast";
import { Button, Modal } from "@/components/ui";
import { addDays, relDate, shortDate, startOfWeek, WEEKDAYS } from "@/lib/dates";
import { useExercises } from "@/lib/exercises";
import { count, fmtMinutes, fmtNum, fmtVolume, minutes, newestFirst, setCount, volume } from "@/lib/fitness";
import { useToday } from "@/lib/now";
import { colorVar, type Item } from "@/lib/os";
import { go } from "@/lib/route";
import { create, getItems, nextOrder, remove, useItems, useSync } from "@/lib/store";
import { Elapsed } from "./Active";
import { setDraft, startWorkout, useDraft } from "./draft";
import { big, iconBtn, Picker } from "./Picker";
import { RoutinesProgress } from "./Progress";
import { MenuItem } from "./Sets";
import { tx } from "@/lib/i18n";

type RoutineItem = Item<"routine">;

export function FitnessHome() {
  const draft = useDraft();
  const routines = useItems("routine");
  const workouts = useItems("workout");
  const loading = useSync() === "loading";
  const today = useToday();
  const { find } = useExercises();
  const [menu, setMenu] = useState<RoutineItem | null>(null);
  const [picking, setPicking] = useState(false);
  /** What he asked to start while another workout is in progress. */
  const [pending, setPending] = useState<{ routine?: RoutineItem } | null>(null);

  const recent = useMemo(() => newestFirst(workouts), [workouts]);
  const lastDone = useMemo(() => {
    const m = new Map<string, string>();
    for (const w of recent) if (w.routine && !m.has(w.routine)) m.set(w.routine, w.day);
    return m;
  }, [recent]);
  const week = recent.filter((w) => w.day >= startOfWeek(today));

  const start = (routine?: RoutineItem) => (draft ? setPending({ routine }) : startWorkout(routine));

  return (
    <Page
      title="Fitness"
      actions={
        <Button variant="ghost" className={big} onClick={() => setPicking(true)}>
          {tx("Ejercicios")}
        </Button>
      }
    >
      {draft && (
        <Link to="/fitness/entreno" className="flex min-h-16 items-center gap-4 rounded-2xl border border-accent bg-surface px-4 py-3 hover:bg-hover">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{draft.name}</span>
            <span className="num text-xs text-muted">
              <Elapsed start={draft.start} />
            </span>
          </span>
          <span className="rounded-lg bg-fg px-4 py-2.5 text-sm font-medium text-bg">{tx("Continuar")}</span>
        </Link>
      )}

      <div className="gap-8 space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:space-y-0">
        <div className="space-y-6">
          <section>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">{tx("Rutinas")}</h2>
              <div className="flex">
                <Link to="/fitness/pegar" className="flex items-center px-3 text-xs text-muted hover:text-fg max-md:h-11 md:h-8">
                  {tx("Pegar rutina")}
                </Link>
                <Link to="/fitness/rutina/nueva" className="-mr-2 flex items-center gap-1 px-2 text-xs text-muted hover:text-fg max-md:h-11 md:h-8">
                  <PlusIcon size={14} />
                  {tx("Nueva")}
                </Link>
              </div>
            </div>
            <ul className="mt-1 border-t border-line">
              {routines.map((r) => (
                <li key={r.id} className="flex items-center border-b border-line">
                  <button onClick={() => start(r)} className="-ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-hover">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: colorVar(r.color) }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-sm font-medium">{r.name}</span>
                        <span className="shrink-0 text-xs text-faint">{lastDone.has(r.id) ? relDate(lastDone.get(r.id)!) : tx("Sin hacer")}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted">{r.exercises.map((e) => find(e.ex).name).join(", ")}</span>
                    </span>
                    <span className="shrink-0 rounded-lg border border-line-strong px-3 py-2 text-xs font-medium">{tx("Empezar")}</span>
                  </button>
                  <button className={`${iconBtn} -mr-2`} aria-label={tx("Opciones de {0}", r.name)} onClick={() => setMenu(r)}>
                    <MoreIcon />
                  </button>
                </li>
              ))}
            </ul>
            {!routines.length && !loading && (
              <Empty
                action={
                  <Button className={big} onClick={() => go("/fitness/pegar")}>
                    {tx("Pegar mis rutinas")}
                  </Button>
                }
              >
                {tx("Aquí van tus rutinas, listas para empezar con un toque. Pégalas como texto o crea una nueva.")}
              </Empty>
            )}
            <Button variant="ghost" className="mt-4 h-11 w-full !text-sm" onClick={() => start()}>
              {tx("Entreno libre")}
            </Button>
          </section>
        </div>

        <div className="space-y-6">
          <RoutinesProgress />
          <Card title={tx("Esta semana")}>
            <dl className="grid grid-cols-[1fr_1fr_1.6fr] gap-3">
              {[
                [tx("Entrenos"), String(week.length)],
                [tx("Series"), fmtNum(week.reduce((n, w) => n + setCount(w), 0))],
                [tx("Volumen"), fmtVolume(week.reduce((n, w) => n + volume(w), 0))],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="num mt-1 text-lg">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Frequency workouts={workouts} today={today} />
          {recent.length > 0 && (
            <section>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium">{tx("Últimos entrenos")}</h2>
                <Link to="/fitness/historial" className="-mr-2 flex items-center px-2 text-xs text-muted hover:text-fg max-md:h-11 md:h-8">
                  {tx("Ver historial")}
                </Link>
              </div>
              <ul className="mt-1 border-t border-line">
                {recent.slice(0, 5).map((w) => (
                  <WorkoutRow key={w.id} w={w} />
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {menu && (
        <Modal open onClose={() => setMenu(null)} title={menu.name}>
          <div className="-mx-2 flex flex-col text-sm">
            <MenuItem onClick={() => go(`/fitness/progreso/${menu.id}`)}>{tx("Ver progreso")}</MenuItem>
            <MenuItem onClick={() => go(`/fitness/rutina/${menu.id}`)}>{tx("Editar")}</MenuItem>
            <MenuItem
              onClick={() => {
                const { id: _, ...data } = menu;
                const id = create("routine", { ...data, name: tx("{0} (copia)", menu.name), order: nextOrder(getItems("routine")) });
                toast(tx("Rutina duplicada"), () => remove("routine", id));
                setMenu(null);
              }}
            >
              {tx("Duplicar")}
            </MenuItem>
            <MenuItem
              danger
              onClick={() => {
                toast(tx("Rutina borrada"), remove("routine", menu.id));
                setMenu(null);
              }}
            >
              {tx("Borrar")}
            </MenuItem>
          </div>
        </Modal>
      )}
      {picking && <Picker title={tx("Ejercicios")} onClose={() => setPicking(false)} onPick={([id]) => go(`/fitness/ejercicio/${id}`)} />}
      {pending && draft && (
        <Modal open onClose={() => setPending(null)} title={tx("Ya tienes un entreno en curso")}>
          <p className="text-sm text-muted">{tx("Puedes seguir con")} {draft.name} {tx("o descartarlo y empezar")} {pending.routine?.name ?? tx("uno libre")}.</p>
          <div className="mt-5 flex gap-2">
            <Button
              variant="danger"
              className="h-11 flex-1 !text-sm"
              onClick={() => {
                startWorkout(pending.routine);
                toast(tx("Entreno anterior descartado"), () => setDraft(draft));
              }}
            >
              {tx("Descartar y empezar")}
            </Button>
            <Button className="h-11 flex-1 !text-sm" onClick={() => go("/fitness/entreno")}>
              {tx("Continuar")}
            </Button>
          </div>
        </Modal>
      )}
    </Page>
  );
}

export function WorkoutRow({ w }: { w: Item<"workout"> }) {
  const v = volume(w);
  return (
    <li className="border-b border-line last:border-0">
      <Link to={`/fitness/historial/${w.id}`} className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 hover:bg-hover">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{w.name}</span>
          <span className="text-xs text-muted">
            {relDate(w.day)}, {fmtMinutes(minutes(w))}
          </span>
        </span>
        <span className="num shrink-0 text-right text-xs text-muted">
          <span className="block text-fg">{count(setCount(w), tx("serie"))}</span>
          {v > 0 && fmtVolume(v)}
        </span>
      </Link>
    </li>
  );
}

const WEEKS = 12;

/** Twelve weeks side by side, a square per day. */
function Frequency({ workouts, today }: { workouts: Item<"workout">[]; today: string }) {
  const first = addDays(startOfWeek(today), -7 * (WEEKS - 1));
  const days = new Map<string, number>();
  for (const w of workouts) if (w.day >= first && w.day <= today) days.set(w.day, (days.get(w.day) ?? 0) + 1);
  const total = [...days.values()].reduce((a, b) => a + b, 0);
  return (
    <Card title={tx("Últimas 12 semanas")} action={total > 0 ? tx("{0} por semana", fmtNum(total / WEEKS, 1)) : undefined}>
      <div className="grid grid-cols-[1rem_repeat(12,minmax(0,1fr))] gap-1" role="img" aria-label={tx("{0} en 12 semanas", count(total, tx("entreno")))}>
        {WEEKDAYS.map((label, d) => [
          <span key={`l${d}`} className="self-center text-[11px] leading-none text-faint">
            {d % 2 ? "" : label}
          </span>,
          ...Array.from({ length: WEEKS }, (_, w) => {
            const day = addDays(first, w * 7 + d);
            const n = days.get(day) ?? 0;
            return (
              <span
                key={day}
                title={`${shortDate(day)}: ${n ? count(n, tx("entreno")) : tx("sin entreno")}`}
                className={`h-4 rounded-sm ${day > today ? "opacity-40" : ""} ${day === today ? "outline outline-1 outline-(--faint)" : ""}`}
                style={{ background: pixel("var(--accent)", n) }}
              />
            );
          }),
        ])}
      </div>
      <div className="mt-2 flex justify-between pl-5 text-[11px] text-faint">
        <span>{shortDate(first)}</span>
        <span>{tx("Esta semana")}</span>
      </div>
    </Card>
  );
}
