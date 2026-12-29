import { useEffect, useRef, useState, type ReactNode } from "react";
import { Board } from "@/components/tasks/Board";
import { Dot, Fold, QuickAdd, TaskRow } from "@/components/tasks/parts";
import { ProjectModal } from "@/components/tasks/ProjectModals";
import { TaskEditor, type Editing } from "@/components/tasks/TaskEditor";
import { PlusIcon } from "@/components/icons";
import { Empty, Link, Page } from "@/components/kit";
import { Button } from "@/components/ui";
import { addDays, relDate, shortDate, ymd } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import { colorVar, type Item } from "@/lib/os";
import { useRoute } from "@/lib/route";
import { useItems, useSync } from "@/lib/store";
import { byUrgency } from "@/lib/tasks";

type T = Item<"task">;
type P = Item<"project">;

export function Tasks() {
  const [, at = ""] = useRoute();
  const tasks = useItems("task");
  const projects = useItems("project");
  const loading = useSync() === "loading";
  const [editing, setEditing] = useState<Editing | null>(null);
  const [modal, setModal] = useState<"new" | "edit" | null>(null);
  const project = projects.find((p) => p.id === at);
  // Tasks of a project that no longer exists belong to the inbox.
  const inbox = tasks.filter((t) => !projects.some((p) => p.id === t.project));

  return (
    <Page
      title={tx("Tareas")}
      wide
      actions={
        project && (
          <Button variant="ghost" className="max-md:h-11" onClick={() => setModal("edit")}>
            {tx("Editar proyecto")}
          </Button>
        )
      }
    >
      <Tabs at={at} tasks={tasks} inbox={inbox} projects={projects} onNew={() => setModal("new")} />
      {at === "" ? (
        <Dated all tasks={tasks.filter((t) => t.due || !projects.find((p) => p.id === t.project)?.archived)} projects={projects} onOpen={setEditing} />
      ) : at === "hoy" ? (
        <Dated tasks={tasks} projects={projects} onOpen={setEditing} />
      ) : at === "inbox" ? (
        <Inbox tasks={inbox} onOpen={setEditing} />
      ) : project ? (
        <Board key={at} project={project} tasks={tasks.filter((t) => t.project === at)} onOpen={setEditing} />
      ) : (
        !loading && (
          <Empty action={<Link to="/tareas/hoy" className="py-3 text-fg underline underline-offset-4">{tx("Ver las tareas de hoy")}</Link>}>
            {tx("Este proyecto ya no existe.")}
          </Empty>
        )
      )}
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
      {modal && <ProjectModal project={modal === "edit" ? project : undefined} onClose={() => setModal(null)} />}
    </Page>
  );
}

