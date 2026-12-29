import { useState } from "react";
import { addDays } from "@/lib/dates";
import { useToday } from "@/lib/now";
import type { Color, Goal, Item } from "@/lib/os";
import { netWorth, usePortfolio } from "@/lib/portfolio";
import { create, nextOrder, patch, useItems } from "@/lib/store";
import { ColorPicker } from "../kit";
import { Button, Field, inputCls, Modal, plainUsd } from "../ui";
import { tx } from "@/lib/i18n";

const SOURCES: { value: Goal["source"]; label: string }[] = [
  { value: "manual", label: tx("La registro yo") },
  { value: "project", label: tx("Tareas de un proyecto") },
  { value: "habit", label: tx("Días de un hábito") },
  { value: "workouts", label: tx("Entrenos terminados") },
  { value: "networth", label: tx("Patrimonio") },
];
const UNIT: Partial<Record<Goal["source"], string>> = { habit: tx("días"), workouts: tx("entrenos"), networth: "USD" };

export function GoalForm({ goal, onClose }: { goal?: Item<"goal">; onClose: () => void }) {
  const today = useToday();
  const goals = useItems("goal");
  const projects = useItems("project");
  const habits = useItems("habit");
  const [name, setName] = useState(goal?.name ?? "");
  const [why, setWhy] = useState(goal?.why ?? "");
  const [source, setSource] = useState<Goal["source"]>(goal?.source ?? "manual");
  const [ref, setRef] = useState(goal?.ref ?? "");
  const [unit, setUnit] = useState(goal?.unit ?? "");
  const [start, setStart] = useState(goal ? String(goal.start) : "");
  const [target, setTarget] = useState(goal ? String(goal.target) : "");
  const [due, setDue] = useState(goal?.due ?? "");
  const [color, setColor] = useState<Color>(goal?.color ?? "indigo");

  const portfolio = usePortfolio(source === "networth");
  const current = portfolio ? Math.round(netWorth(portfolio)) : 0;
  const options = source === "project" ? projects : source === "habit" ? habits : null;
  const picked = options?.some((o) => o.id === ref) ? ref : (options?.[0]?.id ?? "");

  // A net worth goal starts from what there is today unless told otherwise.
  const from = source === "project" ? 0 : start.trim() ? Number(start) : source === "networth" ? current : 0;
  const to = source === "project" ? 1 : Number(target);
  const valid =
    name.trim() && (!options || picked) && (source === "project" || (target.trim() && Number.isFinite(to) && Number.isFinite(from) && to !== from));

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const data = {
      name: name.trim(),
      why: why.trim() || undefined,
      source,
      ref: options ? picked : undefined,
      unit: source === "manual" ? unit.trim() || undefined : UNIT[source],
      start: from,
      target: to,
      due: due || undefined,
      color,
    };
    if (goal) patch("goal", goal.id, data);
    else create("goal", { ...data, order: nextOrder(goals), created: today });
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={goal ? tx("Editar meta") : tx("Nueva meta")}>
      <form onSubmit={save} className="space-y-3">
        <Field label={tx("Nombre")}>
          <input className={inputCls} autoFocus={!goal} placeholder={tx("Leer 24 libros")} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tx("Por qué")}>
          <textarea className={inputCls} rows={2} placeholder={tx("Opcional")} value={why} onChange={(e) => setWhy(e.target.value)} />
        </Field>
        <Field label={tx("De dónde sale el avance")}>
          <select className={inputCls} value={source} onChange={(e) => setSource(e.target.value as Goal["source"])}>
            {SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        {options && (
          <Field label={source === "project" ? tx("Proyecto") : tx("Hábito")}>
            {options.length ? (
              <select className={inputCls} value={picked} onChange={(e) => setRef(e.target.value)}>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-sm text-muted">{source === "project" ? tx("Primero crea un proyecto en Tareas.") : tx("Primero crea un hábito en Hábitos.")}</p>
            )}
          </Field>
        )}
        {source !== "project" && (
          <div className="grid grid-cols-2 gap-3">
            {(source === "manual" || source === "networth") && (
              <Field label={tx("Empiezas en")}>
                <input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  className={`${inputCls} num`}
                  placeholder={source === "networth" ? String(current) : "0"}
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </Field>
            )}
            <Field label={tx("Meta")} hint={source === "networth" && portfolio ? tx("hoy {0}", plainUsd(current)) : UNIT[source]}>
              <input type="number" step="any" inputMode="decimal" className={`${inputCls} num`} value={target} onChange={(e) => setTarget(e.target.value)} />
            </Field>
            {source === "manual" && (
              <Field label={tx("Unidad")}>
                <input className={inputCls} placeholder={tx("libros, kg, USD")} value={unit} onChange={(e) => setUnit(e.target.value)} />
              </Field>
            )}
          </div>
        )}
        <Field label={tx("Fecha límite")} hint={tx("opcional")}>
          <input type="date" className={`${inputCls} num`} min={goal ? undefined : addDays(today, 1)} value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
        <div className="flex justify-end gap-2 pt-1 max-md:[&_button]:min-h-11">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button type="submit" disabled={!valid}>
            {goal ? tx("Guardar") : tx("Crear meta")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
