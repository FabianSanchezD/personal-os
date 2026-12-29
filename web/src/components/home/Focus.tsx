import { useState } from "react";
import { Check } from "@/components/kit";
import { complete } from "@/components/tasks/actions";
import { tx } from "@/lib/i18n";
import { colorVar, type Item } from "@/lib/os";
import { useItem, useItems, upsert } from "@/lib/store";
import { byUrgency, toggleTask } from "@/lib/tasks";

/** The one thing for the day: a task, or something typed. */
export function Focus({ today }: { today: string }) {
  const day = useItem("day", today);
  const tasks = useItems("task");
  const projects = useItems("project");
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");

  const task = tasks.find((t) => t.id === day?.focus);
  // An id whose task was deleted counts as no focus. Typed text always starts with a capital, so it can't look like one.
  const title = task?.title ?? (day?.focus && !/^[a-z0-9]{1,10}$/.test(day.focus) ? day.focus : undefined);
  const done = task ? !!task.done || !!day?.[`t:${task.id}`] : !!day?.focusDone;

  const choose = (focus: string | null) => {
    upsert("day", today, { focus, focusDone: null });
    setEditing(false);
    setText("");
  };

  const open = tasks.filter((t) => !t.done && t.id !== task?.id).sort(byUrgency);
  const due = open.filter((t) => t.due && t.due <= today);
  const options = (due.length ? due : open).slice(0, 3);

  return (
    <section aria-label={tx("Enfoque de hoy")} className="rounded-2xl border border-line bg-surface p-4 md:p-5">
      <div className="flex min-h-6 items-center justify-between">
        <h2 className="text-sm text-muted">{tx("Enfoque de hoy")}</h2>
        {title && (
          <button onClick={() => setEditing(!editing)} className="-my-2 -mr-2 rounded-md px-2 py-2 text-xs text-muted hover:text-fg pointer-coarse:py-3.5">
            {editing ? tx("Cancelar") : tx("Cambiar")}
          </button>
        )}
      </div>
      {title && !editing ? (
        <div className="mt-2 flex items-start gap-3.5">
          <span className="flex pt-0.5 pointer-coarse:[&>button]:-m-3.5 pointer-coarse:[&>button]:p-3.5">
            <Check
              on={done}
              size={26}
              label={tx("Completar: {0}", title)}
              onClick={() => {
                if (!task) upsert("day", today, { focusDone: done ? null : 1 });
                else if (!done) complete(task);
                else if (task.done) toggleTask(task);
              }}
            />
          </span>
          <div className="min-w-0">
            <p className={`text-xl font-medium tracking-tight text-balance break-words md:text-2xl ${done ? "text-muted line-through decoration-1" : ""}`}>{title}</p>
            <Detail task={task} done={done} projects={projects} />
          </div>
        </div>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const t = text.trim();
              if (t) choose(t[0].toUpperCase() + t.slice(1));
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              autoFocus={editing}
              enterKeyHint="done"
              aria-label={tx("Enfoque de hoy")}
              placeholder={tx("¿Qué es lo más importante?")}
              className="mt-1 w-full border-b border-line bg-transparent py-2 text-lg tracking-tight placeholder:text-faint md:text-xl"
            />
          </form>
          {options.length > 0 && (
            <ul className="mt-2">
              {options.map((t) => (
                <li key={t.id}>
                  <button onClick={() => choose(t.id)} className="-mx-2 flex min-h-9 w-[calc(100%+1rem)] items-center rounded-lg px-2 text-left text-sm text-muted hover:bg-hover hover:text-fg pointer-coarse:min-h-11">
                    <span className="truncate">{t.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {editing && (
            <button onClick={() => choose(null)} className="-mx-2 mt-1 rounded-lg px-2 py-2 text-xs text-muted hover:text-fg pointer-coarse:py-3.5">
              {tx("Quitar el enfoque")}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Detail({ task, done, projects }: { task: Item<"task"> | undefined; done: boolean; projects: Item<"project">[] }) {
  if (done) return <p className="mt-1 text-xs text-muted">{tx("Hecho")}</p>;
  if (!task) return null;
  const project = projects.find((p) => p.id === task.project);
  const steps = task.steps?.length ? tx("{0} de {1} pasos", task.steps.filter((s) => s.done).length, task.steps.length) : "";
  if (!project && !steps && !task.time) return null;
  return (
    <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-muted">
      {task.time && <span className="num">{task.time}</span>}
      {project && (
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: colorVar(project.color) }} />
          {project.name}
        </span>
      )}
      {steps && <span>{steps}</span>}
    </p>
  );
}