function Tabs({ at, tasks, inbox, projects, onNew }: { at: string; tasks: T[]; inbox: T[]; projects: P[]; onNew: () => void }) {
  const today = useToday();
  const nav = useRef<HTMLElement>(null);
  const [archived, setArchived] = useState(false);
  const old = projects.filter((p) => p.archived);
  const showOld = archived || old.some((p) => p.id === at);
  const open = (l: T[]) => l.filter((t) => !t.done).length;

  useEffect(() => {
    const tab = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (tab) nav.current!.scrollLeft = tab.offsetLeft - (nav.current!.clientWidth - tab.offsetWidth) / 2;
  }, [at, projects.length]);

  const tab = (id: string, label: string, n: number, color?: string) => (
    <Link
      key={id}
      to={id ? `/tareas/${id}` : "/tareas"}
      aria-current={at === id ? "page" : undefined}
      className={`flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm whitespace-nowrap md:h-8 ${at === id ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
    >
      {color && <Dot color={color} />}
      {label}
      {n > 0 && <span className="num text-xs text-faint">{n}</span>}
    </Link>
  );
  const button = "flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm whitespace-nowrap text-faint hover:bg-hover hover:text-fg md:h-8";

  return (
    <nav ref={nav} aria-label={tx("Proyectos")} className="relative -mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] md:-mx-6 md:px-6">
      {tab("", tx("Lista"), open(tasks.filter((t) => t.due || !old.some((p) => p.id === t.project))))}
      {tab("hoy", tx("Hoy"), open(tasks.filter((t) => t.due && t.due <= today)))}
      {tab("inbox", tx("Bandeja"), open(inbox))}
      {projects.filter((p) => !p.archived || showOld).map((p) => tab(p.id, p.name, open(tasks.filter((t) => t.project === p.id)), colorVar(p.color)))}
      <button type="button" onClick={onNew} className={button}>
        <PlusIcon size={16} />
        {tx("Proyecto")}
      </button>
      {old.length > 0 && !showOld && (
        <button type="button" onClick={() => setArchived(true)} className={button}>
          {tx("Archivados (")}{old.length})
        </button>
      )}
    </nav>
  );
}

function Group({ title, note, late, children }: { title: string; note?: string; late?: boolean; children: ReactNode }) {
  return (
    <section>
      <h2 className={`flex items-baseline gap-2 border-b border-line-strong pb-2 text-sm font-medium ${late ? "text-down" : ""}`}>
        {title}
        {note && <span className="text-xs font-normal text-muted">{note}</span>}
      </h2>
      <ul>{children}</ul>
    </section>
  );
}

/** Tasks by day: up to a week ahead, or every pending one with `all`. */
function Dated({ all, tasks, projects, onOpen }: { all?: boolean; tasks: T[]; projects: P[]; onOpen: (t: T) => void }) {
  const today = useToday();
  const pending = tasks.filter((t) => !t.done).sort(byUrgency);
  const open = pending.filter((t) => t.due);
  const later = all ? open.filter((t) => t.due! > addDays(today, 7)) : [];
  const undated = all ? pending.filter((t) => !t.due) : [];
  const late = open.filter((t) => t.due! < today);
  const now = open.filter((t) => t.due === today);
  const done = tasks.filter((t) => t.done && ymd(new Date(t.done)) === today);
  const next = [1, 2, 3, 4, 5, 6, 7].map((n) => addDays(today, n)).map((day) => ({ day, list: open.filter((t) => t.due === day) }));
  const row = (hideDay: boolean) => (t: T) => (
    <TaskRow key={t.id} t={t} hideDay={hideDay} project={projects.find((p) => p.id === t.project)} onOpen={() => onOpen(t)} />
  );

  return (
    <div className="max-w-3xl space-y-7">
      {all ? <QuickAdd /> : <QuickAdd defaults={{ due: today }} placeholder={tx("Añadir tarea para hoy")} />}
      {all && !pending.length && <Empty>{tx("No hay tareas pendientes.")}</Empty>}
      {late.length > 0 && (
        <Group title={tx("Vencidas")} late>
          {late.map(row(false))}
        </Group>
      )}
      {(!all || now.length > 0) && (
        <Group title={tx("Hoy")} note={shortDate(today)}>
          {now.length ? now.map(row(true)) : <li className="py-3 text-sm text-muted">{tx("Nada pendiente para hoy.")}</li>}
        </Group>
      )}
      {next.map(({ day, list }) => {
        if (!list.length) return null;
        const name = relDate(day);
        const date = shortDate(day);
        return (
          <Group key={day} title={name[0].toUpperCase() + name.slice(1)} note={name === date ? undefined : date}>
            {list.map(row(true))}
          </Group>
        );
      })}
      {later.length > 0 && <Group title={tx("Después")}>{later.map(row(false))}</Group>}
      {undated.length > 0 && <Group title={tx("Sin fecha")}>{undated.map(row(false))}</Group>}
      {done.length > 0 && (
        <Fold label={tx("Completadas hoy ({0})", done.length)}>
          <ul>{done.map(row(true))}</ul>
        </Fold>
      )}
    </div>
  );
}

function Inbox({ tasks, onOpen }: { tasks: T[]; onOpen: (t: T) => void }) {
  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done).sort((a, b) => b.done!.localeCompare(a.done!));
  const row = (t: T) => <TaskRow key={t.id} t={t} onOpen={() => onOpen(t)} />;
  return (
    <div className="max-w-3xl space-y-4">
      <QuickAdd placeholder={tx("Añadir tarea a la bandeja")} />
      {open.length ? <ul>{open.map(row)}</ul> : <Empty>{tx("Aquí caen las tareas que todavía no tienen proyecto.")}</Empty>}
      {done.length > 0 && (
        <Fold label={tx("Completadas ({0})", done.length)}>
          <ul>{done.map(row)}</ul>
        </Fold>
      )}
    </div>
  );
}
