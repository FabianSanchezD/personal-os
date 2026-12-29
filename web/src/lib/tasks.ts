import { useEffect } from "react";
import { today, ymd } from "./dates";
import { tx } from "./i18n";
import type { Item, Project, Task } from "./os";
import { nextDue } from "./repeat";
import { create, newId, patch, upsert, useItems, useSync } from "./store";

/** The board that is always there, and its column with the work of the day. The home page shows the top of that column. */
export const MAIN = "all";
export const TODAY = "today";

export const newColumns = (): Project["columns"] => [tx("Por hacer"), tx("En curso"), tx("Listo")].map((name) => ({ id: newId(), name }));

/** Column the task shows in; one that no longer exists falls back to the first. */
export const columnOf = (t: Pick<Task, "column">, p: Pick<Project, "columns">) => p.columns.find((c) => c.id === t.column)?.id ?? p.columns[0]?.id;

/** Puts the main board or its Today column back if either is missing. Mount once. */
export function useMainBoard() {
  const synced = useSync() === "ok";
  const projects = useItems("project");
  const tasks = useItems("task").length;
  useEffect(() => {
    // With nothing at all it may be that the data hasn't arrived, and creating the board would write over the real one.
    if (!synced || (!projects.length && !tasks)) return;
    const main = projects.find((p) => p.id === MAIN);
    const column = { id: TODAY, name: tx("Hoy") };
    if (!main) create("project", { name: tx("Todas"), color: "blue", order: 0, columns: [column, ...newColumns()] }, MAIN);
    else if (main.archived || !main.columns.some((c) => c.id === TODAY))
      patch("project", MAIN, { archived: null, columns: main.columns.some((c) => c.id === TODAY) ? main.columns : [column, ...main.columns] });
  }, [synced, projects, tasks]);
}

/** Completes a task, or reopens it. A repeating one moves to its next date after today instead. */
export function toggleTask(t: Item<"task">) {
  const now = today();
  if (t.done) {
    upsert("day", ymd(new Date(t.done)), { [`t:${t.id}` as const]: null });
    return patch("task", t.id, { done: null });
  }
  upsert("day", now, { [`t:${t.id}` as const]: 1 });
  if (!t.repeat) return patch("task", t.id, { done: new Date().toISOString() });
  let due = t.due ?? now;
  do due = nextDue(due, t.repeat);
  while (due <= now);
  patch("task", t.id, { due, steps: t.steps?.map((s) => ({ t: s.t })) });
}

/** Tasks completed on a day, counting repeating ones. */
export const tasksDone = (d: Item<"day"> | undefined) => (d ? Object.keys(d).filter((k) => k.startsWith("t:")).length : 0);

/** Urgent first, then by hour, then by hand order. */
export const byUrgency = (a: Item<"task">, b: Item<"task">) =>
  (a.due ?? "9").localeCompare(b.due ?? "9") ||
  (a.priority ?? 4) - (b.priority ?? 4) ||
  (a.time ?? "99").localeCompare(b.time ?? "99") ||
  a.order - b.order;
