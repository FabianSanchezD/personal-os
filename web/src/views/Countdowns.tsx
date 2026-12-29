import { useState } from "react";
import { ColorPicker, Empty, Page } from "@/components/kit";
import { toast } from "@/components/Toast";
import { Button, Field, inputCls, Modal } from "@/components/ui";
import { day, daysBetween, ymd } from "@/lib/dates";
import { locale, tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import { colorVar, type Color, type Item } from "@/lib/os";
import { create, patch, remove, useItems } from "@/lib/store";

/** The date it counts down to, and how many years that makes for yearly ones. */
function upcoming(c: Item<"countdown">, today: string) {
  if (!c.yearly || c.date >= today) return { date: c.date, years: 0 };
  // February 29 rolls over to March 1 in other years.
  const inYear = (y: number) => ymd(day(`${y}-${c.date.slice(5)}`));
  let year = Number(today.slice(0, 4));
  if (inYear(year) < today) year++;
  return { date: inYear(year), years: year - Number(c.date.slice(0, 4)) };
}

const longDate = (s: string) => day(s).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function Countdowns() {
  const items = useItems("countdown");
  const today = useToday();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const all = items.map((c) => ({ c, ...upcoming(c, today) }));
  const ahead = all.filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const past = all.filter((x) => x.date < today).sort((a, b) => b.date.localeCompare(a.date));
  const [next, ...rest] = ahead;
  const edited = items.find((c) => c.id === editing);
  const add = (
    <Button className="max-md:min-h-11" onClick={() => setEditing("new")}>
      {tx("Nueva fecha")}
    </Button>
  );

  const row = ({ c, date, years }: (typeof all)[number]) => {
    const left = daysBetween(today, date);
    return (
      <li key={c.id}>
        <button onClick={() => setEditing(c.id)} aria-label={tx("Editar {0}", c.title)} className="flex w-full items-center gap-4 py-3 text-left hover:bg-hover">
          <span className="w-20 shrink-0 text-right">
            <span className="num block text-3xl tracking-tight">{left === 0 ? tx("Hoy") : Math.abs(left)}</span>
            {left !== 0 && <span className="block text-[11px] text-faint">{left < 0 ? tx("días atrás") : left === 1 ? tx("día") : tx("días")}</span>}
          </span>
          <span className="size-2 shrink-0 rounded-full" style={{ background: colorVar(c.color) }} />
          <span className="min-w-0">
            <span className="block truncate text-sm">{c.title}</span>
            <span className="block text-xs text-muted">
              {longDate(date)}
              {years > 0 && `, ${years} ${years === 1 ? tx("año") : tx("años")}`}
            </span>
          </span>
        </button>
      </li>
    );
  };

  const left = next ? daysBetween(today, next.date) : 0;

  return (
    <Page title={tx("Cuentas regresivas")} actions={items.length ? add : undefined}>
      {!items.length && <Empty action={add}>{tx("Cuántos días faltan para viajes, lanzamientos y cumpleaños.")}</Empty>}
      <div className="max-w-2xl space-y-6">
        {next && (
          <button onClick={() => setEditing(next.c.id)} aria-label={tx("Editar {0}", next.c.title)} className="block w-full rounded-2xl border border-line bg-surface p-6 text-left hover:border-line-strong">
            <span className="flex items-baseline gap-3" style={{ color: colorVar(next.c.color) }}>
              <span className="num text-7xl leading-none tracking-tighter md:text-8xl">{left === 0 ? tx("Hoy") : left}</span>
              {left !== 0 && <span className="text-lg">{left === 1 ? tx("día") : tx("días")}</span>}
            </span>
            <span className="mt-4 block text-lg font-medium break-words">{next.c.title}</span>
            <span className="block text-sm text-muted">
              {longDate(next.date)}
              {next.years > 0 && `, ${next.years} ${next.years === 1 ? tx("año") : tx("años")}`}
            </span>
          </button>
        )}
        {rest.length > 0 && <ul className="divide-y divide-line">{rest.map(row)}</ul>}
        {past.length > 0 && (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted hover:text-fg">{tx("Pasadas (")}{past.length})</summary>
            <ul className="divide-y divide-line">{past.map(row)}</ul>
          </details>
        )}
      </div>
      {(editing === "new" || edited) && <CountdownForm key={editing} item={edited} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function CountdownForm({ item, onClose }: { item?: Item<"countdown">; onClose: () => void }) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [date, setDate] = useState(item?.date ?? "");
  const [yearly, setYearly] = useState(!!item?.yearly);
  const [color, setColor] = useState<Color>(item?.color ?? "indigo");
  const valid = title.trim() && date;
  return (
    <Modal open onClose={onClose} title={item ? tx("Editar fecha") : tx("Nueva fecha")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          const data = { title: title.trim(), date, yearly: yearly || undefined, color };
          if (item) patch("countdown", item.id, data);
          else create("countdown", data);
          onClose();
        }}
      >
        <Field label={tx("Nombre")}>
          <input className={inputCls} autoFocus={!item} placeholder={tx("Viaje a Japón")} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={tx("Fecha")}>
          <input type="date" className={`${inputCls} num`} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <label className="flex min-h-11 items-center gap-2.5 text-sm">
          <input type="checkbox" className="size-4 accent-accent" checked={yearly} onChange={(e) => setYearly(e.target.checked)} />
          {tx("Se repite cada año")}
        </label>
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
                const undo = remove("countdown", item.id);
                onClose();
                toast(tx("Fecha borrada"), undo);
              }}
            >
              {tx("Borrar")}
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button type="submit" disabled={!valid}>
            {tx("Guardar")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
