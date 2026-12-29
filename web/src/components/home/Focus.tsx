import { useState } from "react";
import { Card, Link } from "@/components/kit";
import { QuickAdd, TaskRow } from "@/components/tasks/parts";
import { TaskEditor } from "@/components/tasks/TaskEditor";
import { tx } from "@/lib/i18n";
import type { Item } from "@/lib/os";
import { useItem, useItems } from "@/lib/store";
import { columnOf, MAIN, TODAY } from "@/lib/tasks";

const TOP = 3;

/** Open tasks of the Today column of the main board, in its order. */
export function useTodayColumn() {
  const board = useItem("project", MAIN);
  const tasks = useItems("task");
  const list = board ? tasks.filter((t) => !t.done && t.project === MAIN && columnOf(t, board) === TODAY) : [];
  return { top: list.slice(0, TOP), rest: Math.max(0, list.length - TOP) };
}

/** The first tasks of the Today column. Finishing one brings up the next. */
export function Focus() {
  const { top, rest } = useTodayColumn();
  const [editing, setEditing] = useState<Item<"task"> | null>(null);
  return (
    <Card
      title={tx("Enfoque de hoy")}
      action={
        <Link to={`/tareas/${MAIN}`} className="-m-2 rounded-md p-2 hover:text-fg pointer-coarse:-my-3.5 pointer-coarse:py-3.5">
          {rest ? tx("{0} más en Hoy", rest) : tx("Ver tablero")}
        </Link>
      }
    >
      {top.length ? (
        <ul className="-my-1.5">
          {top.map((t) => (
            <TaskRow key={t.id} t={t} onOpen={() => setEditing(t)} />
          ))}
        </ul>
      ) : (
        <div className="-mx-3 -mb-1">
          <p className="px-3 pb-2 text-sm text-muted">{tx("La columna Hoy está vacía.")}</p>
          <QuickAdd plain defaults={{ project: MAIN, column: TODAY }} placeholder={tx("Añadir a la columna Hoy")} />
        </div>
      )}
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}
