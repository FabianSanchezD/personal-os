import { useEffect, useState, useSyncExternalStore } from "react";
import { entriesOn, timeRange, toTime, type Entry } from "@/components/tasks/agenda";
import { Dot, QuickAdd, TaskCheck } from "@/components/tasks/parts";
import { TaskEditor, type Editing } from "@/components/tasks/TaskEditor";
import { WeekGrid, type DayData } from "@/components/tasks/WeekGrid";
import { ChevronIcon, PlusIcon } from "@/components/icons";
import { ColorPicker, Link, Page } from "@/components/kit";
import { capital } from "@/components/fitness/Picker";
import { Button, Modal, Segmented } from "@/components/ui";
import { seriesOf, useCalendars, useEventColor, useEvents, type CalEvent } from "@/lib/calendar";
import { addDays, daysBetween, MONTHS_LONG, shortDate, startOfWeek, WEEKDAYS, WEEKDAYS_LONG, weekday, ymd } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import { colorVar } from "@/lib/os";
import { remove, upsert, useItem, useItems } from "@/lib/store";
import { dayHabits } from "@/lib/streak";

const wide = matchMedia("(min-width: 768px)");
const useWide = () =>
  useSyncExternalStore(
    (l) => {
      wide.addEventListener("change", l);
      return () => wide.removeEventListener("change", l);
    },
    () => wide.matches,
  );

const longDate = (s: string) => `${WEEKDAYS_LONG[weekday(s)]} ${shortDate(s)}`;
const addMonths = (s: string, n: number) => ymd(new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1 + n, 1));

export function Planner() {
  const today = useToday();
  const desktop = useWide();
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<"week" | "month">("week");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [event, setEvent] = useState<CalEvent | null>(null);
  const date = picked ?? today;
  const month = desktop && view === "month";

  const first = startOfWeek(month ? `${date.slice(0, 7)}-01` : date);
  const count = month ? Math.ceil(daysBetween(first, addMonths(date, 1)) / 7) * 7 : 7;
  const events = useEvents(first, addDays(first, count));
  const calendars = useCalendars();
  const tasks = useItems("task");
  const habits = useItems("habit");
  const logs = useItems("hlog");
  const days: DayData[] = Array.from({ length: count }, (_, n) => {
    const d = addDays(first, n);
    const h = d <= today ? dayHabits(habits, logs, d) : null;
    return { date: d, entries: entriesOn(d, events, tasks), habits: h?.total ? h : null };
  });
  const eventColor = useEventColor();
  const colorOf = (e: CalEvent) => colorVar(eventColor(e));

  const step = (by: number) => setPicked(month ? addMonths(date, by) : addDays(date, by * 7));
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if ((e.target as Element).closest?.("input, select, textarea") || document.querySelector("[aria-modal]")) return;
      e.preventDefault();
      setPicked(month ? addMonths(date, by) : addDays(date, by * 7));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [date, month]);

  const title = month
    ? `${capital(MONTHS_LONG[Number(date.slice(5, 7)) - 1])} ${date.slice(0, 4)}`
    : tx("{0} al {1}", shortDate(first), shortDate(addDays(first, 6)));
  const what = month ? tx("Mes") : tx("Semana");
  const arrow = "flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg max-md:h-11 max-md:w-11";

  const connect = calendars?.length === 0 && (
    <p className="text-xs text-muted">
      {tx("Para ver aquí tus eventos,")}{" "}
      <Link to="/ajustes" className="text-fg underline underline-offset-4 max-md:py-3">
        {tx("conecta Google Calendar")}
      </Link>
      .
    </p>
  );

  return (
    <Page
      title="Planner"
      sub={title}
      wide
      actions={
        <>
          <div className="flex items-center">
            <button type="button" aria-label={tx("{0} anterior", what)} onClick={() => step(-1)} className={arrow}>
              <span className="rotate-90">
                <ChevronIcon />
              </span>
            </button>
            <button type="button" onClick={() => setPicked(null)} className="h-8 rounded-lg px-2.5 text-sm text-muted hover:bg-hover hover:text-fg max-md:h-11">
              {tx("Hoy")}
            </button>
            <button type="button" aria-label={tx("{0} siguiente", what)} onClick={() => step(1)} className={arrow}>
              <span className="-rotate-90">
                <ChevronIcon />
              </span>
            </button>
          </div>
          {desktop && (
            <>
              <Segmented
                value={view}
                onChange={setView}
                options={[
                  { value: "week", label: tx("Semana") },
                  { value: "month", label: tx("Mes") },
                ]}
              />
              <Button className="flex items-center gap-1.5" onClick={() => setEditing({ due: date })}>
                <PlusIcon size={14} />
                {tx("Tarea")}
              </Button>
            </>
          )}
        </>
      }
    >
      {/* The grid fills the window, so below it nobody would see this. */}
      {desktop && connect}
      {!desktop ? (
        <Agenda days={days} date={date} today={today} colorOf={colorOf} onPick={setPicked} onEvent={setEvent} onTask={setEditing} />
      ) : month ? (
        <Month
          days={days}
          month={date.slice(0, 7)}
          today={today}
          colorOf={colorOf}
          onEvent={setEvent}
          onTask={setEditing}
          onDay={(d) => {
            setPicked(d);
            setView("week");
          }}
        />
      ) : (
        <WeekGrid days={days} today={today} colorOf={colorOf} onEvent={setEvent} onTask={setEditing} />
      )}
      {!desktop && connect}
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
      {event && <EventDetail e={event} calendar={calendars?.find((c) => c.id === event.cal)?.name} onClose={() => setEvent(null)} />}
    </Page>
  );
}

