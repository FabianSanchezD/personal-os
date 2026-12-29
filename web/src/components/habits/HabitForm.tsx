import { useState, type FormEvent } from "react";
import { ColorPicker } from "@/components/kit";
import { Button, Field, inputCls, Modal, Segmented } from "@/components/ui";
import { toast } from "@/components/Toast";
import { today, WEEKDAYS, WEEKDAYS_LONG } from "@/lib/dates";
import { HABIT_COLORS, habitColor, type Color, type Item } from "@/lib/os";
import { go } from "@/lib/route";
import { create, getItems, nextOrder, patch } from "@/lib/store";
import { deleteHabit } from "./data";
import { tx } from "@/lib/i18n";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const WORK = [0, 1, 2, 3, 4];

/** Create (habit null) or edit. Mount it only while open, so it starts from the habit's values. */
export function HabitForm({ habit, onClose }: { habit: Item<"habit"> | null; onClose: () => void }) {
  const [name, setName] = useState(habit?.name ?? "");
  const [color, setColor] = useState<Color>(habitColor(habit?.color));
  const [days, setDays] = useState(habit?.days ?? ALL);
  const [type, setType] = useState<"check" | "count">((habit?.target ?? 1) > 1 || habit?.unit ? "count" : "check");
  const [target, setTarget] = useState(String(habit && habit.target > 1 ? habit.target : 8));
  const [unit, setUnit] = useState(habit?.unit ?? "");
  const [remind, setRemind] = useState(habit?.remind ?? "");
  const [cue, setCue] = useState(habit?.cue ?? "");
  const [tiny, setTiny] = useState(habit?.tiny ?? "");
  const valid = name.trim() && days.length && (type === "check" || Number(target) > 0);

  function save(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const data = {
      name: name.trim(),
      color,
      days,
      target: type === "count" ? Number(target) : 1,
      unit: type === "count" ? unit.trim() || undefined : undefined,
      remind: remind || undefined,
      cue: cue.trim() || undefined,
      tiny: tiny.trim() || undefined,
    };
    if (habit) patch("habit", habit.id, data);
    else create("habit", { ...data, order: nextOrder(getItems("habit")), created: today() });
    onClose();
  }

  const preset = (label: string, value: number[]) => (
    <button type="button" onClick={() => setDays(value)} className="py-1 text-muted underline-offset-4 hover:text-fg hover:underline pointer-coarse:py-3">
      {label}
    </button>
  );

  return (
    <Modal open onClose={onClose} title={habit ? tx("Editar hábito") : tx("Nuevo hábito")}>
      <form onSubmit={save} className="space-y-4">
        <Field label={tx("Nombre")}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder={tx("Leer")} autoFocus={!habit} />
        </Field>
        <ColorPicker value={color} onChange={setColor} colors={HABIT_COLORS} />
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
            <span className="text-muted">{tx("Días")}</span>
            <span className="flex gap-3">
              {preset(tx("Todos"), ALL)}
              {preset(tx("Entre semana"), WORK)}
            </span>
          </div>
          <div className="flex gap-1">
            {ALL.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days.includes(d)}
                aria-label={WEEKDAYS_LONG[d]}
                onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b))}
                className={`h-9 flex-1 rounded-lg border text-xs pointer-coarse:h-11 ${days.includes(d) ? "border-line-strong bg-active text-fg" : "border-line text-faint"}`}
              >
                {WEEKDAYS[d]}
              </button>
            ))}
          </div>
        </div>
        <Segmented
          value={type}
          onChange={setType}
          options={[
            { value: "check", label: tx("Sí o no") },
            { value: "count", label: tx("Cantidad") },
          ]}
        />
        {type === "count" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={tx("Meta por día")}>
              <input className={`${inputCls} num`} type="number" inputMode="decimal" min="0" step="any" value={target} onChange={(e) => setTarget(e.target.value)} />
            </Field>
            <Field label={tx("Unidad")}>
              <input className={inputCls} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={tx("páginas")} />
            </Field>
          </div>
        )}
        <Field label={tx("Después de...")} hint={tx("Únelo a algo que ya haces")}>
          <input className={inputCls} value={cue} onChange={(e) => setCue(e.target.value)} placeholder={tx("Después de cenar")} />
        </Field>
        <Field label={tx("Versión de 2 minutos")} hint={tx("Para los días difíciles")}>
          <input className={inputCls} value={tiny} onChange={(e) => setTiny(e.target.value)} placeholder={tx("Leer una página")} />
        </Field>
        <Field label={tx("Recordatorio")} hint={tx("Opcional")}>
          <input className={`${inputCls} num`} type="time" value={remind} onChange={(e) => setRemind(e.target.value)} />
        </Field>
        <div className="flex gap-2 pt-1">
          {habit && (
            <>
              <Button
                type="button"
                variant="danger"
                className="pointer-coarse:h-11"
                onClick={() => {
                  onClose();
                  go("/habitos");
                  deleteHabit(habit.id);
                }}
              >
                {tx("Borrar")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="pointer-coarse:h-11"
                onClick={() => {
                  const archived = !habit.archived;
                  patch("habit", habit.id, { archived: archived || null });
                  toast(archived ? tx("Hábito archivado") : tx("Hábito restaurado"), () => patch("habit", habit.id, { archived: !archived || null }));
                  onClose();
                }}
              >
                {habit.archived ? tx("Restaurar") : tx("Archivar")}
              </Button>
            </>
          )}
          <Button type="submit" className="ml-auto pointer-coarse:h-11" disabled={!valid}>
            {tx("Guardar")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
