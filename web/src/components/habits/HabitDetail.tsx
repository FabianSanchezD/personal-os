import { useCallback, useMemo, useState } from "react";
import { Link, Page, Progress } from "@/components/kit";
import { Button } from "@/components/ui";
import { YearGrid, YearNav } from "@/components/YearGrid";
import { addDays, shortDate, WEEKDAYS, WEEKDAYS_LONG, weekday } from "@/lib/dates";
import { colorVar, habitColor, type Item } from "@/lib/os";
import { MILESTONES, SAVE_WITHIN, streakOf, type Logs } from "@/lib/streak";
import { useItems } from "@/lib/store";
import { Mark, Stepper } from "./controls";
import { dayText, goalOf, logDay, longDate, valuesOf } from "./data";
import { HabitForm } from "./HabitForm";
import { tx } from "@/lib/i18n";

export function HabitDetail({ h, logs, today }: { h: Item<"habit">; logs: Logs; today: string }) {
  const [editing, setEditing] = useState(false);
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [picked, setPicked] = useState(today);
  const values = useMemo(() => valuesOf(logs, h.id), [logs, h.id]);
  const savers = useItems("saver");
  const s = useMemo(() => streakOf(h, logs, savers, today), [h, logs, savers, today]);
  const first = useMemo(() => [...values.keys()].reduce((a, b) => (b < a ? b : a), h.created), [values, h.created]);
  const color = colorVar(habitColor(h.color));
  const target = goalOf(h);

  const level = useCallback(
    (date: string) => {
      const v = values.get(date) ?? 0;
      return v > 0 ? v / target : date < first || !h.days.includes(weekday(date)) ? null : 0;
    },
    [values, target, first, h.days],
  );
  const label = useCallback((date: string) => `${longDate(date)}: ${dayText(h, values.get(date) ?? 0, date, today, savers)}`, [h, values, today, savers]);
  const toggle = useCallback((date: string) => logDay(h, date, (values.get(date) ?? 0) >= target ? 0 : target, today), [h, values, target, today]);
  const toggleLabel = useCallback((date: string) => ((values.get(date) ?? 0) >= target ? tx("Quitar") : tx("Marcar como hecho")), [values, target]);

  // Share done per weekday over the last year; only worth showing with a few weeks of history.
  const week = useMemo(() => {
    const sum = WEEKDAYS.map(() => ({ due: 0, hit: 0 }));
    const from = [first, addDays(today, -364)].sort()[1];
    let n = 0;
    for (let d = from; d < today; d = addDays(d, 1)) {
      const w = weekday(d);
      if (!h.days.includes(w)) continue;
      n++;
      sum[w].due++;
      if ((values.get(d) ?? 0) >= target) sum[w].hit++;
    }
    return n >= 21 && h.days.length > 1 ? sum.map((x) => (x.due ? x.hit / x.due : null)) : null;
  }, [first, today, h.days, values, target]);

  const figures = [
    [tx("Racha actual"), `${s.count}`, s.count === 1 ? tx("día") : tx("días")],
    [tx("Mejor racha"), `${s.best}`, s.best === 1 ? tx("día") : tx("días")],
    [tx("Últimos 30 días"), `${Math.round(s.rate * 100)}%`, ""],
  ];
  const previous = [...MILESTONES].reverse().find((m) => m <= s.count) ?? 0;
  const past = picked <= today && picked.startsWith(`${year}-`);

  return (
    <Page
      title={h.name}
      sub={[h.cue, h.tiny && tx("Versión de 2 minutos: {0}", h.tiny)].filter(Boolean).map((t) => <span key={String(t)} className="block">{t}</span>)}
      actions={
        <>
          <Link to="/habitos" className="rounded-lg px-2 py-2 text-xs text-muted hover:text-fg pointer-coarse:py-3.5">
            {tx("Todos los hábitos")}
          </Link>
          <Button variant="ghost" className="pointer-coarse:h-11" onClick={() => setEditing(true)}>
            {tx("Editar")}
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-line py-2">
        <Mark h={h} values={values} today={today} />
        <span className="text-sm">{tx("Hoy")}</span>
        {target > 1 ? <Stepper h={h} values={values} today={today} /> : <span className="text-xs text-muted">{dayText(h, values.get(today) ?? 0, today, today)}</span>}
      </div>

      <dl className="grid grid-cols-3 gap-x-4 gap-y-4 md:grid-cols-4">
        {figures.map(([name, value, unit]) => (
          <div key={name}>
            <dt className="text-xs text-muted">{name}</dt>
            <dd className="num mt-1 text-2xl">
              {value} <span className="font-sans text-xs text-faint">{unit}</span>
            </dd>
          </div>
        ))}
        {s.next && (
          <div className="col-span-3 md:col-span-1">
            <dt className="text-xs text-muted">{tx("Siguiente marca:")} {s.next} {tx("días")}</dt>
            <dd className="mt-2.5 space-y-2">
              <Progress value={(s.count - previous) / (s.next - previous)} color={color} />
              <span className="block text-xs text-faint">
                {s.next - s.count === 1 ? tx("Falta 1 día") : tx("Faltan {0} días", s.next - s.count)}
              </span>
            </dd>
          </div>
        )}
      </dl>

      <section>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium">{tx("Tu año")}</h2>
          <YearNav year={year} onChange={setYear} min={Number(first.slice(0, 4)) - 1} />
        </div>
        <YearGrid
          year={year}
          color={color}
          level={level}
          label={label}
          onSelect={setPicked}
          onPick={target === 1 ? toggle : undefined}
          pickLabel={toggleLabel}
        />
        {target > 1 && past && picked !== today && (
          <div className="mt-1 flex flex-wrap items-center gap-3 pl-[18px]">
            <span className="text-xs text-muted">{shortDate(picked)}</span>
            <Stepper h={h} values={values} today={today} date={picked} />
          </div>
        )}
      </section>

      {week && (
        <section className="max-w-md">
          <h2 className="mb-3 text-sm font-medium">{tx("Por día de la semana")}</h2>
          <ul className="flex gap-2">
            {week.map((v, i) => (
              <li key={i} className="flex flex-1 flex-col items-center gap-1.5" aria-label={`${WEEKDAYS_LONG[i]}: ${v === null ? tx("no toca") : `${Math.round(v * 100)}%`}`}>
                <span className="flex h-16 w-full items-end">
                  {v !== null && <span className="w-full rounded-sm" style={{ height: `${Math.max(3, v * 100)}%`, background: color }} />}
                </span>
                <span className="text-xs text-muted">{WEEKDAYS[i]}</span>
                <span className="num text-[11px] text-faint">{v === null ? "" : `${Math.round(v * 100)}%`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="text-xs text-muted">
        <summary className="cursor-pointer py-2 pointer-coarse:py-3.5">{tx("Cómo cuenta la racha")}</summary>
        <p className="max-w-prose leading-relaxed">
          {tx("Suma los días cumplidos y vuelve a cero si faltas a uno de los días que elegiste; hacerlo en otro día también suma. Cada mes tienes un salvador: cubre un día para todos tus hábitos y puedes usarlo hasta {0} días después.", SAVE_WITHIN)}
        </p>
      </details>

      {editing && <HabitForm habit={h} onClose={() => setEditing(false)} />}
    </Page>
  );
}
