import { useState } from "react";
import { useToday } from "@/lib/now";
import type { Color, Item, Learning } from "@/lib/os";
import { create, nextOrder, patch, remove, upsert, useItems } from "@/lib/store";
import { ColorPicker } from "../kit";
import { toast } from "../Toast";
import { Button, Field, inputCls, Modal, Segmented } from "../ui";
import { minutesOn } from "./study";
import { tx } from "@/lib/i18n";

export const TYPES: { value: Learning["type"]; label: string; unit: string }[] = [
  { value: "curso", label: tx("Curso"), unit: "lecciones" },
  { value: "libro", label: tx("Libro"), unit: tx("páginas") },
  { value: "tema", label: tx("Tema"), unit: "temas" },
  { value: "video", label: "Video", unit: "videos" },
];

const number = (text: string) => (text.trim() && Number(text) >= 0 ? Number(text) : undefined);

export function LearnForm({ item, onClose }: { item?: Item<"learn">; onClose: () => void }) {
  const today = useToday();
  const items = useItems("learn");
  const logs = useItems("slog");
  const logged = item ? minutesOn(logs, item.id, today) : 0;
  const [title, setTitle] = useState(item?.title ?? "");
  const [type, setType] = useState<Learning["type"]>(item?.type ?? "curso");
  const [status, setStatus] = useState<Learning["status"]>(item?.status ?? "active");
  const [current, setCurrent] = useState(item?.current?.toString() ?? "");
  const [total, setTotal] = useState(item?.total?.toString() ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [color, setColor] = useState<Color>(item?.color ?? "indigo");
  const [minutes, setMinutes] = useState(String(logged));
  const usual = TYPES.find((t) => t.value === type)!.unit;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const link = url.trim();
    const data = {
      title: title.trim(),
      type,
      status,
      color,
      current: number(current),
      total: number(total),
      unit: unit.trim() || (number(total) || number(current) ? usual : undefined),
      // Only web links: the field is rendered as an href.
      url: link ? (/^https?:\/\//i.test(link) ? link : `https://${link}`) : undefined,
      notes: notes.trim() || undefined,
      done: status === "done" ? (item?.done ?? today) : undefined,
    };
    if (item) {
      patch("learn", item.id, data);
      const m = Math.round(number(minutes) ?? 0);
      if (m !== logged) upsert("slog", `${item.id}:${today.slice(0, 4)}`, { [today.slice(5)]: m || null });
    } else create("learn", { ...data, order: nextOrder(items), created: today });
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={item ? tx("Editar") : tx("Agregar a aprendizaje")}>
      <form onSubmit={save} className="space-y-3">
        <Field label={tx("Título")}>
          <input className={inputCls} autoFocus={!item} placeholder={tx("Hábitos atómicos")} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="space-y-3 max-md:[&_button]:min-h-11">
          <Segmented value={type} onChange={setType} options={TYPES} />
          <Segmented
            value={status}
            onChange={setStatus}
            options={[
              { value: "active", label: tx("En curso") },
              { value: "next", label: tx("Siguiente") },
              { value: "done", label: tx("Terminado") },
            ]}
          />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label={tx("Vas en")}>
            <input type="number" min="0" step="any" inputMode="decimal" className={`${inputCls} num`} value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field label={tx("De")}>
            <input type="number" min="0" step="any" inputMode="decimal" className={`${inputCls} num`} value={total} onChange={(e) => setTotal(e.target.value)} />
          </Field>
          <Field label={tx("Unidad")}>
            <input className={inputCls} placeholder={usual} value={unit} onChange={(e) => setUnit(e.target.value)} />
          </Field>
        </div>
        <Field label={tx("Enlace")}>
          <input className={inputCls} inputMode="url" placeholder={tx("Opcional")} value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <Field label={tx("Notas")}>
          <textarea className={inputCls} rows={3} placeholder={tx("Opcional")} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {item && (
          <Field label={tx("Minutos de estudio de hoy")}>
            <input type="number" min="0" inputMode="numeric" className={`${inputCls} num`} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </Field>
        )}
        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
        <div className="flex justify-end gap-2 pt-1 max-md:[&_button]:min-h-11">
          {item && (
            <Button
              type="button"
              variant="danger"
              className="mr-auto"
              onClick={() => {
                const undo = remove("learn", item.id);
                onClose();
                toast(tx("Borrado"), undo);
              }}
            >
              {tx("Borrar")}
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button type="submit" disabled={!title.trim()}>
            {item ? tx("Guardar") : tx("Agregar")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
