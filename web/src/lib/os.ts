/** Every kind of item in the synced store (lib/store.ts). The server stores them without knowing the fields. */

export const COLORS = ["indigo", "blue", "teal", "green", "amber", "orange", "red", "pink", "purple"] as const;
export type Color = (typeof COLORS)[number];
export const colorVar = (c: Color | undefined) => `var(--c-${c ?? "indigo"})`;

/** Habits don't use the purplish colors. The ones saved with them are shown in another. */
const HABIT_SWAPS: Partial<Record<Color, Color>> = { indigo: "blue", purple: "teal", pink: "orange" };
export const HABIT_COLORS = COLORS.filter((c) => !HABIT_SWAPS[c]);
export const habitColor = (c: Color = "indigo"): Color => HABIT_SWAPS[c] ?? c;

export interface Project {
  name: string;
  color: Color;
  order: number;
  /** Kanban columns, left to right. Tasks point to them by id. */
  columns: { id: string; name: string }[];
  archived?: boolean;
}

/** A plain period, every few of one ("2w" = two weeks) or some weekdays ("days:0,2", 0 = Monday). Read with lib/repeat.ts. */
export type Repeat = "daily" | "weekdays" | "weekly" | "monthly" | "yearly" | `${number}${"d" | "w" | "m" | "y"}` | `days:${string}`;

export interface Task {
  title: string;
  /** Missing = inbox. */
  project?: string;
  column?: string;
  /** Position inside its column; new positions are the midpoint of the neighbours. */
  order: number;
  notes?: string;
  /** Day it is due, and optional "HH:MM". */
  due?: string;
  time?: string;
  /** 1 urgent ... 4 none (default). */
  priority?: 1 | 2 | 3 | 4;
  steps?: { t: string; done?: boolean }[];
  /** Completing a repeating task moves `due` forward instead of finishing it. */
  repeat?: Repeat;
  /** ISO time it was completed. */
  done?: string;
  created: string;
}

export interface Habit {
  name: string;
  color: Color;
  order: number;
  /** Weekdays it applies to, 0 = Monday. */
  days: number[];
  /** Amount that counts as done; 1 for a plain yes/no habit. */
  target: number;
  unit?: string;
  /** Atomic Habits: "Después de..." and the two-minute version. */
  cue?: string;
  tiny?: string;
  /** Reminder "HH:MM". */
  remind?: string;
  /** Day it started. */
  created: string;
  archived?: boolean;
}

/** One per habit and year, id `${habitId}:${year}`. Keys are "MM-DD", so edits on two devices merge. */
export type HabitLog = Record<string, number>;

/** The streak saver of a month, id = "YYYY-MM", so there is only one. Missing `day` breaks no streak. */
export interface Saver {
  day: string;
}

/** One per day, id = "YYYY-MM-DD". */
export interface Day {
  /** 1 (difícil) ... 5 (excelente). */
  mood?: number;
  note?: string;
  /** Ids of tasks completed that day, so repeating ones count too. Keyed for merging. */
  [taskDone: `t:${string}`]: 1;
}

export interface Goal {
  name: string;
  color: Color;
  order: number;
  why?: string;
  unit?: string;
  start: number;
  target: number;
  /** Where the current value comes from. "manual" uses the latest entry in `log`. */
  source: "manual" | "project" | "habit" | "workouts" | "networth";
  /** Project or habit id for those sources. */
  ref?: string;
  /** Manual readings by day. */
  log?: Record<string, number>;
  created: string;
  due?: string;
  /** Day it was reached. */
  done?: string;
}

export interface Learning {
  title: string;
  type: "curso" | "libro" | "tema" | "video";
  status: "next" | "active" | "done";
  color: Color;
  order: number;
  url?: string;
  /** Progress, e.g. 3 of 12 lecciones / 120 of 310 páginas. */
  current?: number;
  total?: number;
  unit?: string;
  notes?: string;
  created: string;
  done?: string;
}

/** Study time, one per learning item and year, id `${learningId}:${year}`: "MM-DD" -> minutes. */
export type StudyLog = Record<string, number>;

/** An achievement written by hand. Streak and fitness badges are computed, not stored. */
export interface Win {
  title: string;
  date: string;
  note?: string;
  color?: Color;
}

