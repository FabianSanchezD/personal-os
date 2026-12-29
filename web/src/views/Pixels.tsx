import { useCallback, useMemo, useState } from "react";
import { longDate, dayText, goalOf, logDay, valuesOf } from "@/components/habits/data";
import { Page } from "@/components/kit";
import { YearGrid, YearNav } from "@/components/YearGrid";
import { inline, MONTHS, weekday, ymd } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import { colorVar, habitColor, type Item } from "@/lib/os";
import { upsert, useItems } from "@/lib/store";
import { dayScore, type Logs } from "@/lib/streak";
import { tasksDone } from "@/lib/tasks";

const MOODS = [tx("difícil"), tx("bajo"), "normal", tx("bueno"), tx("excelente")];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface Source {
  color: string;
  level: (date: string) => number | null;
  /** Whether the day counts for "days" and "best run". */
  active: (date: string) => boolean;
  text: (date: string) => string;
  /** One more figure that only makes sense for this selection. */
  extra?: (dates: string[]) => [string, string] | null;
}

function habitSource(h: Item<"habit">, logs: Logs, today: string): Source {
  const values = valuesOf(logs, h.id);
  const target = goalOf(h);
  const first = [...values.keys()].reduce((a, b) => (b < a ? b : a), h.created);
  return {
    color: colorVar(habitColor(h.color)),
    level: (d) => {
      const v = values.get(d) ?? 0;
      return v > 0 ? v / target : d < first || !h.days.includes(weekday(d)) ? null : 0;
    },
    active: (d) => (values.get(d) ?? 0) >= target,
    text: (d) => dayText(h, values.get(d) ?? 0, d, today),
  };
}

