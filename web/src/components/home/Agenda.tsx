import { useState } from "react";
import { Check } from "@/components/kit";
import { complete } from "@/components/tasks/actions";
import { QuickAdd } from "@/components/tasks/parts";
import { TaskEditor } from "@/components/tasks/TaskEditor";
import { hhmm, isOn, useEventColor, useEvents, type CalEvent } from "@/lib/calendar";
import { addDays, relDate, ymd } from "@/lib/dates";
import { useNow } from "@/lib/now";
import { colorVar, type Item } from "@/lib/os";
import { useItem, useItems } from "@/lib/store";
import { byUrgency, tasksDone } from "@/lib/tasks";
import { useTodayColumn } from "./Focus";
import { Block } from "./parts";
import { tx } from "@/lib/i18n";

const LIMIT = 8;
type Row = { time: string; event: CalEvent; task?: undefined } | { time: string; task: Item<"task">; event?: undefined };

/** Events and tasks of today in one list: whole-day first, then by hour, then what is late or has no hour. */
export function Agenda({ today }: { today: string }) {
  const now = useNow();
  const events = useEvents(today, addDays(today, 1)).filter((e) => isOn(e, today));
  const eventColor = useEventColor();
  const tasks = useItems("task");
  const projects = useItems("project");
  const day = useItem("day", today);
  const doneCount = tasksDone(day);
  const [editing, setEditing] = useState<Item<"task"> | null>(null);
  const [all, setAll] = useState(false);

  // The focus of the day is right above.
  const { top } = useTodayColumn();
  const due = tasks.filter((t) => !t.done && !top.some((x) => x.id === t.id) && t.due && t.due <= today).sort(byUrgency);
  const timed = due.filter((t) => t.due === today && t.time);
  const rows: Row[] = [
    ...events.filter((e) => e.allDay).map((event) => ({ time: "", event })),
    ...[
      ...events.filter((e) => !e.allDay).map((event) => ({ time: ymd(event.start) < today ? "00:00" : hhmm(event.start), event })),
      ...timed.map((task) => ({ time: task.time!, task })),
    ].sort((a, b) => a.time.localeCompare(b.time)),
    ...due.filter((t) => !timed.includes(t)).map((task) => ({ time: "", task })),
  ];
  // Finished events only take room once the list is long.
  const live = rows.length > LIMIT ? rows.filter((r) => !r.event || +r.event.end > now) : rows;
  const shown = all ? rows : live.slice(0, LIMIT);

  return (
    <Block title={tx("Hoy")} to="/planner" link="Planner" aside={doneCount ? `${doneCount} ${doneCount === 1 ? tx("hecha") : tx("hechas")}` : undefined}>
      <ul className="divide-y divide-line border-y border-line">
        {shown.map((r) =>
          r.event ? (
            <EventRow key={r.event.id} e={r.event} time={r.time} now={now} color={colorVar(eventColor(r.event))} />
          ) : (
            <li key={r.task.id} className="flex min-h-11 items-center gap-3 py-1.5">
              <Time>{r.time}</Time>
              <span className="flex pointer-coarse:[&>button]:-m-3.5 pointer-coarse:[&>button]:p-3.5">
                <Check on={false} color="var(--faint)" size={18} label={tx("Completar: {0}", r.task.title)} onClick={() => complete(r.task)} />
              </span>
              <button onClick={() => setEditing(r.task)} className="min-w-0 flex-1 text-left text-sm break-words pointer-coarse:min-h-11">
                {r.task.title}
              </button>
              <TaskNote t={r.task} today={today} project={projects.find((p) => p.id === r.task.project)} />
            </li>
          ),
        )}
        {!rows.length && <li className="py-3.5 text-sm text-muted">{doneCount ? tx("No queda nada para hoy.") : tx("Nada para hoy. Agrega una tarea o conecta tu calendario en Ajustes.")}</li>}
        <li>
          <QuickAdd plain defaults={{ due: today }} placeholder={tx("Agregar tarea para hoy")} />
        </li>
      </ul>
      {(all || rows.length > shown.length) && (
        <button onClick={() => setAll(!all)} className="mt-1 py-2 text-xs text-muted hover:text-fg pointer-coarse:py-3.5">
          {all ? tx("Mostrar menos") : tx("Mostrar {0} más", rows.length - shown.length)}
        </button>
      )}
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
    </Block>
  );
}

const Time = ({ children }: { children: string }) => <span className="num w-11 shrink-0 text-right text-xs text-muted">{children}</span>;

function TaskNote({ t, today, project }: { t: Item<"task">; today: string; project?: Item<"project"> }) {
  if (t.due! < today) return <span className="shrink-0 text-xs text-down">{relDate(t.due!) === tx("Ayer") ? tx("Desde ayer") : tx("Desde el {0}", relDate(t.due!))}</span>;
  if (!project) return null;
  return (
    <span className="flex max-w-[35%] shrink-0 items-center gap-1.5 text-xs text-muted">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: colorVar(project.color) }} />
      <span className="truncate">{project.name}</span>
    </span>
  );
}

function EventRow({ e, time, now, color }: { e: CalEvent; time: string; now: number; color: string }) {
  const past = +e.end <= now;
  const current = !e.allDay && +e.start <= now && !past;
  const note = e.allDay ? tx("Todo el día") : current ? tx("Hasta las {0}", hhmm(e.end)) : e.location;
  return (
    <li className={`flex min-h-11 items-center gap-3 py-1.5 ${past ? "text-muted" : ""}`}>
      <Time>{time}</Time>
      <span className="flex w-[18px] shrink-0 justify-center" aria-hidden>
        <span className="h-4 w-1 rounded-full" style={{ background: color, opacity: past ? 0.4 : 1 }} />
      </span>
      <span className="min-w-0 flex-1 text-sm break-words">
        {e.title}
        {past && <span className="sr-only">{tx(", terminó")}</span>}
      </span>
      {note && !past && <span className={`max-w-[35%] shrink-0 truncate text-xs ${current ? "text-accent-ink" : "text-muted"}`}>{note}</span>}
      {e.url && !past && (
        <a href={e.url} target="_blank" rel="noreferrer" aria-label={tx("Abrir {0}", e.title)} className="-my-1.5 -mr-1 shrink-0 rounded-md px-1 py-1.5 text-xs text-accent-ink hover:underline pointer-coarse:py-3.5">
          {tx("Abrir")}
        </a>
      )}
    </li>
  );
}
