import { useMemo, useState } from "react";
import { Mark, Stepper, WeekDots } from "@/components/habits/controls";
import { goalOf, valuesOf } from "@/components/habits/data";
import { HabitDetail } from "@/components/habits/HabitDetail";
import { HabitForm } from "@/components/habits/HabitForm";
import { ChevronIcon, FlameIcon, PlusIcon } from "@/components/icons";
import { Empty, Link, Page } from "@/components/kit";
import { Button } from "@/components/ui";
import { addDays, weekday } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import { colorVar, type Item } from "@/lib/os";
import { useRoute } from "@/lib/route";
import { patch, patchMany, useItems } from "@/lib/store";
import { streakOf, type Logs, type Streak } from "@/lib/streak";

export function Habits() {
  const [, id] = useRoute();
  const today = useToday();
  const habits = useItems("habit");
  const logs = useItems("hlog");
  const open = habits.find((h) => h.id === id);
  if (open) return <HabitDetail key={open.id} h={open} logs={logs} today={today} />;
  return <List habits={habits} logs={logs} today={today} />;
}

type Entry = { h: Item<"habit">; s: Streak; values: Map<string, number> };

function List({ habits, logs, today }: { habits: Item<"habit">[]; logs: Logs; today: string }) {
  const [creating, setCreating] = useState(false);
  const [sorting, setSorting] = useState(false);
  const entries = useMemo(
    () => habits.filter((h) => !h.archived).map((h) => ({ h, s: streakOf(h, logs, today), values: valuesOf(logs, h.id) })),
    [habits, logs, today],
  );
  const archived = habits.filter((h) => h.archived);
  const due = entries.filter((e) => e.s.dueToday);
  const rest = entries.filter((e) => !e.s.dueToday);
  const done = due.filter((e) => e.s.doneToday).length;
  const started = entries.filter((e) => e.h.created < today || e.s.doneToday);
  const rate = started.length ? started.reduce((n, e) => n + e.s.rate, 0) / started.length : null;

  // Swaps with the neighbour in the same list and renumbers, so equal orders can't get stuck.
  function move(list: Entry[], i: number, by: number) {
    const ids = habits.map((h) => h.id);
    const a = ids.indexOf(list[i].h.id);
    const b = ids.indexOf(list[i + by].h.id);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    patchMany("habit", ids.map((id, n) => ({ id, d: { order: n + 1 } })));
  }

  const rows = (list: Entry[]) => (
    <ul className="divide-y divide-line border-y border-line">
      {list.map((e, i) => (
        <Row key={e.h.id} {...e} today={today} sort={sorting ? { up: i > 0 ? () => move(list, i, -1) : undefined, down: i < list.length - 1 ? () => move(list, i, 1) : undefined } : undefined} />
      ))}
    </ul>
  );

  return (
    <Page
      title={tx("Hábitos")}
      sub={
        entries.length > 0 && (
          <>
            <span className="text-fg">{due.length ? tx("{0} de {1} hoy", done, due.length) : tx("Hoy no toca ninguno")}</span>
            {rate !== null && <span className="block">{tx("Constancia de 30 días:")} {Math.round(rate * 100)}%</span>}
          </>
        )
      }
      actions={
        <>
          {entries.length > 1 && (
            <Button variant="ghost" className="pointer-coarse:h-11" aria-pressed={sorting} onClick={() => setSorting(!sorting)}>
              {sorting ? tx("Listo") : tx("Ordenar")}
            </Button>
          )}
          <Button className="flex items-center gap-1.5 pointer-coarse:h-11" onClick={() => setCreating(true)}>
            <PlusIcon size={14} />
            {tx("Nuevo hábito")}
          </Button>
        </>
      }
    >
      {!entries.length && (
        <Empty action={<Button onClick={() => setCreating(true)}>{tx("Crear un hábito")}</Button>}>{tx("Aquí marcas lo que quieres repetir y ves cuánto llevas.")}</Empty>
      )}
      {due.length > 0 && rows(due)}
      {rest.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm text-muted">{tx("Hoy no toca")}</h2>
          {rows(rest)}
        </section>
      )}
      {archived.length > 0 && (
        <details className="text-sm text-muted">
          <summary className="cursor-pointer py-2 pointer-coarse:py-3">{tx("Archivados (")}{archived.length})</summary>
          <ul className="divide-y divide-line">
            {archived.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 py-1">
                <Link to={`/habitos/${h.id}`} className="min-w-0 truncate py-2">
                  {h.name}
                </Link>
                <Button variant="ghost" className="pointer-coarse:h-11" onClick={() => patch("habit", h.id, { archived: null })}>
                  {tx("Restaurar")}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {creating && <HabitForm habit={null} onClose={() => setCreating(false)} />}
    </Page>
  );
}

/** A warning about the chain, only while there is something to do about it today. */
function warning({ s, h, values }: Entry, today: string) {
  if (s.atRisk) return tx("Última oportunidad: hoy o se rompe la racha.");
  if (!s.count || !s.dueToday || s.doneToday || s.misses !== 1) return null;
  const yesterday = addDays(today, -1);
  const missedYesterday = h.days.includes(weekday(yesterday)) && (values.get(yesterday) ?? 0) < goalOf(h);
  return tx("{0}. No falles dos veces.", missedYesterday ? tx("Ayer faltaste") : tx("La última vez faltaste"));
}

function Row({ today, sort, ...e }: Entry & { today: string; sort?: { up?: () => void; down?: () => void } }) {
  const { h, s, values } = e;
  const text = warning(e, today);
  const arrow = "flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg disabled:opacity-25";
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 py-2.5 md:grid-cols-[auto_minmax(0,1fr)_auto_4.5rem] md:gap-x-4">
      <Mark h={h} values={values} today={today} />
      <div className="min-w-0">
        <Link to={`/habitos/${h.id}`} className={`block truncate py-0.5 text-sm hover:underline hover:underline-offset-4 pointer-coarse:py-2 ${s.dueToday ? "" : "text-muted"}`}>
          {h.name}
        </Link>
        {text && <p className={`text-xs ${s.atRisk ? "text-down" : "text-muted"}`}>{text}</p>}
        {goalOf(h) > 1 && !sort && (
          <div className="mt-1">
            <Stepper h={h} values={values} today={today} />
          </div>
        )}
      </div>
      {sort ? (
        <div className="flex justify-end md:col-span-2">
          <button type="button" className={`${arrow} rotate-180`} aria-label={tx("Subir {0}", h.name)} disabled={!sort.up} onClick={sort.up}>
            <ChevronIcon />
          </button>
          <button type="button" className={arrow} aria-label={tx("Bajar {0}", h.name)} disabled={!sort.down} onClick={sort.down}>
            <ChevronIcon />
          </button>
        </div>
      ) : (
        <>
          <div className="col-span-2 col-start-2 row-start-2 md:col-span-1 md:col-start-3 md:row-start-1">
            <WeekDots h={h} values={values} today={today} />
          </div>
          <div className="col-start-3 row-start-1 flex items-center justify-end gap-1 md:col-start-4" style={{ color: s.count ? colorVar(h.color) : "var(--faint)" }} title={tx("Racha de {0}", s.count)}>
            <FlameIcon size={16} />
            <span className="num text-sm text-fg">{s.count}</span>
            <span className="sr-only">{tx("de racha")}</span>
          </div>
        </>
      )}
    </li>
  );
}
