import { useState } from "react";
import { EditIcon, PlusIcon } from "@/components/icons";
import { Check, Empty, Page } from "@/components/kit";
import { toast } from "@/components/Toast";
import { Button, Field, fmtUsd, inputCls, Modal } from "@/components/ui";
import { shortDate } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import type { Item } from "@/lib/os";
import { useMoneyHidden } from "@/lib/privacy";
import { create, nextOrder, patch, remove, useItems } from "@/lib/store";
import { hostOf, parseWish, webLink } from "@/lib/wishes";

export function Wishes() {
  const items = useItems("wish");
  useMoneyHidden();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const open = items.filter((w) => !w.bought);
  const bought = items.filter((w) => w.bought).sort((a, b) => b.bought!.localeCompare(a.bought!));
  const total = open.reduce((sum, w) => sum + (w.price ?? 0), 0);
  const edited = items.find((w) => w.id === editing);
  const parsed = parseWish(text);

  return (
    <Page title={tx("Lista de deseos")} sub={total > 0 ? tx("{0} en total", fmtUsd(total)) : undefined}>
      <div className="max-w-2xl space-y-4">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!parsed.name) return;
            create("wish", { ...parsed, order: nextOrder(items) });
            setText("");
          }}
        >
          <input
            className={`${inputCls} max-md:min-h-11`}
            aria-label={tx("Agregar a la lista")}
            placeholder={tx("Maleta $80, o pega un enlace")}
            autoComplete="off"
            enterKeyHint="done"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button type="submit" disabled={!parsed.name} aria-label={tx("Agregar")} className="shrink-0 max-md:min-h-11 max-md:min-w-11">
            <PlusIcon size={16} />
          </Button>
        </form>
        {!open.length && <Empty>{tx("Lo que quieres comprar, con su precio y su enlace.")}</Empty>}
        {open.length > 0 && (
          <ul className="divide-y divide-line border-y border-line">
            {open.map((w) => (
              <Row key={w.id} w={w} onEdit={() => setEditing(w.id)} />
            ))}
          </ul>
        )}
        {bought.length > 0 && (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted hover:text-fg">{tx("Comprado ({0})", bought.length)}</summary>
            <ul className="divide-y divide-line">
              {bought.map((w) => (
                <Row key={w.id} w={w} onEdit={() => setEditing(w.id)} />
              ))}
            </ul>
          </details>
        )}
      </div>
      {edited && <WishForm key={edited.id} item={edited} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function Row({ w, onEdit }: { w: Item<"wish">; onEdit: () => void }) {
  const today = useToday();
  const toggle = () => {
    const before = w.bought ?? null;
    patch("wish", w.id, { bought: before ? null : today });
    toast(before ? tx("De vuelta en la lista") : tx("Comprado"), () => patch("wish", w.id, { bought: before }));
  };
  return (
    <li className="flex items-start gap-3 py-3">
      <Check on={!!w.bought} label={tx("Comprado: {0}", w.name)} onClick={toggle} />
      <div className="min-w-0 flex-1">
        <div className={`text-sm break-words ${w.bought ? "text-muted line-through" : ""}`}>{w.name}</div>
        {w.url && (
          <a href={w.url} target="_blank" rel="noopener noreferrer" className="block w-fit max-w-full truncate py-0.5 text-xs text-accent-ink hover:underline max-md:py-2">
            {hostOf(w.url)}
          </a>
        )}
        {w.notes && <p className="mt-0.5 line-clamp-2 text-xs whitespace-pre-wrap text-faint">{w.notes}</p>}
        {w.bought && <div className="text-xs text-faint">{shortDate(w.bought)}</div>}
      </div>
      {w.price !== undefined && <span className={`num shrink-0 text-sm ${w.bought ? "text-muted" : ""}`}>{fmtUsd(w.price)}</span>}
      <button
        onClick={onEdit}
        aria-label={tx("Editar {0}", w.name)}
        title={tx("Editar")}
        className="-my-2 flex size-9 shrink-0 items-center justify-center rounded-lg text-faint hover:bg-hover hover:text-fg max-md:-my-3 max-md:size-11"
      >
        <EditIcon size={16} />
      </button>
    </li>
  );
}

function WishForm({ item, onClose }: { item: Item<"wish">; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(item.price?.toString() ?? "");
  const [url, setUrl] = useState(item.url ?? "");
  const [notes, setNotes] = useState(item.notes ?? "");
  const valid = name.trim() && Number(price) >= 0;
  return (
    <Modal open onClose={onClose} title={tx("Editar")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          patch("wish", item.id, {
            name: name.trim(),
            price: price.trim() ? Number(price) : undefined,
            url: webLink(url),
            notes: notes.trim() || undefined,
          });
          onClose();
        }}
      >
        <Field label={tx("Nombre")}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tx("Precio (USD)")}>
          <input type="number" min="0" step="any" inputMode="decimal" className={`${inputCls} num`} placeholder={tx("Opcional")} value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <Field label={tx("Enlace")}>
          <input className={inputCls} inputMode="url" placeholder={tx("Opcional")} value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <Field label={tx("Notas")}>
          <textarea className={inputCls} rows={2} placeholder={tx("Opcional")} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 pt-1 max-md:[&_button]:min-h-11">
          <Button
            type="button"
            variant="danger"
            className="mr-auto"
            onClick={() => {
              const undo = remove("wish", item.id);
              onClose();
              toast(tx("Borrado"), undo);
            }}
          >
            {tx("Borrar")}
          </Button>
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
