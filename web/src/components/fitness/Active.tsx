import { useEffect, useMemo, useState } from "react";
import { Empty } from "@/components/kit";
import { toast } from "@/components/Toast";
import { Button, Modal, inputCls } from "@/components/ui";
import { ymd } from "@/lib/dates";
import { useExercises } from "@/lib/exercises";
import { clock, count, fmtVolume, lastSessions, setCount, volume } from "@/lib/fitness";
import { go } from "@/lib/route";
import { create, useItems } from "@/lib/store";
import { editDraft, finished, getDraft, primeSound, setDraft, signal, startWorkout, useDraft, useTick, type Draft } from "./draft";
import { big } from "./Picker";
import { SetsEditor } from "./Sets";
import { tx } from "@/lib/i18n";

export function discard() {
  const old = getDraft();
  setDraft(null);
  go("/fitness", true);
  toast(tx("Entreno descartado"), () => {
    if (getDraft()) return;
    setDraft(old);
    go("/fitness/entreno");
  });
}

export const Elapsed = ({ start }: { start: number }) => <>{useTick((now) => clock((now - start) / 1000))}</>;

/** Keeps the screen on while the workout is in view. The system drops the lock when the app is hidden. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const got = await navigator.wakeLock?.request("screen");
        if (gone) void got?.release();
        else lock = got;
      } catch {}
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
}

export function Active() {
  const draft = useDraft();
  if (!draft) {
    return (
      <Empty action={<Button className={big} onClick={() => startWorkout()}>{tx("Empezar entreno libre")}</Button>}>
        {tx("No hay un entreno en curso. Empieza uno libre o elige una rutina en Fitness.")}
      </Empty>
    );
  }
  return <Workout draft={draft} />;
}

function Workout({ draft }: { draft: Draft }) {
  const { find } = useExercises();
  const workouts = useItems("workout");
  const [asking, setAsking] = useState<"left" | "none" | null>(null);
  useWakeLock();

  const sessions = useMemo(() => lastSessions(workouts), [workouts]);
  // The same exercise can go with other weights in another routine, so this routine's numbers come first.
  const own = useMemo(() => lastSessions(draft.routine ? workouts.filter((w) => w.routine === draft.routine) : []), [workouts, draft.routine]);
  const last = (ex: string) => own.get(ex) ?? (draft.exercises.some((x) => x.ex === ex && x.base) ? undefined : sessions.get(ex));

  const so = finished(draft.exercises, find, last);
  const planned = draft.exercises.reduce((n, x) => n + x.sets.length, 0);
  const checked = planned - so.left;

  const finish = () => {
    const now = Date.now();
    // Forgot to press Terminar: the workout ended with its last set.
    const end = draft.last && now - draft.last > 45 * 60_000 ? draft.last : now;
    create(
      "workout",
      {
        name: draft.name.trim() || tx("Entreno"),
        ...(draft.routine ? { routine: draft.routine } : {}),
        day: ymd(new Date(draft.start)),
        start: new Date(draft.start).toISOString(),
        end: new Date(end).toISOString(),
        exercises: so.exercises,
        ...(draft.note?.trim() ? { note: draft.note.trim() } : {}),
      },
      draft.id,
    );
    setDraft(null);
    go(`/fitness/resumen/${draft.id}`, true);
  };
  const tryFinish = () => (!checked ? setAsking("none") : so.left ? setAsking("left") : finish());

  return (
    <div className="mx-auto w-full max-w-6xl max-md:pb-16">
      <header className="sticky -top-5 z-10 -mx-4 -mt-5 flex items-center gap-3 border-b border-line bg-bg px-4 py-2.5 md:-mx-6 md:px-6">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-medium">{draft.name}</h1>
          <p className="num text-xs text-muted">
            <Elapsed start={draft.start} />
            <span className="ml-3">
              {checked}/{planned} {tx("series")}
            </span>
            <span className="ml-3 md:hidden">{fmtVolume(volume(so))}</span>
          </p>
        </div>
        <Button className="h-11 px-4 !text-sm md:h-9" onClick={tryFinish}>
          {tx("Terminar")}
        </Button>
      </header>

      <div className="mt-2 gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0">
          <SetsEditor
            exercises={draft.exercises}
            last={last}
            onChange={(f) => editDraft((d) => ({ ...d, exercises: f(d.exercises) }))}
            onCheck={(x, s, on) => {
              if (on) primeSound();
              editDraft((d) => {
                const now = Date.now();
                if (!on) return d.rest?.set === s.id ? { ...d, rest: undefined } : d;
                return { ...d, last: now, rest: x.rest ? { set: s.id, end: now + x.rest * 1000, total: x.rest } : undefined };
              });
            }}
          />
          <textarea
            aria-label={tx("Nota del entreno")}
            placeholder={tx("Nota del entreno")}
            rows={2}
            className={`${inputCls} mt-4`}
            value={draft.note ?? ""}
            onChange={(e) => editDraft((d) => ({ ...d, note: e.target.value }))}
          />
          <div className="mt-4 flex gap-2">
            <Button variant="danger" className="h-11 px-4 !text-sm md:h-9" onClick={discard}>
              {tx("Descartar")}
            </Button>
            <Button className="h-11 flex-1 !text-sm md:h-9" onClick={tryFinish}>
              {tx("Terminar")}
            </Button>
          </div>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-20 space-y-6 pt-4">
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-xs text-muted">{tx("Volumen")}</dt>
                <dd className="num mt-1 text-lg">{fmtVolume(volume(so))}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{tx("Series")}</dt>
                <dd className="num mt-1 text-lg">{setCount(so)}</dd>
              </div>
            </dl>
            <ul className="text-sm">
              {draft.exercises.map((x) => (
                <li key={x.key} className="border-b border-line last:border-0">
                  <button
                    className="flex w-full items-center justify-between gap-3 py-2 text-left text-muted hover:text-fg"
                    onClick={() => document.getElementById(`x-${x.key}`)?.scrollIntoView({ block: "start" })}
                  >
                    <span className="truncate">{find(x.ex).name}</span>
                    <span className="num text-xs">
                      {x.sets.filter((s) => s.done).length}/{x.sets.length}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      <Modal open={asking === "left"} onClose={() => setAsking(null)} title={tx("Terminar entreno")}>
        <p className="text-sm text-muted">
          {so.left === 1 ? tx("Queda 1 serie sin marcar y no se guardará.") : tx("Quedan {0} series sin marcar y no se guardarán.", so.left)}
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="ghost" className="h-11 flex-1 !text-sm" onClick={() => setAsking(null)}>
            {tx("Seguir")}
          </Button>
          <Button className="h-11 flex-1 !text-sm" onClick={finish}>
            {tx("Guardar")} {count(checked, tx("serie"))}
          </Button>
        </div>
      </Modal>
      <Modal open={asking === "none"} onClose={() => setAsking(null)} title={tx("Nada que guardar")}>
        <p className="text-sm text-muted">{tx("No has marcado ninguna serie. Marca las que hiciste o descarta el entreno.")}</p>
        <div className="mt-5 flex gap-2">
          <Button variant="danger" className="h-11 flex-1 !text-sm" onClick={discard}>
            {tx("Descartar")}
          </Button>
          <Button className="h-11 flex-1 !text-sm" onClick={() => setAsking(null)}>
            {tx("Seguir")}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

const setRest = (rest: Draft["rest"]) => editDraft((d) => ({ ...d, rest }));

/** Rest timer above the phone's navigation. Shown in all of Fitness while it counts. */
export function RestBar() {
  const rest = useDraft()?.rest;
  return rest ? <Countdown key={rest.set} rest={rest} /> : null;
}

