import { useSyncExternalStore } from "react";
import type { Ex } from "@/lib/exercises";
import { parseNum, planText, targetAmount, working, type Session } from "@/lib/fitness";
import { tx } from "@/lib/i18n";
import type { Item, Workout, WorkoutSet } from "@/lib/os";
import { go } from "@/lib/route";
import { newId } from "@/lib/store";

/**
 * The workout in progress. It lives in localStorage and is written on every change, so it survives the phone
 * closing the app. Numbers stay as typed text until the set is saved.
 */
export interface DraftSet {
  id: string;
  kg: string;
  /** Reps, seconds or minutes, depending on the exercise. */
  amount: string;
  warmup?: boolean;
  done?: boolean;
}
export interface DraftExercise {
  key: string;
  ex: string;
  sets: DraftSet[];
  rest: number;
  /** Target from the routine: "4 x 8-10, 70 kg". */
  plan?: string;
  reps?: string;
  kg?: number;
  hint?: string;
  /** What he lifted before using the app, until there is a workout to look at. */
  base?: WorkoutSet[];
  note?: string;
}
export interface Draft {
  id: string;
  name: string;
  routine?: string;
  start: number;
  /** Last time a set was checked. */
  last?: number;
  note?: string;
  exercises: DraftExercise[];
  /** Rest timer: `set` started it, `end` is a timestamp so locking the phone doesn't stop it. */
  rest?: { set: string; end: number; total: number };
}

const KEY = "fitness:draft";
const listeners = new Set<() => void>();

function load(): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return d && Array.isArray(d.exercises) ? d : null;
  } catch {
    return null;
  }
}
let draft = load();

window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  draft = load();
  listeners.forEach((l) => l());
});

export const getDraft = () => draft;
export function setDraft(next: Draft | null) {
  draft = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}
export const editDraft = (f: (d: Draft) => Draft) => draft && setDraft(f(draft));

export const useDraft = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => draft,
  );

export const DEFAULT_REST = 90;
export const newSet = (): DraftSet => ({ id: newId(), kg: "", amount: "" });
export const newExercise = (ex: string, sets = 3): DraftExercise => ({
  key: newId(),
  ex,
  rest: DEFAULT_REST,
  sets: Array.from({ length: sets }, newSet),
});

export function startWorkout(routine?: Item<"routine">) {
  setDraft({
    id: newId(),
    name: routine?.name ?? tx("Entreno libre"),
    routine: routine?.id,
    start: Date.now(),
    exercises: (routine?.exercises ?? []).map((p) => ({
      ...newExercise(p.ex, 0),
      sets: [...(p.base?.sets ?? []).filter((s) => s.warmup).map(() => ({ ...newSet(), warmup: true })), ...Array.from({ length: p.sets }, newSet)],
      base: p.base?.sets,
      rest: p.rest ?? DEFAULT_REST,
      plan: planText(p),
      reps: p.reps,
      kg: p.kg,
      hint: p.note,
    })),
  });
  go("/fitness/entreno");
}

// ---- typed text <-> sets ----

export const unitOf = (e: Ex) => (e.type !== "time" ? "Reps" : e.muscle === "cardio" ? "Min" : tx("Seg"));
const scale = (e: Ex) => (unitOf(e) === "Min" ? 60 : 1);
const text = (n: number | undefined) => (n === undefined ? "" : String(Math.round(n * 100) / 100));

export const toText = (s: WorkoutSet, e: Ex) => ({
  kg: e.type === "weight" ? text(s.kg) : "",
  amount: e.type === "time" ? text(s.secs && s.secs / scale(e)) : text(s.reps),
});

export type Ghost = { prev?: WorkoutSet; kg: string; amount: string };

