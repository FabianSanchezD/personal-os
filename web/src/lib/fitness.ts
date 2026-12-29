import { day } from "./dates";
import { matchExercise, plain, type Ex } from "./exercises";
import { tx } from "./i18n";
import type { Exercise, Item, Routine, Workout, WorkoutSet } from "./os";

// ---- numbers and text ----

export const fmtNum = (n: number, digits = 2) => n.toLocaleString("en-US", { maximumFractionDigits: digits });
export const fmtVolume = (n: number) => `${fmtNum(n, 0)} kg`;
export const count = (n: number, one: string, many = `${one}s`) => `${fmtNum(n)} ${n === 1 ? one : many}`;

/** "72,5" or "72.5" -> 72.5; anything else is undefined. */
export function parseNum(s: string | undefined) {
  const n = s?.trim() ? Number(s.trim().replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

const two = (n: number) => String(n).padStart(2, "0");
/** 95 -> "1:35", 3700 -> "1:01:40". */
export function clock(secs: number) {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
export const fmtSecs = (s: number) => (s >= 60 && s % 60 === 0 ? `${s / 60} min` : s < 120 ? `${s} s` : clock(s));

export function setText(s: WorkoutSet, type: Exercise["type"]) {
  if (type === "time") return fmtSecs(s.secs ?? 0);
  if (type === "body") return count(s.reps ?? 0, "rep");
  return `${fmtNum(s.kg ?? 0)} x ${s.reps ?? 0}`;
}

export const minutes = (w: Workout) => Math.max(0, Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60_000));
export const fmtMinutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);

// ---- totals and records (warm-ups never count) ----

export const working = (sets: WorkoutSet[]) => sets.filter((s) => !s.warmup);
export const setCount = (w: Pick<Workout, "exercises">) => w.exercises.reduce((n, e) => n + working(e.sets).length, 0);
export const volume = (w: Pick<Workout, "exercises">) =>
  w.exercises.reduce((n, e) => n + working(e.sets).reduce((v, s) => v + (s.kg ?? 0) * (s.reps ?? 0), 0), 0);

/** Estimated one-rep max (Epley). */
export const e1rm = (s: WorkoutSet) => (!s.kg || !s.reps ? 0 : s.reps === 1 ? s.kg : s.kg * (1 + s.reps / 30));

export const newestFirst = (list: Item<"workout">[]) => [...list].sort((a, b) => (a.start < b.start ? 1 : -1));

export interface Session {
  id: string;
  day: string;
  start: string;
  sets: WorkoutSet[];
  note?: string;
}

/** Every time an exercise was done, newest first. */
export function sessionsOf(workouts: Item<"workout">[], ex: string): Session[] {
  return newestFirst(workouts).flatMap((w) => {
    const done = w.exercises.filter((e) => e.ex === ex);
    const sets = done.flatMap((e) => e.sets);
    return sets.length ? [{ id: w.id, day: w.day, start: w.start, sets, note: done.find((e) => e.note)?.note }] : [];
  });
}

/** Latest session of every exercise. */
export function lastSessions(workouts: Item<"workout">[]) {
  const last = new Map<string, Session>();
  for (const w of newestFirst(workouts)) for (const { ex } of w.exercises) if (!last.has(ex)) last.set(ex, sessionsOf([w], ex)[0]);
  return last;
}

export interface Best {
  kg: number;
  e1rm: number;
  reps: number;
  secs: number;
  /** Set with the best estimated 1RM, or the most reps or seconds. */
  set?: WorkoutSet;
  /** Most reps done with each weight. */
  repsAt: Map<number, number>;
}

export function bestOf(sets: WorkoutSet[]): Best {
  const b: Best = { kg: 0, e1rm: 0, reps: 0, secs: 0, repsAt: new Map() };
  const value = (s: WorkoutSet) => e1rm(s) || (s.reps ?? 0) || (s.secs ?? 0);
  for (const s of working(sets)) {
    if (!b.set || value(s) > value(b.set)) b.set = s;
    b.kg = Math.max(b.kg, s.reps ? (s.kg ?? 0) : 0);
    b.e1rm = Math.max(b.e1rm, e1rm(s));
    b.reps = Math.max(b.reps, s.reps ?? 0);
    b.secs = Math.max(b.secs, s.secs ?? 0);
    if (s.kg && s.reps) b.repsAt.set(s.kg, Math.max(b.repsAt.get(s.kg) ?? 0, s.reps));
  }
  return b;
}

export interface NewRecord {
  ex: string;
  label: string;
  value: string;
}

/** What a workout beat compared with everything before it. The first time with an exercise sets no record. */
export function newRecords(w: Item<"workout">, all: Item<"workout">[], typeOf: (ex: string) => Exercise["type"]): NewRecord[] {
  const before = all.filter((x) => x.id !== w.id && x.start < w.start);
  return [...new Set(w.exercises.map((e) => e.ex))].flatMap((ex) => {
    const past = sessionsOf(before, ex).flatMap((s) => s.sets);
    if (!working(past).length) return [];
    const old = bestOf(past);
    const now = bestOf(w.exercises.filter((e) => e.ex === ex).flatMap((e) => e.sets));
    const out: NewRecord[] = [];
    const type = typeOf(ex);
    if (type === "time") {
      if (now.secs > old.secs) out.push({ ex, label: tx("Mayor tiempo"), value: fmtSecs(now.secs) });
    } else if (type === "body") {
      if (now.reps > old.reps) out.push({ ex, label: tx("Más repeticiones"), value: String(now.reps) });
    } else {
      if (now.kg > old.kg) out.push({ ex, label: tx("Peso máximo"), value: `${fmtNum(now.kg)} kg` });
      if (now.e1rm > old.e1rm + 0.05) out.push({ ex, label: tx("1RM estimado"), value: `${fmtNum(now.e1rm, 1)} kg` });
      const reps = [...now.repsAt].filter(([kg, n]) => old.repsAt.has(kg) && n > old.repsAt.get(kg)!).sort((a, b) => b[0] - a[0])[0];
      if (reps) out.push({ ex, label: tx("Más repeticiones con {0} kg", fmtNum(reps[0])), value: String(reps[1]) });
    }
    return out;
  });
}

// ---- progress ----

/** How strong a session was in one number: estimated 1RM, most reps or longest time. 0 when it can't be told. */
export function scoreOf(sets: WorkoutSet[], type: Exercise["type"]) {
  const b = bestOf(sets);
  return type === "weight" ? b.e1rm : type === "time" ? b.secs : b.reps;
}

export interface ExerciseProgress {
  ex: string;
  first?: WorkoutSet;
  /** Missing until there is something to compare. */
  latest?: WorkoutSet;
  /** Percent from the first to the latest. */
  change?: number;
}
export interface Progress {
  /** Percent over the start after each workout; the start itself is 0. */
  points: { t: number; v: number; day: string }[];
  exercises: ExerciseProgress[];
  /** Percent now, missing until there is something to compare. */
  change?: number;
}

/**
 * Compares each exercise of a routine with where it started: its `base`, or the first workout with it.
 * The total is the average of the exercises, and one that was skipped keeps its last value.
 */
export function routineProgress(routine: Item<"routine">, workouts: Item<"workout">[], typeOf: (ex: string) => Exercise["type"]): Progress {
  const plan = new Map(routine.exercises.map((p) => [p.ex, p]));
  const first = new Map<string, { score: number; set?: WorkoutSet }>();
  const latest: typeof first = new Map();
  const points: Progress["points"] = [];
  const percent = (ex: string) => ((latest.get(ex) ?? first.get(ex)!).score / first.get(ex)!.score - 1) * 100;
  const total = () => [...first.keys()].reduce((n, ex) => n + percent(ex), 0) / first.size;

  for (const { ex, base } of plan.values()) {
    const score = base ? scoreOf(base.sets, typeOf(ex)) : 0;
    if (score) first.set(ex, { score, set: bestOf(base!.sets).set });
  }
  const start = [...plan.values()].flatMap((p) => p.base?.day ?? []).sort()[0];
  if (first.size) points.push({ t: +day(start), v: 0, day: start });

  for (const w of newestFirst(workouts).reverse()) {
    if (w.routine !== routine.id) continue;
    let counted = false;
    for (const ex of new Set(w.exercises.map((e) => e.ex))) {
      const p = plan.get(ex);
      if (!p || (p.base && w.day < p.base.day)) continue;
      const sets = w.exercises.filter((e) => e.ex === ex).flatMap((e) => e.sets);
      const score = scoreOf(sets, typeOf(ex));
      if (!score) continue;
      (first.has(ex) ? latest : first).set(ex, { score, set: bestOf(sets).set });
      counted = true;
    }
    if (counted) points.push({ t: Date.parse(w.start), v: total(), day: w.day });
  }
  return {
    points,
    exercises: [...plan.keys()].map((ex) => ({ ex, first: first.get(ex)?.set, latest: latest.get(ex)?.set, change: latest.has(ex) ? percent(ex) : undefined })),
    change: latest.size ? total() : undefined,
  };
}

/** 4.23 -> "+4.2%". */
export function fmtChange(n: number) {
  const r = Math.round(n * 10) / 10;
  return `${r > 0 ? "+" : ""}${fmtNum(r || 0, 1)}%`;
}

// ---- routine <-> workout ----

type Planned = Routine["exercises"][number];

/** One number that ended up different from the routine, or an exercise to add (`at` -1). */
export interface Change {
  /** Place in the routine. */
  at: number;
  old?: Planned;
  next: Planned;
  /** The fields to write. */
  set: Partial<Planned>;
}

export function routineChanges(routine: Routine, w: Workout): Change[] {
  const used = new Set<number>();
  return w.exercises.flatMap((e): Change[] => {
    const sets = working(e.sets);
    if (!sets.length) return [];
    const kg = Math.max(...sets.map((s) => s.kg ?? 0)) || undefined;
    const at = routine.exercises.findIndex((p, i) => p.ex === e.ex && !used.has(i));
    if (at < 0) {
      const amounts = sets.map((s) => s.secs ?? s.reps ?? 0);
      const [lo, hi] = [Math.min(...amounts), Math.max(...amounts)];
      const next = { ex: e.ex, sets: sets.length, reps: (lo === hi ? `${lo}` : `${lo}-${hi}`) + (sets[0].secs ? "s" : ""), ...(kg ? { kg } : {}) };
      return [{ at, next, set: next }];
    }
    used.add(at);
    const old = routine.exercises[at];
    const change = (set: Partial<Planned>): Change => ({ at, old, set, next: { ...old, ...set } });
    return [...(kg && kg !== old.kg ? [change({ kg })] : []), ...(sets.length !== old.sets ? [change({ sets: sets.length })] : [])];
  });
}

export const applyChanges = (routine: Routine, changes: Change[]) => [
  ...routine.exercises.map((p, i) => changes.filter((c) => c.at === i).reduce((x, c) => ({ ...x, ...c.set }), p)),
  ...changes.filter((c) => c.at < 0).map((c) => c.next),
];

/** "4 x 6-8, 70 kg" */
export const planText = (p: Planned) => `${p.sets} x ${p.reps || tx("libre")}${p.kg ? `, ${fmtNum(p.kg)} kg` : ""}`;

/** Lowest number of a target: "8-10" -> 8, "45s" -> 45, "2 min" -> 120, "AMRAP" -> undefined. */
export function targetAmount(reps: string, type: Exercise["type"]) {
  return type === "time" ? toSecs(reps) : parseNum(reps.match(/\d+/)?.[0]);
}

// ---- pasted routines ----

export interface ParsedExercise {
  /** What was written, to compare with what was understood. */
  line: string;
  name: string;
  /** Known exercise id; missing = a new custom one. */
  ex?: string;
  type: Exercise["type"];
  sets: number;
  reps: string;
  kg?: number;
  rest?: number;
  note?: string;
}
export interface ParsedRoutine {
  name: string;
  notes?: string;
  exercises: ParsedExercise[];
}

const N = String.raw`\d+(?:[.,]\d+)?`;
const END = "(?![a-záéíóúñ])";
const SEC = String.raw`(?:segundos?|segs?|seconds?|secs?|s|"|''|”|″)`;
const MIN = String.raw`(?:minutos?|minutes?|mins?|'|’|′)`;
const TIMED = String.raw`(?:\d+:\d{2}(?:\s*${MIN}${END})?|\d+\s*(?:${MIN}|m)\s*(?:y\s*)?[0-5]?\d\s*${SEC}${END}|\d+['’′]\d{2}|${N}(?:\s*(?:[-–—/]|a)\s*${N})?\s*(?:${SEC}|${MIN}|m)${END})`;
const REST = "(?:descans(?:os?|ar|ando)|desc|rest|pausa|recuperaci[oó]n|rec)";
const FAIL = String.raw`(?:amrap|m[aá]x(?:imo|imas|imum)?|(?:al\s+)?fallo|failure)${END}`;
const REPS = String.raw`(?:\d+:\d{2}|\d+(?:(?:\s*[-–—/]\s*|\s+a\s+|,(?=\d))\d+)*(?:\s*(?:${SEC}|${MIN})${END}|\s*m(?:etros|ts)?${END})?|${FAIL})`;
const TIMES = String.raw`\s*[x×*]\s*`;
const rx = (s: string) => new RegExp(s, "i");

const RX = {
  rest: rx(String.raw`\b${REST}\.?\s*(?:entre series\s*)?(?:de\s+|[:=]\s*)?(${TIMED}|${N})`),
  restAfter: rx(String.raw`(?<![x×*]\s*|[\d:.,])(${TIMED})\s*(?:de\s+)?${REST}${END}\.?`),
  effort: rx(String.raw`@?\s*\b(?:rpe|rir)\s*[:=]?\s*${N}(?:\s*-\s*${N})?|@?\s*${N}\s*%(?:\s*(?:de(?:l)?\s+)?1?rm\b)?`),
  kg: rx(String.raw`(?:@\s*|\+\s*|\b(?:con|a)\s+)?(?:(?<![x×*]\s*|[\d.,])(${N})-)?(?<![\d.,])(${N})\s*(kgs?|kilos?|k|lbs?|libras?)${END}\.?`),
  at: rx(String.raw`@\s*(${N})`),
  body: rx(String.raw`\b(?:peso corporal|sin peso|bodyweight|bw)\b`),
  cross: rx(String.raw`(?<![\d.,])(${N})\s*(?:series?|sets?|rondas?)?${TIMES}\(?(${REPS})\)?(?:\s*(?:repeticiones|reps?)${END}\.?)?(?:${TIMES}(${N})(?!\s*[a-z]))?(?:${TIMES}(?=\||$))?`),
  series: rx(String.raw`(?<![\d.,])(\d{1,2})\s*(?:series?|sets?|rondas?)${END}\s*(?:de\s+|of\s+|por\s+|[,:|–—-]\s*)?(?:(${REPS})(?:\s*(?:repeticiones|reps?)${END}\.?)?)?`),
  reps: rx(String.raw`(?<![\d.,])()(${REPS})\s*(?:repeticiones|reps?)${END}\.?`),
  time: rx(String.raw`(?<![\d.,])()(\d+:\d{2}|\d+(?:-\d+)?\s*(?:${SEC}|${MIN})${END})`),
};

/** Seconds in "90s", "1:30", "1'30", "2 min", "2-3 min" (the shorter). Without a unit, up to 10 are minutes if `loose`. */
export function toSecs(text: string, loose = false): number | undefined {
  const pair = text.match(rx(String.raw`(\d+)\s*(?::|m(?![a-z])|${MIN})\s*(?:y\s*)?([0-5]?\d)(?!\d)`));
  if (pair) return +pair[1] * 60 + +pair[2];
  const n = parseNum(text.match(/\d+(?:[.,]\d+)?/)?.[0]);
  if (n === undefined) return;
  const min = rx(String.raw`\d\s*(?:${MIN}|m)${END}`).test(text) || (loose && n <= 10 && !rx(String.raw`\d\s*${SEC}${END}`).test(text));
  return Math.round(min ? n * 60 : n);
}

const trimMarks = (s: string) => s.replace(/^[\s:;,.|=–—-]+|[\s:;,|=–—(-]+$/g, "").replace(/\s+/g, " ");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function cleanReps(r: string) {
  if (rx(`^${FAIL}`).test(r)) return "AMRAP";
  const text = r.replace(/\s+a\s+|\s*[–—/-]\s*/g, "-").trim();
  if (/\dm(etros|ts)?$|\d\s+m(etros|ts)?$/i.test(text)) return text.replace(/\s*m\w*$/i, " m");
  if (!/[^\d,-]/.test(text)) return text;
  if (text.includes("-")) return text.replace(rx(String.raw`\s*${SEC}$`), "s").replace(rx(String.raw`\s*${MIN}$`), " min");
  const secs = toSecs(text)!;
  return secs >= 120 && secs % 60 === 0 ? `${secs / 60} min` : `${secs}s`;
}

interface Line {
  raw: string;
  text: string;
  /** Exercise name, empty when the line only has numbers. */
  name: string;
  scheme: boolean;
  sets?: number;
  reps?: string;
  kg?: number;
  rest?: number;
  note?: string;
  gap: boolean;
}

function readLine(raw: string, text: string, gap: boolean, list: Ex[]): Line {
  const notes: string[] = [];
  let s = text;
  const take = (r: RegExp) => {
    const m = s.match(r);
    if (m) s = `${s.slice(0, m.index)} | ${s.slice(m.index! + m[0].length)}`;
    return m;
  };

  const restText = (take(RX.rest) ?? take(RX.restAfter))?.[1];
  const effort = take(RX.effort);
  if (effort) notes.push(effort[0].replace("@", "").trim());

  let kg: number | undefined;
  const weight = take(RX.kg);
  if (weight) {
    const pounds = /^l/i.test(weight[3]);
    const value = parseNum(weight[1] ?? weight[2])!;
    kg = pounds ? Math.round(value * 0.45359 * 2) / 2 : value;
    if (weight[1]) notes.push(`${weight[1]}-${weight[2]} ${pounds ? "lb" : "kg"}`);
    s = s.replace(/([x×*])\s*\|\s*[x×*]/i, "$1");
  } else kg = parseNum(take(RX.at)?.[1]);
  take(RX.body);

  let sets: number | undefined;
  let reps: string | undefined;
  let before = s;
  let after = "";
  const m = [RX.cross, RX.series, RX.reps, RX.time].reduce<RegExpMatchArray | null>((found, r) => found ?? s.match(r), null);
  if (m) {
    before = s.slice(0, m.index);
    after = s.slice(m.index! + m[0].length);
    sets = parseNum(m[1]);
    reps = m[2] && cleanReps(m[2]);
    const third = parseNum(m[3]);
    // "70 x 8": nobody does 70 sets, so that is the weight.
    if (sets !== undefined && (sets > 12 || sets % 1)) [kg, sets] = [kg ?? sets, third ?? 1];
    else kg ??= third;
    if (sets === undefined) sets = m[0] === s.match(RX.reps)?.[0] ? 3 : 1;
    const loose = kg === undefined && after.match(rx(String.raw`^\s*[-,:|]?\s*(${N})\s*$`));
    if (loose) {
      kg = parseNum(loose[1]);
      after = "";
    }
  }
  const parts = (t: string) => t.split("|").map(trimMarks).filter(Boolean);
  let [name = "", ...extra] = parts(before);
  const rest = parts(after);
  // "4x8 press banca" and "Calentamiento: 10 min cinta" have the name at the end.
  if (rest.length && (!name || (!matchExercise(name, list) && matchExercise(rest[0], list)))) {
    if (name) extra.unshift(name);
    name = rest.shift()!;
  }
  // Drops the brackets around a note but keeps the ones inside it.
  notes.unshift(...[...extra, ...rest].map((t) => trimMarks(t.replace(/^\((.*)\)$/, "$1").replace(/^[^(]*\)$/, (x) => x.slice(0, -1)))).filter(Boolean));
  return {
    raw,
    text,
    gap,
    name: capital(name),
    scheme: !!m,
    sets,
    reps,
    kg,
    rest: restText ? toSecs(restText, true) : undefined,
    note: notes.join(", ") || undefined,
  };
}

/** Rows copied from a spreadsheet or a Markdown table: name, sets, reps, then weight, rest or notes. */
function readCells(text: string) {
  if (!/[\t|]/.test(text)) return text;
  const c = text.split(/[\t|]/).map((x) => x.trim()).filter(Boolean);
  if (c.length < 3 || !/^\d{1,2}$/.test(c[1]) || !rx(`^${REPS}`).test(c[2])) return c.join(" ");
  const more = c.slice(3).map((x) => (/^[\d.,]+$/.test(x) ? `@${x}` : rx(`^${TIMED}$`).test(x) ? tx("descanso {0}", x) : x));
  return [`${c[0]} ${c[1]}x${c[2]}`, ...more].join(" | ");
}

const GROUPS = new Set(
  "pecho espalda hombro hombros pierna piernas biceps triceps brazo brazos gluteo gluteos femoral cuadriceps abdomen abdominales abs core cardio push pull legs empuje tiron jalon torso upper lower full body cuerpo completo superior inferior y and e".split(" "),
);
const DAY = /^(d[ií]a|day|sesi[oó]n|session|rutina|routine|entreno|entrenamiento|workout|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?![a-záéíóúñ])/i;

/**
 * Turns routines written by a person into data. Headings start a routine ("Día 1: Empuje", "# Pierna", "Pecho y tríceps:"),
 * the other lines are exercises such as "Press banca 4x8 70kg descanso 2 min". `ignored` has the lines it could not place.
 */
export function parseRoutines(text: string, exercises: Ex[]): { routines: ParsedRoutine[]; ignored: string[] } {
  const routines: ParsedRoutine[] = [];
  const ignored: string[] = [];
  let level = 0;
  let dayLike = false;

  const heading = (title: string, hashes: number) => {
    const name = capital(trimMarks(title));
    if (!name) return;
    const isDay = DAY.test(name);
    const cur = routines.at(-1);
    if (cur && dayLike && !isDay && (!hashes || (level > 0 && hashes > level))) {
      // "Pecho" under "Día 1" is part of that day, not another routine.
      if (!cur.exercises.length && !cur.name.includes(":")) cur.name += `: ${name}`;
      return;
    }
    if (cur && !cur.exercises.length) ignored.push(routines.pop()!.name);
    routines.push({ name, exercises: [] });
    level = hashes;
    dayLike = isDay;
  };

  const lines: (Line & { hashes: number; marked: boolean })[] = [];
  let gap = true;
  for (const raw of text.split(/\r?\n/)) {
    const bare = raw.replace(/\p{Extended_Pictographic}|[\u{FE0F}\u{20E3}\u{200D}]/gu, "").trim();
    if (!bare || /^[|\s:=_*-]+$/.test(bare)) {
      gap = true;
      continue;
    }
    const hashes = bare.match(/^#+/)?.[0].length ?? 0;
    const bold = /^(\*\*|__).+(\*\*|__):?$/.test(bare);
    const body = readCells(bare.replace(/^#+\s*/, "").replace(/\*\*|__/g, "").replace(/^(?:[-*•·–—>▪●◦]\s*|\[[ x]?\]\s*)+/i, "").replace(/^(?:\d{1,2}\s*[.)-]|[a-z]\d?[.)])\s+/i, ""));
    // "Lunes: press banca 4x8" is a heading and an exercise in one line.
    const colon = DAY.test(body) ? body.indexOf(":") : -1;
    const first = colon > 0 && readLine(raw, body.slice(colon + 1), false, exercises);
    const chunks = first && first.scheme && first.name ? [body.slice(0, colon), body.slice(colon + 1)] : body.split(/\s\+\s(?=\D)/);
    const read = chunks.map((c) => readLine(raw.trim(), c.trim(), gap, exercises));
    // Only split at "+" when both halves are complete exercises.
    const whole = chunks.length > 1 && !(first && first.scheme) && !read.every((l) => l.scheme && l.name) ? [readLine(raw.trim(), body, gap, exercises)] : read;
    whole.forEach((l) => lines.push({ ...l, hashes, marked: hashes > 0 || bold || /:$/.test(l.text) }));
    gap = false;
  }

  const add = (l: Line, name = l.name, line = l.raw) => {
    if (!routines.length) routines.push({ name: tx("Rutina"), exercises: [] });
    const known = matchExercise(name, exercises);
    const timed = !!l.reps && /\d\s*(s|min)$/.test(l.reps);
    const lifted = known?.type === "body" && l.kg ? exercises.find((e) => e.id === `${known.id}-lastre`) : undefined;
    const found = lifted ?? known;
    const type = found?.type ?? (timed ? "time" : l.kg === undefined && /amrap/i.test(l.reps ?? "") ? "body" : "weight");
    // These don't log a weight, so keep it where he can read it.
    const spare = l.kg && type !== "weight" ? `${fmtNum(l.kg)} kg` : undefined;
    routines.at(-1)!.exercises.push({
      line,
      name: found?.name ?? name,
      ex: found?.id,
      type,
      sets: Math.min(20, Math.max(1, Math.round(l.sets ?? 3))),
      reps: l.reps ?? "",
      kg: spare ? undefined : l.kg,
      rest: l.rest,
      note: [spare, l.note].filter(Boolean).join(", ") || undefined,
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const next = lines[i + 1];
    const last = routines.at(-1)?.exercises.at(-1);
    const only = plain(l.text).split(" ");
    if (l.scheme && l.name && !(DAY.test(l.text) && !matchExercise(l.name, exercises))) add(l);
    else if (!l.name && (l.scheme || l.rest || l.kg || l.note)) {
      // Numbers alone complete the exercise above.
      if (!last) ignored.push(l.raw);
      else {
        last.kg ??= l.kg;
        last.rest ??= l.rest;
        if (l.scheme && last.reps === "") [last.sets, last.reps] = [l.sets ?? last.sets, l.reps ?? ""];
        else if (l.scheme) last.note = [last.note, l.raw].filter(Boolean).join(", ");
        if (l.note) last.note = [last.note, l.note].filter(Boolean).join(", ");
      }
    } else if (/\bseries\b|\bsets\b/i.test(l.text) && /\breps|repeticiones/i.test(l.text)) continue; // header of a table
    else if (DAY.test(l.text) || (l.hashes > 0 && !(next && next.scheme && !next.name)) || only.every((w) => GROUPS.has(w))) heading(l.text, l.hashes);
    else if (next && next.scheme && !next.name) {
      add({ ...next, note: [l.note, next.note].filter(Boolean).join(", ") || undefined, rest: next.rest ?? l.rest, kg: next.kg ?? l.kg }, l.name, `${l.raw} ${next.raw}`);
      i++;
    } else if (l.rest || l.kg || matchExercise(l.name, exercises, 0.8)) add(l);
    else if (/^\(|^(nota|notas|note|tip|ojo)\b/i.test(l.text) && last) last.note = [last.note, trimMarks(l.text.replace(/^\(|\)$/g, "").replace(/^(notas?|note)\s*:?/i, ""))].filter(Boolean).join(", ");
    else if (l.marked || (next && l.text.split(" ").length <= 5 && (l.gap || !last || next.scheme))) heading(l.text, l.hashes);
    else if (last) last.note = [last.note, l.text].filter(Boolean).join(", ");
    else if (routines.length) routines.at(-1)!.notes = [routines.at(-1)!.notes, l.text].filter(Boolean).join(", ");
    else ignored.push(l.raw);
  }
  if (routines.length && !routines.at(-1)!.exercises.length) ignored.push(routines.pop()!.name);
  return { routines, ignored };
}
