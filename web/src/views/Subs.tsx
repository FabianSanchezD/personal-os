import { useState } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/icons";
import { Empty, Page } from "@/components/kit";
import { toast } from "@/components/Toast";
import { Button, Field, fmtSubUsd, inputCls, Modal } from "@/components/ui";
import { relDate, shortDate } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import type { Item, Sub } from "@/lib/os";
import { toggleSubs, useSubsHidden } from "@/lib/privacy";
import { repeatText } from "@/lib/repeat";
import { create, patch, remove, useItems } from "@/lib/store";
import { chargeFrom, inTrial, perMonth } from "@/lib/subs";

const PERIODS: Sub["every"][] = ["weekly", "monthly", "3m", "6m", "yearly"];

export function Subs() {
  const items = useItems("sub");
  const today = useToday();
  const hidden = useSubsHidden();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const active = items
    .filter((s) => !s.canceled)
    .map((s) => ({ s, next: chargeFrom(s, today), trial: inTrial(s, today) }))
    .sort((a, b) => a.next.localeCompare(b.next));
  const canceled = items.filter((s) => s.canceled).sort((a, b) => b.canceled!.localeCompare(a.canceled!));
  const month = active.reduce((sum, x) => sum + (x.trial ? 0 : perMonth(x.s)), 0);
  const edited = items.find((s) => s.id === editing);
  const add = (
    <Button className="max-md:min-h-11" onClick={() => setEditing("new")}>
      {tx("Nueva suscripción")}
    </Button>
  );
  const eye = hidden ? tx("Mostrar montos") : tx("Ocultar montos");

  return (
    <Page
      title={tx("Suscripciones")}
      actions={
        items.length > 0 && (
          <>
            <button onClick={toggleSubs} aria-label={eye} title={eye} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg max-md:size-11">
              {hidden ? <EyeOffIcon /> : <EyeIcon />}
            </button>
            {add}
          </>
        )
      }
    >
      {!items.length && <Empty action={add}>{tx("Lo que pagas cada mes o cada año, y cuándo es el próximo cobro.")}</Empty>}
      {items.length > 0 && (
        <div className="max-w-2xl space-y-6">
          <dl className="grid grid-cols-2 gap-4">
            {[
              [tx("Al mes"), month],
              [tx("Al año"), month * 12],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="num mt-1 text-2xl tracking-tight">{fmtSubUsd(value as number)}</dd>
              </div>
            ))}
          </dl>
          {active.length > 0 && (
            <ul className="divide-y divide-line border-y border-line">
              {active.map(({ s, next, trial }) => (
                <Row key={s.id} s={s} date={trial ? tx("Gratis hasta el {0}", shortDate(next)) : relDate(next)} onEdit={() => setEditing(s.id)} />
              ))}
            </ul>
          )}
          {canceled.length > 0 && (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted hover:text-fg">{tx("Canceladas ({0})", canceled.length)}</summary>
              <ul className="divide-y divide-line">
                {canceled.map((s) => (
                  <Row key={s.id} s={s} date={tx("Cancelada el {0}", shortDate(s.canceled!))} onEdit={() => setEditing(s.id)} />
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {(editing === "new" || edited) && <SubForm key={editing} item={edited} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function Row({ s, date, onEdit }: { s: Item<"sub">; date: string; onEdit: () => void }) {
  return (
    <li>
      <button onClick={onEdit} aria-label={tx("Editar {0}", s.name)} className="flex w-full items-start gap-4 py-3 text-left hover:bg-hover">
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm ${s.canceled ? "text-muted" : "font-medium"}`}>{s.name}</span>
          <span className="block text-xs text-muted">{repeatText(s.every)}</span>
          {s.notes && <span className="mt-1 line-clamp-2 text-xs whitespace-pre-wrap text-faint">{s.notes}</span>}
        </span>
        <span className="shrink-0 text-right">
          <span className={`num block text-sm ${s.canceled ? "text-muted" : ""}`}>{fmtSubUsd(s.amount)}</span>
          <span className="block text-xs text-muted">{date}</span>
        </span>
      </button>
    </li>
  );
}

function SubForm({ item, onClose }: { item?: Item<"sub">; onClose: () => void }) {
  const today = useToday();
  const [next] = useState(item ? chargeFrom(item, today) : "");
  const [name, setName] = useState(item?.name ?? "");
  const [amount, setAmount] = useState(item?.amount.toString() ?? "");
  const [every, setEvery] = useState<Sub["every"]>(item?.every ?? "monthly");
  const [date, setDate] = useState(next);
  const [trial, setTrial] = useState(!!item && inTrial(item, today));
  const [canceled, setCanceled] = useState(!!item?.canceled);
  const [notes, setNotes] = useState(item?.notes ?? "");
  const valid = name.trim() && amount.trim() && Number(amount) >= 0 && date;

  return (
    <Modal open onClose={onClose} title={item ? tx("Editar suscripción") : tx("Nueva suscripción")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          const data = {
            name: name.trim(),
            amount: Number(amount),
            every,
            // The original date stays unless it was changed: it knows the real day of the month.
            date: item && date === next ? item.date : date,
            trial: trial || undefined,
            canceled: canceled ? (item?.canceled ?? today) : undefined,
            notes: notes.trim() || undefined,
          };
          if (item) patch("sub", item.id, data);
          else create("sub", data);
          onClose();
        }}
      >
        <Field label={tx("Nombre")}>
          <input className={inputCls} autoFocus={!item} placeholder="iCloud+" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Precio (USD)")}>
            <input type="number" min="0" step="any" inputMode="decimal" className={`${inputCls} num`} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label={tx("Se cobra")}>
            <select className={inputCls} value={every} onChange={(e) => setEvery(e.target.value as Sub["every"])}>
              {PERIODS.map((p) => (
                <option key={p} value={p}>
                  {repeatText(p)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={tx("Próximo cobro")}>
          <input type="date" className={`${inputCls} num`} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div>
          <label className="flex min-h-9 items-center gap-2.5 text-sm max-md:min-h-11">
            <input type="checkbox" className="size-4 accent-accent" checked={trial} onChange={(e) => setTrial(e.target.checked)} />
            {tx("Prueba gratis hasta ese día")}
          </label>
          {item && (
            <label className="flex min-h-9 items-center gap-2.5 text-sm max-md:min-h-11">
              <input type="checkbox" className="size-4 accent-accent" checked={canceled} onChange={(e) => setCanceled(e.target.checked)} />
              {tx("Ya la cancelé")}
            </label>
          )}
        </div>
        <Field label={tx("Notas")}>
          <textarea className={inputCls} rows={2} placeholder={tx("Opcional")} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 pt-1 max-md:[&_button]:min-h-11">
          {item && (
            <Button
              type="button"
              variant="danger"
              className="mr-auto"
              onClick={() => {
                const undo = remove("sub", item.id);
                onClose();
                toast(tx("Suscripción borrada"), undo);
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