/** What each empty set would take: the same set last time, else the set above, else the routine's target. */
export function ghostsOf(x: DraftExercise, e: Ex, last: Session | undefined): Ghost[] {
  const past = last?.sets ?? x.base ?? [];
  const warm = past.filter((s) => s.warmup);
  const work = working(past);
  const target = targetAmount(x.reps ?? "", e.type);
  let above = { kg: e.type === "weight" ? text(x.kg) : "", amount: text(target && target / scale(e)) };
  return x.sets.map((s) => {
    const prev = (s.warmup ? warm : work).shift();
    if (s.warmup) return { prev, ...(prev ? toText(prev, e) : { kg: "", amount: "" }) };
    const g = prev ? toText(prev, e) : above;
    above = { kg: s.kg || g.kg, amount: s.amount || g.amount };
    return { prev, ...g };
  });
}

/** The set as it would be saved, or which number is missing. */
export function readSet(s: DraftSet, e: Ex, ghost?: Ghost): WorkoutSet | "kg" | "amount" {
  const kg = parseNum(s.kg) ?? parseNum(ghost?.kg);
  const amount = parseNum(s.amount) ?? parseNum(ghost?.amount);
  if (e.type === "weight" && kg === undefined) return "kg";
  if (!amount) return "amount";
  return {
    ...(e.type === "weight" ? { kg } : {}),
    ...(e.type === "time" ? { secs: Math.round(amount * scale(e)) } : { reps: Math.round(amount) }),
    ...(s.warmup ? { warmup: true } : {}),
    done: true,
  };
}

/** A saved workout as editable text. */
export const toDraft = (w: Workout, find: (id: string) => Ex): DraftExercise[] =>
  w.exercises.map((x) => ({
    ...newExercise(x.ex, 0),
    note: x.note,
    sets: x.sets.map((s) => ({ id: newId(), ...toText(s, find(x.ex)), warmup: s.warmup, done: true })),
  }));

/** Exercises ready to save: only done sets with valid numbers, and `left` counts the sets that stay out. */
export function finished(list: DraftExercise[], find: (id: string) => Ex, last: (ex: string) => Session | undefined) {
  let left = 0;
  const exercises = list.flatMap((x) => {
    const e = find(x.ex);
    const ghosts = ghostsOf(x, e, last(x.ex));
    const sets = x.sets.flatMap((s, i) => {
      const r = s.done ? readSet(s, e, ghosts[i]) : "kg";
      if (typeof r !== "string") return [r];
      left++;
      return [];
    });
    return sets.length ? [{ ex: x.ex, sets, ...(x.note?.trim() ? { note: x.note.trim() } : {}) }] : [];
  });
  return { exercises, left };
}

// ---- clock ----

/** One clock for the timer and the elapsed time. It only runs while something shows it and the app is visible. */
let now = Date.now();
const ticking = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  now = Date.now();
  ticking.forEach((l) => l());
}
function run() {
  clearInterval(timer);
  timer = undefined;
  if (!ticking.size || document.visibilityState !== "visible") return;
  tick();
  timer = setInterval(tick, 500);
}
/** Runs `read` twice a second; only a new result renders again. */
export function useTick<T extends number | string | boolean>(read: (now: number) => T): T {
  return useSyncExternalStore(subscribe, () => read(now));
}
function subscribe(l: () => void) {
  ticking.add(l);
  if (ticking.size === 1) {
    document.addEventListener("visibilitychange", run);
    run();
  }
  return () => {
    ticking.delete(l);
    if (ticking.size) return;
    document.removeEventListener("visibilitychange", run);
    run();
  };
}

// ---- end of rest signal ----

let audio: AudioContext | undefined;

/** Browsers only allow sound after a touch, so this runs when a set is checked. */
export function primeSound() {
  try {
    if (!audio) {
      // Plays over his music instead of stopping it (Safari).
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "transient";
      audio = new AudioContext();
    }
    const ctx = audio;
    void ctx.resume().then(() => setTimeout(() => void ctx.suspend(), 200));
  } catch {}
}

export async function signal() {
  navigator.vibrate?.([180, 90, 180]);
  const ctx = audio;
  if (!ctx) return;
  try {
    await ctx.resume();
    for (const [at, hz] of [[0, 740], [0.18, 990]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + at;
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    }
    // A suspended context uses no CPU.
    setTimeout(() => void ctx.suspend(), 600);
  } catch {}
}