export function Pixels() {
  const today = useToday();
  const habits = useItems("habit");
  const logs = useItems("hlog");
  const days = useItems("day");
  const workouts = useItems("workout");
  const study = useItems("slog");
  const [chosen, setChosen] = useState("all");
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [picked, setPicked] = useState(today);

  const shown = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const options = [
    { id: "all", name: tx("Todo") },
    ...shown.map((h) => ({ id: `h:${h.id}`, name: h.name })),
    { id: "mood", name: tx("Ánimo") },
    { id: "workouts", name: tx("Entrenos") },
    { id: "tasks", name: tx("Tareas") },
    { id: "study", name: tx("Aprendizaje") },
  ];
  const selection = options.some((o) => o.id === chosen) ? chosen : "all";

  const source = useMemo<Source>(() => {
    const habit = shown.find((h) => `h:${h.id}` === selection);
    if (habit) return habitSource(habit, logs, today);
    if (selection === "mood") {
      const mood = new Map(days.filter((d) => d.mood).map((d) => [d.id, d.mood!]));
      return {
        color: "var(--c-amber)",
        level: (d) => (mood.get(d) ?? 0) / 5,
        active: (d) => mood.has(d),
        text: (d) => MOODS[(mood.get(d) ?? 0) - 1] ?? tx("sin registrar"),
        extra: (dates) => {
          const all = dates.flatMap((d) => mood.get(d) ?? []);
          return all.length ? [tx("Ánimo promedio"), MOODS[Math.round(all.reduce((a, b) => a + b, 0) / all.length) - 1]] : null;
        },
      };
    }
    if (selection === "workouts" || selection === "tasks" || selection === "study") {
      const amount = new Map<string, number>();
      const add = (d: string, n: number) => n && amount.set(d, (amount.get(d) ?? 0) + n);
      const kind = {
        workouts: { color: "var(--c-orange)", full: 1, one: tx("entreno"), many: tx("entrenos"), total: tx("Entrenos") },
        tasks: { color: "var(--c-blue)", full: 4, one: tx("tarea"), many: tx("tareas"), total: tx("Tareas hechas") },
        study: { color: "var(--c-teal)", full: 60, one: tx("minuto"), many: tx("minutos"), total: tx("Tiempo") },
      }[selection];
      if (selection === "workouts") workouts.forEach((w) => add(w.day, 1));
      else if (selection === "tasks") days.forEach((d) => add(d.id, tasksDone(d)));
      else
        study.forEach((l) => {
          const y = l.id.split(":")[1];
          for (const [k, v] of Object.entries(l)) if (k !== "id") add(`${y}-${k}`, v as number);
        });
      return {
        color: kind.color,
        level: (d) => (amount.get(d) ?? 0) / kind.full,
        active: (d) => amount.has(d),
        text: (d) => (amount.has(d) ? plural(amount.get(d)!, kind.one, kind.many) : tx("nada")),
        extra: (dates) => {
          const n = dates.reduce((a, d) => a + (amount.get(d) ?? 0), 0);
          return [kind.total, selection === "study" ? `${Math.round(n / 6) / 10} h` : String(n)];
        },
      };
    }
    // dayScore scans all habits for every day, so remember it between the grid and the figures.
    const cache = new Map<string, number | null>();
    const score = (d: string) => {
      if (!cache.has(d)) cache.set(d, dayScore(habits, logs, d));
      return cache.get(d)!;
    };
    return {
      color: "var(--accent)",
      level: score,
      active: (d) => (score(d) ?? 0) > 0,
      text: (d) => {
        const v = score(d);
        return v === null ? tx("sin hábitos ese día") : tx("{0}% de tus hábitos", Math.round(v * 100));
      },
    };
  }, [selection, shown, habits, logs, days, workouts, study, today]);

  const label = useCallback((d: string) => `${longDate(d)}: ${d > today ? tx("todavía no llega") : source.text(d)}`, [source, today]);

  const habit = shown.find((h) => `h:${h.id}` === selection);
  const toggle = useCallback(
    (d: string) => {
      if (habit) logDay(habit, d, source.active(d) ? 0 : goalOf(habit), today);
    },
    [habit, source, today],
  );
  const toggleLabel = useCallback((d: string) => (source.active(d) ? tx("Quitar") : tx("Marcar como hecho")), [source]);

  const figures = useMemo(() => {
    const dates: string[] = [];
    for (let i = 1; ; i++) {
      const d = ymd(new Date(year, 0, i));
      if (!d.startsWith(`${year}-`) || d > today) break;
      dates.push(d);
    }
    let total = 0;
    let run = 0;
    let best = 0;
    const months = Array<number>(12).fill(0);
    for (const d of dates) {
      if (source.active(d)) {
        total++;
        months[Number(d.slice(5, 7)) - 1]++;
        best = Math.max(best, ++run);
      } else if (source.level(d) !== null && d !== today) run = 0;
    }
    const top = Math.max(...months);
    const out: [string, string][] = [
      [tx("Días con registro"), String(total)],
      [tx("Mejor tramo seguido"), plural(best, tx("día"), tx("días"))],
      [tx("Mejor mes"), top ? `${MONTHS[months.indexOf(top)]}, ${plural(top, tx("día"), tx("días"))}` : tx("ninguno")],
    ];
    const extra = source.extra?.(dates);
    if (extra) out.push(extra);
    return out;
  }, [source, year, today]);

  const day = picked <= today && picked.startsWith(`${year}-`) ? picked : null;
  const mood = days.find((d) => d.id === day)?.mood;
  const first = Math.min(year, ...[...logs, ...study].map((l) => Number(l.id.split(":")[1])), ...days.map((d) => Number(d.id.slice(0, 4))), ...workouts.map((w) => Number(w.day.slice(0, 4))));

  return (
    <Page title={tx("Año en píxeles")} actions={<YearNav year={year} onChange={setYear} min={Math.min(first, Number(today.slice(0, 4)) - 1)} />}>
      <div role="group" aria-label={tx("Qué mirar")} className="-mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={o.id === selection}
            onClick={() => setChosen(o.id)}
            className={`h-8 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs pointer-coarse:h-11 ${o.id === selection ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
          >
            {o.name}
          </button>
        ))}
      </div>

      <section>
        <YearGrid
          key={selection}
          year={year}
          color={source.color}
          level={source.level}
          label={label}
          onSelect={setPicked}
          onPick={habit && goalOf(habit) === 1 ? toggle : undefined}
          pickLabel={toggleLabel}
        />
        {selection === "mood" && day && (
          <div className="mt-3 pl-[18px]">
            <p className="mb-2 text-xs text-muted">{day === today ? tx("Cómo va hoy") : tx("Cómo fue el {0}", inline(longDate(day)))}</p>
            <div className="flex flex-wrap gap-1">
              {MOODS.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={mood === i + 1}
                  onClick={() => upsert("day", day, { mood: mood === i + 1 ? null : i + 1 })}
                  className={`h-8 rounded-lg border px-3 text-xs pointer-coarse:h-11 ${mood === i + 1 ? "border-line-strong bg-active text-fg" : "border-line text-muted hover:text-fg"}`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 md:grid-cols-4">
        {figures.map(([name, value]) => (
          <div key={name}>
            <dt className="text-xs text-muted">{name}</dt>
            <dd className="num mt-1 text-2xl">{value}</dd>
          </div>
        ))}
      </dl>

      {shown.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-medium">{tx("Constancia por hábito")}</h2>
          <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
            {shown.map((h) => (
              <Multiple key={h.id} h={h} logs={logs} year={year} today={today} onOpen={() => setChosen(`h:${h.id}`)} />
            ))}
          </div>
        </section>
      )}
    </Page>
  );
}

const none = () => "";

function Multiple({ h, logs, year, today, onOpen }: { h: Item<"habit">; logs: Logs; year: number; today: string; onOpen: () => void }) {
  const source = useMemo(() => habitSource(h, logs, today), [h, logs, today]);
  const count = useMemo(() => {
    const values = valuesOf(logs, h.id);
    return [...values].filter(([d, v]) => d.startsWith(`${year}-`) && v >= goalOf(h)).length;
  }, [logs, h, year]);
  return (
    <button type="button" onClick={onOpen} aria-label={tx("{0}: {1} en {2}. Ver en grande", h.name, plural(count, tx("día"), tx("días")), year)} className="block w-full min-w-0 text-left">
      <span className="mb-1.5 flex justify-between gap-3 text-xs">
        <span className="truncate">{h.name}</span>
        <span className="num shrink-0 text-muted">{plural(count, tx("día"), tx("días"))}</span>
      </span>
      <YearGrid compact year={year} color={source.color} level={source.level} label={none} />
    </button>
  );
}