interface ViewProps {
  days: DayData[];
  today: string;
  colorOf: (e: CalEvent) => string;
  onEvent: (e: CalEvent) => void;
  onTask: (t: Editing) => void;
}

function Month({ days, month, today, colorOf, onEvent, onTask, onDay }: ViewProps & { month: string; onDay: (d: string) => void }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="grid grid-cols-7">
        {WEEKDAYS_LONG.map((d) => (
          <div key={d} className="px-2.5 py-2 text-xs text-muted">
            {d.slice(0, 3)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map(({ date, entries }, i) => (
          <div key={date} className={`min-h-28 min-w-0 border-t border-line p-1.5 ${i % 7 ? "border-l" : ""}`}>
            <button
              type="button"
              aria-label={tx("Ver la semana del {0}", longDate(date))}
              aria-current={date === today ? "date" : undefined}
              onClick={() => onDay(date)}
              className={`num mb-1 rounded-md px-1.5 py-0.5 text-xs ${date === today ? "bg-fg text-bg" : `hover:bg-hover ${date.startsWith(month) ? "text-fg" : "text-faint"}`}`}
            >
              {Number(date.slice(8))}
            </button>
            {entries.slice(0, 3).map((e) => (
              <div key={e.id} className="flex h-6 items-center gap-1.5 rounded-md px-1 text-xs hover:bg-hover">
                {e.task ? <TaskCheck t={e.task} size={12} /> : <span className="flex w-3 justify-center"><Dot color={colorOf(e.event!)} /></span>}
                <button
                  type="button"
                  title={e.title}
                  onClick={() => (e.task ? onTask(e.task) : onEvent(e.event!))}
                  className={`min-w-0 flex-1 truncate text-left ${e.task?.done ? "text-faint line-through" : ""}`}
                >
                  {e.title}
                </button>
                {e.start !== null && <span className="num text-[11px] text-faint max-lg:hidden">{toTime(e.start)}</span>}
              </div>
            ))}
            {entries.length > 3 && (
              <button type="button" onClick={() => onDay(date)} className="num px-1 text-xs text-muted hover:text-fg" aria-label={tx("{0} más", entries.length - 3)}>
                +{entries.length - 3}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Phone: the week as a strip and the chosen day as a list. */
function Agenda({ days, date, today, colorOf, onPick, onEvent, onTask }: ViewProps & { date: string; onPick: (d: string) => void }) {
  const { entries, habits } = days.find((d) => d.date === date)!;
  const name = longDate(date);
  return (
    <>
      <div className="flex gap-1">
        {days.map((d) => {
          const on = d.date === date;
          return (
            <button
              key={d.date}
              type="button"
              aria-pressed={on}
              aria-label={tx("{0}, {1} en la agenda", longDate(d.date), d.entries.length)}
              onClick={() => onPick(d.date)}
              className={`flex h-16 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl ${on ? "bg-active" : ""}`}
            >
              <span className="text-xs text-muted">{WEEKDAYS[weekday(d.date)]}</span>
              <span className={`num text-[15px] ${d.date === today ? "font-semibold text-accent-ink" : ""}`}>{Number(d.date.slice(8))}</span>
              <span className={`h-1 w-1 rounded-full ${d.entries.some((e) => !e.task?.done) ? "bg-muted" : ""}`} />
            </button>
          );
        })}
      </div>
      <section>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-medium">{name[0].toUpperCase() + name.slice(1)}</h2>
          {habits && (
            <span className="text-xs text-muted">
              <span className="num">
                {habits.done}/{habits.total}
              </span>{" "}
              {tx("hábitos")}
            </span>
          )}
        </div>
        <QuickAdd key={date} defaults={{ due: date }} placeholder={tx("Añadir tarea a este día")} />
        <ul className="mt-2">
          {entries.map((e) => (
            <AgendaRow key={e.id} e={e} color={e.event && colorOf(e.event)} onOpen={() => (e.task ? onTask(e.task) : onEvent(e.event!))} />
          ))}
          {!entries.length && <li className="py-4 text-sm text-muted">{tx("Nada en la agenda de este día.")}</li>}
        </ul>
      </section>
    </>
  );
}

function AgendaRow({ e, color, onOpen }: { e: Entry; color?: string; onOpen: () => void }) {
  return (
    <li className="flex items-start gap-3 border-b border-line py-3 last:border-0">
      <span className="num w-10 shrink-0 text-xs leading-5 text-muted">{e.start === null ? "" : toTime(e.start)}</span>
      <span className="flex h-5 w-5 shrink-0 items-center justify-center">{e.task ? <TaskCheck t={e.task} /> : <Dot color={color!} />}</span>
      <button type="button" onClick={onOpen} className="-my-3 min-w-0 flex-1 py-3 text-left">
        <span className={`block text-sm break-words ${e.task?.done ? "text-faint line-through" : ""}`}>{e.title}</span>
        {e.event && (e.start !== null || e.event.location) && (
          <span className="mt-0.5 block truncate text-xs text-muted">
            {e.start === null ? e.event.location : tx("Hasta las {0}{1}", toTime(e.end % 1440), e.event.location ? `, ${e.event.location}` : "")}
          </span>
        )}
      </button>
    </li>
  );
}

const MEETING = /(^|\.)(meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|webex\.com|whereby\.com)$/;

/** The event's link, or the address when that is a link itself. Only http(s), since calendars bring outside text. */
function linkOf(e: CalEvent) {
  for (const s of [e.url, e.location]) {
    try {
      const u = new URL(s ?? "");
      if (/^https?:$/.test(u.protocol)) return u;
    } catch {}
  }
}

function EventDetail({ e, calendar, onClose }: { e: CalEvent; calendar?: string; onClose: () => void }) {
  const link = linkOf(e);
  const series = seriesOf(e);
  const color = useEventColor()(e);
  const own = useItem("evcolor", series);
  const from = ymd(e.start);
  const last = e.allDay ? addDays(ymd(e.end), -1) : ymd(e.end);
  const when = e.allDay
    ? last > from
      ? tx("{0} al {1}", longDate(from), longDate(last))
      : tx("{0}, todo el día", longDate(from))
    : last > from
      ? `${longDate(from)}, ${timeRange(e)} (${longDate(last)})`
      : `${longDate(from)}, ${timeRange(e)}`;
  return (
    <Modal open onClose={onClose} title={calendar ?? tx("Evento")}>
      <h3 className="text-base font-medium break-words">{e.title}</h3>
      <p className="mt-1 text-sm text-muted">{when[0].toUpperCase() + when.slice(1)}</p>
      {e.location && e.location !== link?.href && <p className="mt-1 text-sm break-words text-muted">{e.location}</p>}
      {link && (
        <a
          href={link.href}
          target="_blank"
          rel="noreferrer"
          className="mt-5 flex h-11 items-center justify-center rounded-lg bg-fg text-sm font-medium text-bg hover:opacity-85 md:h-9"
        >
          {MEETING.test(link.hostname) ? tx("Unirse") : tx("Abrir enlace")}
        </a>
      )}
      <div className="mt-5 border-t border-line pt-4">
        <div className="flex min-h-5 items-center justify-between text-xs text-muted">
          <span>{tx("Color, también en sus repeticiones")}</span>
          {own && (
            <button type="button" onClick={() => remove("evcolor", series)} className="hover:text-fg pointer-coarse:-my-3 pointer-coarse:py-3">
              {tx("Usar el del calendario")}
            </button>
          )}
        </div>
        <div className="mt-2 -ml-2">
          <ColorPicker value={color} onChange={(c) => upsert("evcolor", series, { color: c })} />
        </div>
      </div>
    </Modal>
  );
}
