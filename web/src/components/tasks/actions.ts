import { inline, relDate, today } from "@/lib/dates";
import type { Item, Project, Task } from "@/lib/os";
import { getItems, newId, nextOrder, patch, patchMany, remove, upsert } from "@/lib/store";
import { toggleTask } from "@/lib/tasks";
import { toast } from "../Toast";
import { tx } from "@/lib/i18n";

type T = Item<"task">;
type P = Item<"project">;

export const REPEAT = { daily: tx("Cada día"), weekdays: tx("Entre semana"), weekly: tx("Cada semana"), monthly: tx("Cada mes") } as const;

export const newColumns = (): Project["columns"] => [tx("Por hacer"), tx("En curso"), tx("Listo")].map((name) => ({ id: newId(), name }));

/** Column the task shows in; one that no longer exists falls back to the first. */
export const columnOf = (t: Pick<Task, "column">, p: P) => p.columns.find((c) => c.id === t.column)?.id ?? p.columns[0]?.id;

/** Completes or reopens. Completing can be undone, also when a repeating task moved to its next date. */
export function complete(t: T) {
  toggleTask(t);
  if (t.done) return;
  const on = today();
  const due = t.repeat && getItems("task").find((x) => x.id === t.id)?.due;
  const day = due && inline(relDate(due));
  toast(day ? day === tx("mañana") ? tx("Hecha. Vuelve {0}", day) : tx("Hecha. Vuelve el {0}", day) : tx("Tarea completada"), () => {
    patch("task", t.id, { done: null, due: t.due, steps: t.steps });
    upsert("day", on, { [`t:${t.id}` as const]: null });
  });
}

export const deleteTask = (id: string) => toast(tx("Tarea borrada"), remove("task", id));

/** Puts a task in a column at `index` of `siblings`, the column's open tasks without it. */
export function moveTask(id: string, project: string, column: string, siblings: T[], index: number) {
  const prev = siblings[index - 1]?.order;
  const next = siblings[index]?.order;
  const order = prev === undefined ? (next ?? 1) - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
  if (prev !== undefined && next !== undefined && !(prev < order && order < next)) {
    // No room between them (equal positions, or halved too many times): number the column again.
    const ids = siblings.map((t) => t.id);
    ids.splice(index, 0, id);
    return patchMany("task", ids.map((x, n) => ({ id: x, d: x === id ? { project, column, order: n + 1 } : { order: n + 1 } })));
  }
  patch("task", id, { project, column, order });
}

/** Deletes a project; its tasks go to the inbox or are deleted with it. One undo brings everything back. */
export function deleteProject(p: P, keepTasks: boolean) {
  const mine = getItems("task").filter((t) => t.project === p.id);
  let restore: () => void;
  if (keepTasks) {
    patchMany("task", mine.map((t) => ({ id: t.id, d: { project: null, column: null } })));
    restore = () => patchMany("task", mine.map((t) => ({ id: t.id, d: { project: p.id, column: t.column } })));
  } else {
    const undos = mine.map((t) => remove("task", t.id));
    restore = () => undos.forEach((f) => f());
  }
  const undo = remove("project", p.id);
  toast(tx("Proyecto borrado"), () => {
    undo();
    restore();
  });
}

/** Column that receives the tasks of a deleted one. */
export const neighbour = (p: P, column: string) => {
  const i = p.columns.findIndex((c) => c.id === column);
  return p.columns[i - 1] ?? p.columns[i + 1];
};

export function deleteColumn(p: P, column: string) {
  const all = getItems("task");
  const mine = all.filter((t) => t.project === p.id && columnOf(t, p) === column);
  const to = neighbour(p, column);
  const start = nextOrder(all);
  patchMany("task", mine.map((t, n) => ({ id: t.id, d: { column: to.id, order: start + n } })));
  patch("project", p.id, { columns: p.columns.filter((c) => c.id !== column) });
  toast(tx("Columna borrada"), () => {
    patch("project", p.id, { columns: p.columns });
    patchMany("task", mine.map((t) => ({ id: t.id, d: { column: t.column, order: t.order } })));
  });
}

/** Swaps an entry with the one before (-1) or after (1). */
export function shifted<X>(list: X[], from: number, by: number) {
  const next = [...list];
  next.splice(from + by, 0, ...next.splice(from, 1));
  return next;
}
