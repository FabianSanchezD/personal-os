import { useState, type ReactNode } from "react";
import { inline, relDate, shortDate } from "@/lib/dates";
import { useToday } from "@/lib/now";
import { colorVar, type Item, type Task } from "@/lib/os";
import { parseQuick, type Quick } from "@/lib/quickadd";
import { repeatText } from "@/lib/repeat";
import { create, getItems, nextOrder, useItems } from "@/lib/store";
import { CheckIcon, ChevronIcon, PlusIcon, RefreshIcon } from "../icons";
import { Check } from "../kit";
import { toast } from "../Toast";
import { complete } from "./actions";
import { tx } from "@/lib/i18n";

export const PRIORITY = { 1: "var(--down)", 2: "var(--c-amber)", 3: "var(--c-blue)", 4: "var(--faint)" };

export function TaskCheck({ t, size }: { t: Item<"task">; size?: number }) {
  return (
    <Check
      on={!!t.done}
      size={size}
      color={PRIORITY[t.priority ?? 4]}
      label={`${t.done ? tx("Reabrir") : tx("Completar")}: ${t.title}`}
      onClick={() => complete(t)}
    />
  );
}

export function Dot({ color }: { color: string }) {
  return <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />;
}

/** Date, priority, steps and repetition in one line; nothing when the task has none. */
export function TaskMeta({ t, hideDay, project }: { t: Item<"task">; hideDay?: boolean; project?: Item<"project"> }) {
  const today = useToday();
  const late = !t.done && !!t.due && t.due < today;
  const day = t.due && !hideDay ? relDate(t.due) : "";
  const steps = t.steps?.length ?? 0;
  if (!day && !t.time && (t.priority ?? 4) === 4 && !steps && !t.repeat && !project) return null;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      {(day || t.time) && (
        <span className={late ? "text-down" : ""}>
          {day && day[0].toUpperCase() + day.slice(1)} {t.time && <span className="num">{t.time}</span>}
        </span>
      )}
      {(t.priority ?? 4) < 4 && (
        <span className="num" style={{ color: PRIORITY[t.priority!] }} aria-label={tx("Prioridad {0}", t.priority)}>
          P{t.priority}
        </span>
      )}
      {steps > 0 && (
        <span className="num flex items-center gap-1" aria-label={tx("{0} de {1} pasos", t.steps!.filter((s) => s.done).length, steps)}>
          <CheckIcon size={12} />
          {t.steps!.filter((s) => s.done).length}/{steps}
        </span>
      )}
      {t.repeat && (
        <span className="flex items-center gap-1">
          <RefreshIcon size={12} />
          {repeatText(t.repeat)}
        </span>
      )}
      {project && (
        <span className="flex min-w-0 items-center gap-1.5">
          <Dot color={colorVar(project.color)} />
          <span className="truncate">{project.name}</span>
        </span>
      )}
    </span>
  );
}

export function TaskRow({ t, onOpen, ...meta }: { t: Item<"task">; onOpen: () => void; hideDay?: boolean; project?: Item<"project"> }) {
  return (
    <li className="flex items-start gap-3 border-b border-line py-2.5 last:border-0 max-md:py-3">
      <TaskCheck t={t} />
      <button type="button" onClick={onOpen} className="-my-2.5 min-w-0 flex-1 py-2.5 text-left max-md:-my-3 max-md:py-3">
        <span className={`block text-sm break-words ${t.done ? "text-faint line-through" : ""}`}>{t.title}</span>
        <TaskMeta t={t} {...meta} />
      </button>
    </li>
  );
}

export function Fold({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-8 items-center gap-1 text-xs text-muted hover:text-fg max-md:h-11"
      >
        <span className={open ? "" : "-rotate-90"}>
          <ChevronIcon size={16} />
        </span>
        {label}
      </button>
      {open && children}
    </div>
  );
}

/** What was read from the text of a task. */
export function Understood({ q, project }: { q: Quick; project?: string }) {
  return (
    <div role="status" className="flex flex-wrap gap-x-3 px-3 text-xs text-accent-ink">
      {(q.due || q.time) && (
        <span className="pt-1.5">
          {q.due && fullDate(q.due)} {q.time && <span className="num">{q.time}</span>}
        </span>
      )}
      {q.repeat && <span className="pt-1.5">{repeatText(q.repeat)}</span>}
      {q.priority && (
        <span className="num pt-1.5" style={{ color: PRIORITY[q.priority] }}>
          P{q.priority}
        </span>
      )}
      {project && <span className="pt-1.5">{project}</span>}
    </div>
  );
}

/** "Thursday, 31 Dec": the name alone would leave the week in doubt. */
const fullDate = (d: string) => (relDate(d) === shortDate(d) ? shortDate(d) : `${relDate(d)}, ${shortDate(d)}`);

/** Adds tasks from one line of text and shows what it understood. `defaults` fill what the text doesn't say. */
export function QuickAdd({ defaults, placeholder = tx("Añadir tarea"), plain }: { defaults?: Partial<Task>; placeholder?: string; plain?: boolean }) {
  const [text, setText] = useState("");
  const today = useToday();
  const projects = useItems("project").filter((p) => !p.archived);
  const q = parseQuick(text, today, projects);
  const target = projects.find((p) => p.id === q.project);

  function add() {
    if (!q.title) return;
    const place = target && target.id !== defaults?.project ? { project: target.id, column: target.columns[0]?.id } : {};
    const task = { ...defaults, ...Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined)), ...place, title: q.title };
    create("task", { ...task, order: nextOrder(getItems("task")), created: new Date().toISOString() });
    // It may have landed somewhere that isn't on screen.
    if (place.project) toast(tx("Añadida a {0}", target!.name));
    else if (defaults?.due && q.due && q.due !== defaults.due) toast(tx("Añadida para {0}", inline(relDate(q.due))));
    setText("");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <label
        className={`flex h-11 items-center gap-2 rounded-lg border px-3 text-faint focus-within:border-line-strong ${plain ? "border-transparent hover:bg-hover focus-within:bg-surface md:h-9" : "border-line bg-surface"}`}
      >
        <PlusIcon size={16} />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          enterKeyHint="done"
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-faint"
        />
      </label>
      <Understood q={q} project={target?.name} />
    </form>
  );
}
