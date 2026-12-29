import { useState, type FormEvent } from "react";
import type { Color, Item } from "@/lib/os";
import { go } from "@/lib/route";
import { create, nextOrder, patch, patchMany, useItems } from "@/lib/store";
import { columnOf, MAIN, newColumns, TODAY } from "@/lib/tasks";
import { ColorPicker } from "../kit";
import { toast } from "../Toast";
import { Button, Field, inputCls, Modal } from "../ui";
import { deleteColumn, deleteProject, neighbour, shifted } from "./actions";
import { tx } from "@/lib/i18n";

const count = (n: number) => (n === 1 ? tx("1 tarea") : tx("{0} tareas", n));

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
    toast(on ? tx("Proyecto archivado") : tx("Proyecto recuperado"), () => patch("project", project!.id, { archived: !on || null }));
  }

  if (project && deleting) {
    return (
      <Modal open onClose={onClose} title={tx("Borrar {0}", project.name)}>
        <p className="text-sm text-muted">
          {tx("Tiene")} {count(tasks)}{tx(", contando las completadas. Puedes pasarlas a la bandeja o borrarlas con el proyecto.")}
        </p>
        <div className="mt-5 flex flex-col gap-2 *:h-11 md:*:h-9">
          <Button onClick={() => del(true)}>{tx("Pasar a la bandeja y borrar el proyecto")}</Button>
          <Button variant="danger" onClick={() => del(false)}>
            {tx("Borrar el proyecto y")} {count(tasks)}
          </Button>
          <Button variant="ghost" onClick={() => setDeleting(false)}>
            {tx("Volver")}
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title={project ? tx("Editar proyecto") : tx("Nuevo proyecto")}>
      <form className="space-y-4" onSubmit={save}>
        <Field label={tx("Nombre")}>
          <input autoFocus={!project} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <ColorPicker value={color} onChange={setColor} />
        {at >= 0 && peers.length > 1 && (
          <div className="flex items-center justify-between gap-3 text-xs text-muted">
            <span className="num">
              {tx("Posición")} {at + 1} {tx("de")} {peers.length}
            </span>
            <span className="flex gap-2">
              <Button type="button" variant="ghost" disabled={at === 0} className="disabled:opacity-40 max-md:h-11" onClick={() => move(-1)}>
                {tx("Antes")}
              </Button>
              <Button type="button" variant="ghost" disabled={at === peers.length - 1} className="disabled:opacity-40 max-md:h-11" onClick={() => move(1)}>
                {tx("Después")}
              </Button>
            </span>
          </div>
        )}
        <div className="flex items-center gap-2 pt-1 max-md:*:h-11">
          {project && project.id !== MAIN && (
            <>
              <Button type="button" variant="danger" onClick={() => (tasks ? setDeleting(true) : del(true))}>
                {tx("Borrar")}
              </Button>
              <Button type="button" variant="ghost" onClick={archive}>
                {project.archived ? tx("Recuperar") : tx("Archivar")}
              </Button>
            </>
          )}
          <Button type="submit" disabled={!name.trim()} className="ml-auto">
            {project ? tx("Guardar") : tx("Crear proyecto")}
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
  const fixed = project.id === MAIN && column === TODAY;
  const move = (by: number) => patch("project", project.id, { columns: shifted(project.columns, at, by) });

  return (
    <Modal open onClose={onClose} title={tx("Columna")}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          patch("project", project.id, { columns: project.columns.map((c) => (c.id === column ? { ...c, name: name.trim() } : c)) });
          onClose();
        }}
      >
        <Field label={tx("Nombre")}>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <div className="flex gap-2 max-md:*:h-11">
          <Button type="button" variant="ghost" disabled={at <= 0} className="flex-1 disabled:opacity-40" onClick={() => move(-1)}>
            {tx("Mover a la izquierda")}
          </Button>
          <Button type="button" variant="ghost" disabled={at === last} className="flex-1 disabled:opacity-40" onClick={() => move(1)}>
            {tx("Mover a la derecha")}
          </Button>
        </div>
        <p className="text-xs text-muted">
          {fixed ? tx("Esta columna es fija: sus tres primeras tareas son el enfoque de hoy en Inicio.") : !last ? tx("Es la única columna, así que no se puede borrar.") : tasks ? tx("Al borrarla, {0} {1} a {2}.", count(tasks), tasks === 1 ? tx("pasa") : tx("pasan"), to.name) : tx("Está vacía.")}
        </p>
        <div className="flex justify-between gap-2 max-md:*:h-11">
          <Button
            type="button"
            variant="danger"
            disabled={!last || fixed}
            className="disabled:opacity-40"
            onClick={() => {
              onClose();
              deleteColumn(project, column);
            }}
          >
            {tx("Borrar columna")}
          </Button>
          <Button type="submit" disabled={!name.trim()}>
            {tx("Guardar")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