function Countdown({ rest }: { rest: NonNullable<Draft["rest"]> }) {
  const left = useTick((now) => Math.ceil((rest.end - now) / 1000));
  const over = left <= 0;

  useEffect(() => {
    if (!over) return;
    // Coming back long after it ended is not the moment to beep.
    if (Date.now() - rest.end < 3000) void signal();
    setRest(undefined);
  }, [over, rest.end]);

  const shift = (secs: number) => setRest({ ...rest, end: rest.end + secs * 1000, total: Math.max(rest.total, left + secs) });
  const btn = "h-11 rounded-lg px-3 text-sm text-muted hover:bg-hover hover:text-fg md:h-9";
  return (
    <div
      role="timer"
      aria-label={tx("Descanso")}
      className="fixed z-30 border-line-strong bg-surface max-md:inset-x-3 max-md:bottom-[calc(var(--tabs)+0.5rem)] max-md:overflow-hidden max-md:rounded-2xl max-md:border md:right-0 md:bottom-0 md:left-56 md:border-t"
    >
      <div className="h-0.5 bg-active">
        <div className="h-full origin-left bg-accent" style={{ transform: `scaleX(${Math.min(1, Math.max(0, left / rest.total))})` }} />
      </div>
      <div className="mx-auto flex h-13 max-w-6xl items-center gap-1 px-4 md:px-6">
        <span className="num text-xl">{clock(left)}</span>
        <span className="ml-2 flex-1 text-xs text-muted">{tx("Descanso")}</span>
        <button className={`num ${btn}`} aria-label={tx("15 segundos menos")} onClick={() => shift(-15)}>
          -15
        </button>
        <button className={`num ${btn}`} aria-label={tx("15 segundos más")} onClick={() => shift(15)}>
          +15
        </button>
        <button className={`${btn} !text-fg`} onClick={() => setRest(undefined)}>
          {tx("Saltar")}
        </button>
      </div>
    </div>
  );
}
