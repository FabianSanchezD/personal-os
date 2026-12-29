import { today, WEEKDAYS, WEEKDAYS_LONG, weekday } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import type { Repeat } from "@/lib/os";
import { daysOf, every, everyOf, onDays, repeatText, type Unit } from "@/lib/repeat";
import { Field, inputCls } from "../ui";

const PLAIN: Repeat[] = ["daily", "weekdays", "weekly", "monthly", "yearly"];

/** How often a task comes back: a usual period, some weekdays, or every few days, weeks, months or years. */
export function RepeatField({ value, due, onChange }: { value: Repeat | undefined; due?: string; onChange: (r: Repeat | undefined) => void }) {
  const days = daysOf(value);
  const step = value && !PLAIN.includes(value) ? everyOf(value) : null;

  function choose(kind: string) {
    if (kind === "days") onChange(`days:${weekday(due || today())}`);
    else if (kind === "every") onChange(every(2, "w"));
    else onChange((kind || undefined) as Repeat | undefined);
  }

  return (
    <div className="col-span-2 space-y-2">
      <Field label={tx("Se repite")}>
        <select value={days ? "days" : step ? "every" : (value ?? "")} onChange={(e) => choose(e.target.value)} className={inputCls}>
          <option value="">No</option>
          {PLAIN.map((r) => (
            <option key={r} value={r}>
              {repeatText(r)}
            </option>
          ))}
          <option value="days">{tx("Días de la semana")}</option>
          <option value="every">{tx("Cada cierto tiempo")}</option>
        </select>
      </Field>
      {days && (
        <div role="group" aria-label={tx("Días de la semana")} className="grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((name, d) => {
            const on = days.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={WEEKDAYS_LONG[d]}
                // The last one stays: without days there is nothing to repeat.
                onClick={() => onChange(on ? (days.length > 1 ? `days:${days.filter((x) => x !== d).join()}` : value) : onDays([...days, d]))}
                className={`h-9 rounded-lg border text-sm max-md:h-11 ${on ? "border-line-strong bg-active text-fg" : "border-line text-muted hover:text-fg"}`}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}
      {step && (
        <div className="grid grid-cols-2 gap-3">
          <input
            type="number"
            min={2}
            max={99}
            aria-label={tx("Cada cuántos")}
            value={step[0]}
            onChange={(e) => onChange(every(Math.min(99, Math.max(2, Math.floor(Number(e.target.value)) || 2)), step[1]))}
            className={`${inputCls} num`}
          />
          <select aria-label={tx("Periodo")} value={step[1]} onChange={(e) => onChange(every(step[0], e.target.value as Unit))} className={inputCls}>
            <option value="d">{tx("días")}</option>
            <option value="w">{tx("semanas")}</option>
            <option value="m">{tx("meses")}</option>
            <option value="y">{tx("años")}</option>
          </select>
        </div>
      )}
    </div>
  );
}
