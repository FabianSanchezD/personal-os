import { useState } from "react";
import { today } from "@/lib/dates";
import type { Item, Task } from "@/lib/os";
import { create, getItems, nextOrder, patch, useItems } from "@/lib/store";
import { CloseIcon, TrashIcon } from "../icons";
import { Check } from "../kit";
import { Button, Field, inputCls, Modal } from "../ui";
import { columnOf, complete, deleteTask, REPEAT } from "./actions";
import { PRIORITY } from "./parts";

/** What to edit: a task, or the starting fields of a new one (no id). */
export type Editing = Partial<Item<"task">>;

const FIELDS = ["title", "notes", "project", "column", "order", "due", "time", "priority", "repeat", "steps"] as const;

/** Closing an existing task keeps the changes; a new one is only created with its button. */
export function TaskEditor({ task, onClose }: { task: Editing; onClose: () => void }) {
  const [d, setD] = useState<Editing>(task);
  const [step, setStep] = useState("");
  const all = useItems("project");
  const projects = all.filter((p) => !p.archived || p.id === task.project);
  const project = projects.find((p) => p.id === d.project);
  const set = (x: Editing) => setD({ ...d, ...x });
  const steps = d.steps ?? [];
  const setSteps = (s: NonNullable<Task["steps"]>) => set({ steps: s.length ? s : undefined });

  function result(): Editing {
    const next = { ...d, title: d.title?.trim() || task.title, notes: d.notes?.trim() || undefined };
    if (step.trim()) next.steps = [...steps, { t: step.trim() }];
    // A time or a repetition needs a day.
    if (next.time || next.repeat) next.due ||= today();
    return next;
  }

  function save() {
    const next = result();
    if (task.id) {
      // Only what changed here, so edits from another device survive.
      const changed = FIELDS.filter((f) => JSON.stringify(next[f]) !== JSON.stringify(task[f]));
      if (changed.length) patch("task", task.id, Object.fromEntries(changed.map((f) => [f, next[f] ?? null])));
    } else {
      if (!next.title) return;
      create("task", { order: nextOrder(getItems("task")), created: new Date().toISOString(), ...next, title: next.title });
    }
    onClose();
  }

  return (
    <Modal open onClose={task.id ? save : onClose} title={task.id ? "Tarea" : "Nueva tarea"}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex items-center gap-3">
          {task.id && (
            <Check
              on={!!task.done}
              label={task.done ? "Reabrir tarea" : "Completar tarea"}
              onClick={() => {
                save();
                complete({ ...task, ...result() } as Item<"task">);
              }}
            />
          )}
          <input
            autoFocus={!task.id}
            value={d.title ?? ""}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="Qué hay que hacer"
            aria-label="Título"
            className={inputCls}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha">
            <input type="date" value={d.due ?? ""} onChange={(e) => set({ due: e.target.value || undefined })} className={inputCls} />
          </Field>
          <Field label="Hora">
            <input type="time" value={d.time ?? ""} onChange={(e) => set({ time: e.target.value || undefined })} className={inputCls} />
          </Field>
          <div className="col-span-2">
            <div className="mb-1 text-xs text-muted">Prioridad</div>
            <div role="group" aria-label="Prioridad" className="grid grid-cols-4 gap-2">
              {([1, 2, 3, 4] as const).map((p) => {
                const on = (d.priority ?? 4) === p;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    aria-label={`Prioridad ${p}`}
                    onClick={() => set({ priority: p === 4 ? undefined : p })}
                    className={`flex h-9 items-center justify-center gap-2 rounded-lg border text-sm max-md:h-11 ${on ? "border-line-strong bg-active text-fg" : "border-line text-muted hover:text-fg"}`}
                  >
                    <span className="size-2.5 rounded-full border-2" style={{ borderColor: PRIORITY[p], background: p < 4 ? PRIORITY[p] : undefined }} />
                    <span className="num">P{p}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <Field label="Se repite">
            <select value={d.repeat ?? ""} onChange={(e) => set({ repeat: (e.target.value || undefined) as Task["repeat"] })} className={inputCls}>
              <option value="">No</option>
              {Object.entries(REPEAT).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Proyecto">
            <select
              value={project?.id ?? ""}
              onChange={(e) => {
                const p = projects.find((x) => x.id === e.target.value);
                set({ project: p?.id, column: p?.columns[0]?.id, order: nextOrder(getItems("task")) });
              }}
              className={inputCls}
            >
              <option value="">Bandeja</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          {project && (
            <Field label={task.id ? "Mover a" : "Columna"}>
              <select
                value={columnOf(d, project)}
                onChange={(e) => set({ column: e.target.value, order: nextOrder(getItems("task")) })}
                className={inputCls}
              >
                {project.columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        <Field label="Notas">
          <textarea rows={3} value={d.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} className={`${inputCls} block resize-y`} />
        </Field>

        <div>
          <div className="mb-1 text-xs text-muted">Pasos</div>
          {steps.map((s, i) => (
            <div key={i} className="flex h-11 items-center gap-3 border-b border-line md:h-9">
              <Check
                on={!!s.done}
                size={16}
                label={s.t}
                onClick={() => setSteps(steps.map((x, n) => (n === i ? { t: x.t, ...(x.done ? {} : { done: true }) } : x)))}
              />
              <input
                value={s.t}
                aria-label={`Paso ${i + 1}`}
                onChange={(e) => setSteps(steps.map((x, n) => (n === i ? { ...x, t: e.target.value } : x)))}
                className={`h-full min-w-0 flex-1 bg-transparent text-sm ${s.done ? "text-faint line-through" : ""}`}
              />
              <button
                type="button"
                aria-label={`Quitar paso: ${s.t}`}
                onClick={() => setSteps(steps.filter((_, n) => n !== i))}
                className="-mr-2 flex h-full w-9 items-center justify-center text-faint hover:text-fg"
              >
                <CloseIcon size={14} />
              </button>
            </div>
          ))}
          <input
            value={step}
            onChange={(e) => setStep(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !step.trim()) return;
              e.preventDefault();
              setSteps([...steps, { t: step.trim() }]);
              setStep("");
            }}
            placeholder="Añadir paso"
            aria-label="Añadir paso"
            className="h-11 w-full bg-transparent text-sm placeholder:text-faint md:h-9"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          {task.id ? (
            <Button
              type="button"
              variant="danger"
              className="flex items-center gap-1.5 max-md:h-11"
              onClick={() => {
                onClose();
                deleteTask(task.id!);
              }}
            >
              <TrashIcon size={14} />
              Borrar
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" disabled={!d.title?.trim()} className="max-md:h-11">
            {task.id ? "Guardar" : "Crear tarea"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
