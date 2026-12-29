import { useRef, useState, type PointerEvent } from "react";
import type { Item } from "@/lib/os";
import { newId, patch } from "@/lib/store";
import { columnOf } from "@/lib/tasks";
import { MoreIcon, PlusIcon } from "../icons";
import { inputCls } from "../ui";
import { moveTask } from "./actions";
import { startDrag, useDragging } from "./drag";
import { Fold, QuickAdd, TaskCheck, TaskMeta, TaskRow } from "./parts";
import { ColumnModal } from "./ProjectModals";
import { tx } from "@/lib/i18n";

/** Where the dragged card would land: before a card, or at the end of the column. */
type Target = { col: string; before?: string };

const newestFirst = (a: Item<"task">, b: Item<"task">) => b.done!.localeCompare(a.done!);

export function Board({ project, tasks, onOpen }: { project: Item<"project">; tasks: Item<"task">[]; onOpen: (t: Item<"task">) => void }) {
  const board = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; to: Target } | null>(null);
  const [column, setColumn] = useState<string | null>(null);
  useDragging();
  const openIn = (col: string) => tasks.filter((t) => !t.done && columnOf(t, project) === col);

  function find(x: number, y: number, id: string): Target {
    const cols = [...board.current!.querySelectorAll<HTMLElement>("[data-col]")];
    const away = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return Math.max(r.left - x, x - r.right, 0);
    };
    const col = cols.reduce((a, b) => (away(b) < away(a) ? b : a));
    const before = [...col.querySelectorAll<HTMLElement>("[data-card]")].find((c) => {
      const r = c.getBoundingClientRect();
      return c.dataset.card !== id && y < r.top + r.height / 2;
    });
    return { col: col.dataset.col!, before: before?.dataset.card };
  }

  function grab(e: PointerEvent<HTMLElement>, t: Item<"task">) {
    let to: Target;
    startDrag(e, {
      source: e.currentTarget,
      scrollers: () => [{ el: board.current }, { el: document.getElementById("main"), bottom: document.getElementById("tabs")?.offsetHeight }],
      move: (x, y) => {
        to = find(x, y, t.id);
        setDrag((old) => (old?.to.col === to.col && old.to.before === to.before ? old : { id: t.id, to }));
      },
      drop: () => {
        const rest = openIn(to.col).filter((x) => x.id !== t.id);
        const i = rest.findIndex((x) => x.id === to.before);
        moveTask(t.id, project.id, to.col, rest, i < 0 ? rest.length : i);
      },
      end: () => setDrag(null),
    });
  }

  return (
    <div
      ref={board}
      className={`-mx-4 flex scroll-px-4 items-start gap-4 overflow-x-auto px-4 pb-4 md:-mx-6 md:gap-5 md:px-6 ${drag ? "" : "max-md:snap-x max-md:snap-mandatory"}`}
    >
      {project.columns.map((c) => {
        const open = openIn(c.id);
        const done = tasks.filter((t) => t.done && columnOf(t, project) === c.id).sort(newestFirst);
        const here = drag?.to.col === c.id;
        return (
          <section key={c.id} data-col={c.id} aria-label={c.name} className="w-[85vw] shrink-0 snap-start md:w-72">
            <header className="mb-2 flex items-center gap-2">
              <h2 className="min-w-0 truncate text-sm font-medium">{c.name}</h2>
              <span className="num text-xs text-faint">{open.length}</span>
              <button
                type="button"
                aria-label={tx("Opciones de {0}", c.name)}
                onClick={() => setColumn(c.id)}
                className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint hover:bg-hover hover:text-fg max-md:h-11 max-md:w-11"
              >
                <MoreIcon size={16} />
              </button>
            </header>
            <ul>
              {open.map((t) => (
                <li key={t.id} className="relative pb-2">
                  {here && drag.to.before === t.id && <DropLine className="-top-[5px]" />}
                  <div
                    data-card={t.id}
                    onPointerDown={(e) => grab(e, t)}
                    className={`relative flex items-start gap-3 rounded-xl border border-line bg-surface p-3 select-none [-webkit-touch-callout:none] hover:border-line-strong ${drag?.id === t.id ? "opacity-40" : ""}`}
                  >
                    <span className="relative z-10 flex">
                      <TaskCheck t={t} size={18} />
                    </span>
                    <button type="button" onClick={() => onOpen(t)} className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-xl">
                      <span className="block text-sm leading-[1.35] break-words">{t.title}</span>
                      {t.notes && <span className="mt-1 block truncate text-xs text-muted">{t.notes.split("\n")[0]}</span>}
                      <TaskMeta t={t} />
                    </button>
                  </div>
                </li>
              ))}
              <li className="relative" aria-hidden>
                {here && !drag.to.before && <DropLine className="-top-[5px]" />}
              </li>
            </ul>
            <QuickAdd plain defaults={{ project: project.id, column: c.id }} />
            {done.length > 0 && (
              <Fold label={tx("Completadas ({0})", done.length)}>
                <ul className="px-1">
                  {done.map((t) => (
                    <TaskRow key={t.id} t={t} onOpen={() => onOpen(t)} />
                  ))}
                </ul>
              </Fold>
            )}
          </section>
        );
      })}
      <AddColumn project={project} />
      {column && <ColumnModal project={project} column={column} onClose={() => setColumn(null)} />}
    </div>
  );
}

const DropLine = ({ className }: { className: string }) => (
  <div className={`pointer-events-none absolute inset-x-0 z-50 h-0.5 rounded-full bg-accent ${className}`} />
);

function AddColumn({ project }: { project: Item<"project"> }) {
  const [name, setName] = useState<string | null>(null);
  function add() {
    if (name?.trim()) patch("project", project.id, { columns: [...project.columns, { id: newId(), name: name.trim() }] });
    setName(null);
  }
  return (
    <div className="w-[60vw] shrink-0 snap-start md:w-56">
      {name === null ? (
        <button
          type="button"
          onClick={() => setName("")}
          className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-sm text-faint hover:bg-hover hover:text-fg max-md:h-11"
        >
          <PlusIcon size={16} />
          {tx("Añadir columna")}
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={add}
            onKeyDown={(e) => e.key === "Escape" && setName(null)}
            placeholder={tx("Nombre de la columna")}
            aria-label={tx("Nombre de la columna")}
            className={inputCls}
          />
        </form>
      )}
    </div>
  );
}
