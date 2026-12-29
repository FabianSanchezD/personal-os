import { useState, type FormEvent } from "react";
import type { Color, Item } from "@/lib/os";
import { go } from "@/lib/route";
import { create, nextOrder, patch, patchMany, useItems } from "@/lib/store";
import { ColorPicker } from "../kit";
import { toast } from "../Toast";
import { Button, Field, inputCls, Modal } from "../ui";
import { columnOf, deleteColumn, deleteProject, neighbour, newColumns, shifted } from "./actions";

const count = (n: number) => (n === 1 ? "1 tarea" : `${n} tareas`);

export function ProjectModal({ project, onClose }: { project?: Item<"project">; onClose: () => void }) {
  const projects = useItems("project");
  const tasks = useItems("task").filter((t) => t.project === project?.id).length;
  const [name, setName] = useState(project?.name ?? "");
  const [color, setColor] = useState<Color>(project?.color ?? "indigo");
  const [deleting, setDeleting] = useState(false);
  const peers = projects.filter((p) => !p.archived);
  const at = peers.findIndex((p) => p.id === project?.id);

  function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (project) patch("project", project.id, { name: name.trim(), color });
    else go(`/tareas/${create("project", { name: name.trim(), color, order: nextOrder(projects), columns: newColumns() })}`);
    onClose();
  }
  const move = (by: number) => patchMany("project", shifted(peers, at, by).map((p, n) => ({ id: p.id, d: { order: n + 1 } })));
  function del(keep: boolean) {
    onClose();
    go("/tareas", true);
    deleteProject(project!, keep);
  }
  function archive() {
    const on = !project!.archived;
    onClose();
    patch("project", project!.id, { archived: on || null });
    if (on) go("/tareas", true);
    toast(on ? "Proyecto archivado" : "Proyecto recuperado", () => patch("project", project!.id, { archived: !on || null }));
  }

  if (project && deleting) {
    return (
      <Modal open onClose={onClose} title={`Borrar ${project.name}`}>
        <p className="text-sm text-muted">
          Tiene {count(tasks)}, contando las completadas. Puedes pasarlas a la bandeja o borrarlas con el proyecto.
        </p>
        <div className="mt-5 flex flex-col gap-2 *:h-11 md:*:h-9">
          <Button onClick={() => del(true)}>Pasar a la bandeja y borrar el proyecto</Button>
          <Button variant="danger" onClick={() => del(false)}>
            Borrar el proyecto y {count(tasks)}
          </Button>
          <Button variant="ghost" onClick={() => setDeleting(false)}>
            Volver
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title={project ? "Editar proyecto" : "Nuevo proyecto"}>
      <form className="space-y-4" onSubmit={save}>
        <Field label="Nombre">
          <input autoFocus={!project} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <ColorPicker value={color} onChange={setColor} />
        {at >= 0 && peers.length > 1 && (
          <div className="flex items-center justify-between gap-3 text-xs text-muted">
            <span className="num">
              Posición {at + 1} de {peers.length}
            </span>
            <span className="flex gap-2">
              <Button type="button" variant="ghost" disabled={at === 0} className="disabled:opacity-40 max-md:h-11" onClick={() => move(-1)}>
                Antes
              </Button>
              <Button type="button" variant="ghost" disabled={at === peers.length - 1} className="disabled:opacity-40 max-md:h-11" onClick={() => move(1)}>
                Después
              </Button>
            </span>
          </div>
        )}
        <div className="flex items-center gap-2 pt-1 max-md:*:h-11">
          {project && (
            <>
              <Button type="button" variant="danger" onClick={() => (tasks ? setDeleting(true) : del(true))}>
                Borrar
              </Button>
              <Button type="button" variant="ghost" onClick={archive}>
                {project.archived ? "Recuperar" : "Archivar"}
              </Button>
            </>
          )}
          <Button type="submit" disabled={!name.trim()} className="ml-auto">
            {project ? "Guardar" : "Crear proyecto"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function ColumnModal({ project, column, onClose }: { project: Item<"project">; column: string; onClose: () => void }) {
  const at = project.columns.findIndex((c) => c.id === column);
  const [name, setName] = useState(project.columns[at]?.name ?? "");
  const tasks = useItems("task").filter((t) => t.project === project.id && columnOf(t, project) === column).length;
  const to = neighbour(project, column);
  const last = project.columns.length - 1;
  const move = (by: number) => patch("project", project.id, { columns: shifted(project.columns, at, by) });

  return (
    <Modal open onClose={onClose} title="Columna">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          patch("project", project.id, { columns: project.columns.map((c) => (c.id === column ? { ...c, name: name.trim() } : c)) });
          onClose();
        }}
      >
        <Field label="Nombre">
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <div className="flex gap-2 max-md:*:h-11">
          <Button type="button" variant="ghost" disabled={at <= 0} className="flex-1 disabled:opacity-40" onClick={() => move(-1)}>
            Mover a la izquierda
          </Button>
          <Button type="button" variant="ghost" disabled={at === last} className="flex-1 disabled:opacity-40" onClick={() => move(1)}>
            Mover a la derecha
          </Button>
        </div>
        <p className="text-xs text-muted">
          {!last ? "Es la única columna, así que no se puede borrar." : tasks ? `Al borrarla, ${count(tasks)} ${tasks === 1 ? "pasa" : "pasan"} a ${to.name}.` : "Está vacía."}
        </p>
        <div className="flex justify-between gap-2 max-md:*:h-11">
          <Button
            type="button"
            variant="danger"
            disabled={!last}
            className="disabled:opacity-40"
            onClick={() => {
              onClose();
              deleteColumn(project, column);
            }}
          >
            Borrar columna
          </Button>
          <Button type="submit" disabled={!name.trim()}>
            Guardar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
