import { Check } from "@/components/kit";
import { toast } from "@/components/Toast";
import { addDays, WEEKDAYS, weekday } from "@/lib/dates";
import { colorVar, habitColor, type Item } from "@/lib/os";
import { useItems } from "@/lib/store";
import { dayText, goalOf, logDay, longDate } from "./data";
import { tx } from "@/lib/i18n";

type Props = { h: Item<"habit">; values: Map<string, number>; today: string };

/** Today's check, or for a quantity a ring that fills; tapping it completes or clears the day. */
export function Mark({ h, values, today, date = today }: Props & { date?: string }) {
  const value = values.get(date) ?? 0;
  const target = goalOf(h);
  const done = value >= target;
  const toggle = () => {
    logDay(h, date, done ? 0 : target, today);
    if (value > 0 && value !== target) toast(`${h.name}: ${done ? tx("borrado") : tx("completado")}`, () => logDay(h, date, value, today));
  };
  if (target === 1 || done)
    return (
      <span className="flex h-11 w-11 shrink-0 items-center justify-center">
        <Check on={done} color={colorVar(habitColor(h.color))} size={28} label={`${h.name}, ${longDate(date)}`} onClick={toggle} />
      </span>
    );
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={false}
      aria-label={tx("Completar {0}, {1} de {2}", h.name, value, target)}
      onClick={toggle}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
    >
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" strokeWidth="3" aria-hidden>
        <circle cx="14" cy="14" r="12" stroke={colorVar(habitColor(h.color))} strokeOpacity="0.3" />
        {value > 0 && <circle cx="14" cy="14" r="12" stroke={colorVar(habitColor(h.color))} pathLength="100" strokeDasharray={`${(value / target) * 100} 100`} transform="rotate(-90 14 14)" />}
      </svg>
    </button>
  );
}

export function Stepper({ h, values, today, date = today }: Props & { date?: string }) {
  const value = values.get(date) ?? 0;
  const target = goalOf(h);
  const step = target >= 100 ? 10 : target >= 20 ? 5 : 1;
  const set = (n: number) => logDay(h, date, Math.max(0, Math.round(n * 100) / 100), today);
  // The box stays small; the button around it is what a finger hits.
  const btn = "group/step flex shrink-0 items-center justify-center disabled:opacity-30 pointer-coarse:h-11 pointer-coarse:w-11";
  const box = "flex h-7 w-7 items-center justify-center rounded-md border border-line group-enabled/step:group-hover/step:border-line-strong group-enabled/step:group-hover/step:text-fg";
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted">
      <button type="button" className={btn} disabled={value <= 0} aria-label={tx("Restar {0} a {1}", step, h.name)} onClick={() => set(value - step)}>
        <span className={box}>−</span>
      </button>
      <input
        key={`${date}:${value}`}
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        defaultValue={value}
        aria-label={tx("Cantidad de {0}", h.name)}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => Number(e.target.value) !== value && set(Number(e.target.value) || 0)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="num w-12 rounded-md border border-transparent bg-transparent py-1 text-right text-sm text-fg hover:border-line pointer-coarse:h-11"
      />
      <span className="num whitespace-nowrap">
        / {target} {h.unit}
      </span>
      <button type="button" className={btn} aria-label={tx("Sumar {0} a {1}", step, h.name)} onClick={() => set(value + step)}>
        <span className={box}>+</span>
      </button>
    </span>
  );
}

/** The last seven days; tap one to fix it. */
export function WeekDots({ h, values, today }: Props) {
  const color = colorVar(habitColor(h.color));
  const savers = useItems("saver");
  return (
    <div className="flex" role="group" aria-label={tx("Últimos 7 días de {0}", h.name)}>
      {Array.from({ length: 7 }, (_, i) => {
        const date = addDays(today, i - 6);
        const value = values.get(date) ?? 0;
        const done = value >= goalOf(h);
        const due = h.days.includes(weekday(date));
        const saved = due && !done && date >= h.created && savers.some((x) => x.day === date);
        const text = `${longDate(date)}: ${dayText(h, value, date, today, savers)}`;
        return (
          <button
            key={date}
            type="button"
            aria-pressed={done}
            aria-label={text}
            title={text}
            onClick={() => {
              logDay(h, date, done ? 0 : goalOf(h), today);
              if (value > 0 && !done) toast(tx("{0}: completado", h.name), () => logDay(h, date, value, today));
            }}
            className="flex h-11 w-7 flex-col items-center justify-center gap-1 rounded-md hover:bg-hover max-md:w-11"
          >
            <span className="flex h-3 w-3 items-center justify-center">
              {done ? (
                <span className="h-3 w-3 rounded-[3px]" style={{ background: color }} />
              ) : saved ? (
                <span className="flex h-3 w-3 items-center justify-center rounded-[3px] border" style={{ borderColor: color }}>
                  <span className="h-1 w-1" style={{ background: color }} />
                </span>
              ) : due || value > 0 ? (
                <span className="h-3 w-3 rounded-[3px] border" style={{ borderColor: value > 0 ? color : "var(--line-strong)", background: value > 0 ? `linear-gradient(to top, ${color} ${(value / goalOf(h)) * 100}%, transparent 0)` : undefined }} />
              ) : (
                <span className="h-1 w-1 bg-line-strong" />
              )}
            </span>
            <span className={`text-[11px] leading-none ${i === 6 ? "text-fg" : "text-faint"}`}>{WEEKDAYS[weekday(date)]}</span>
          </button>
        );
      })}
    </div>
  );
}