export interface Countdown {
  title: string;
  date: string;
  color: Color;
  /** Repeats every year (birthdays). */
  yearly?: boolean;
}

/** Something paid again and again, in USD. Dates and totals: lib/subs.ts. */
export interface Sub {
  name: string;
  amount: number;
  every: "weekly" | "monthly" | "3m" | "6m" | "yearly";
  /** A day it is charged; the next ones are counted from it. */
  date: string;
  /** Free until `date`. */
  trial?: boolean;
  notes?: string;
  /** Day it was canceled. */
  canceled?: string;
}

/** Something he wants to buy. */
export interface Wish {
  name: string;
  order: number;
  /** In USD. */
  price?: number;
  url?: string;
  notes?: string;
  /** Day it was bought. */
  bought?: string;
}

/** A piece of content, the same item from the idea to the published post. Also written by scripts/mcp.mjs. */
export interface Content {
  title: string;
  stage: "idea" | "script" | "post";
  /** Where it is meant for. Read it with `platformOf`, which also knows it from the link of a post. */
  platform?: "instagram" | "linkedin";
  /** Markdown. */
  script?: string;
  notes?: string;
  /** A reference for the idea. */
  url?: string;
  /** The published post. */
  postUrl?: string;
  /** Day it was published. */
  posted?: string;
  created: string;
  /** ISO time it entered its stage, when it didn't start there. */
  moved?: string;
  /** Place in its column after dragging it. Without one it goes by time; read it with lib/content.ts. */
  order?: number;
}

/** Color of a calendar event and its repetitions, id = `seriesOf(event)`. Google's iCal export doesn't include colors. */
export interface EventColor {
  color: Color;
}

export type Muscle = "pecho" | "espalda" | "hombros" | "bíceps" | "tríceps" | "piernas" | "glúteos" | "abdomen" | "cardio" | "otro";

/** Exercises he adds. The built-in ones live in lib/exercises.ts with ids like "press-banca". */
export interface Exercise {
  name: string;
  muscle: Muscle;
  /** "weight" logs kg x reps, "body" only reps, "time" seconds. */
  type: "weight" | "body" | "time";
}

export interface Routine {
  name: string;
  order: number;
  color?: Color;
  notes?: string;
  exercises: {
    /** Exercise id. */
    ex: string;
    sets: number;
    /** "8", "8-10", "30s", "AMRAP". */
    reps: string;
    kg?: number;
    /** Seconds between sets. */
    rest?: number;
    note?: string;
    /** What he was lifting on a day before using the app: the start of the progress and the first suggested sets. */
    base?: { day: string; sets: WorkoutSet[] };
  }[];
}

export interface WorkoutSet {
  kg?: number;
  reps?: number;
  secs?: number;
  /** Warm-up sets don't count for volume or records. */
  warmup?: boolean;
  done?: boolean;
}

/** A finished workout. The one in progress stays on the device until it ends. */
export interface Workout {
  name: string;
  routine?: string;
  /** Local day, for the pixels. */
  day: string;
  start: string;
  end: string;
  exercises: { ex: string; sets: WorkoutSet[]; note?: string }[];
  note?: string;
}

/** Single item, id "prefs". */
export interface Prefs {
  name?: string;
  notify?: {
    /** Minutes before a calendar event; 0 turns them off. */
    events?: number;
    tasks?: boolean;
    habits?: boolean;
    /** Days before a subscription is charged; 0 turns them off. */
    subs?: number;
    /** Hour of the "streak at risk" warning, "" turns it off. */
    streakAt?: string;
    /** Hour of the morning summary, "" turns it off. */
    morning?: string;
  };
}

export interface Items {
  project: Project;
  task: Task;
  habit: Habit;
  hlog: HabitLog;
  saver: Saver;
  day: Day;
  goal: Goal;
  learn: Learning;
  slog: StudyLog;
  win: Win;
  countdown: Countdown;
  sub: Sub;
  wish: Wish;
  content: Content;
  evcolor: EventColor;
  exercise: Exercise;
  routine: Routine;
  workout: Workout;
  prefs: Prefs;
}
export type Kind = keyof Items;
export type Item<K extends Kind> = Items[K] & { id: string };
