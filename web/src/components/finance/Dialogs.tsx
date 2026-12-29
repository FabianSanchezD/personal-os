import { useState } from "react";
import type { Portfolio } from "@/lib/types";
import { Button, Field, inputCls, Modal, plainUsd, Segmented } from "../ui";
import { tx } from "@/lib/i18n";

export type NameDialog =
  | { mode: "newProfile" }
  | { mode: "renameProfile"; id: string; name: string }
  | { mode: "newPortfolio" }
  | { mode: "renamePortfolio"; id: string; name: string };

export function NameModal({
  dialog,
  onClose,
  onSubmit,
  onDelete,
}: {
  dialog: NameDialog | null;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
  /** Present when the thing being renamed can also be deleted. Resolves to false if the user backs out. */
  onDelete?: () => Promise<boolean>;
}) {
  if (!dialog) return null;
  return <NameForm key={JSON.stringify(dialog)} dialog={dialog} onClose={onClose} onSubmit={onSubmit} onDelete={onDelete} />;
}

function NameForm({
  dialog,
  onClose,
  onSubmit,
  onDelete,
}: {
  dialog: NameDialog;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
  onDelete?: () => Promise<boolean>;
}) {
  const [name, setName] = useState("name" in dialog ? dialog.name : "");
  const [error, setError] = useState<string | null>(null);
  const title = {
    newProfile: tx("Nuevo perfil"),
    renameProfile: tx("Renombrar perfil"),
    newPortfolio: tx("Nuevo subportafolio"),
    renamePortfolio: tx("Renombrar subportafolio"),
  }[dialog.mode];
  const placeholder = dialog.mode.includes("Profile") ? "Fabian Sanchez" : tx("Fondo de Emergencia");
  return (
    <Modal open onClose={onClose} title={title}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await onSubmit(name);
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Error");
          }
        }}
      >
        <Field label={tx("Nombre")}>
          <input className={inputCls} autoFocus placeholder={placeholder} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>

        {error && <p className="text-xs text-down">{error}</p>}
        <div className="flex justify-end gap-2 max-md:[&_button]:min-h-11">
          {onDelete && (
            <Button
              type="button"
              variant="danger"
              className="mr-auto"
              onClick={async () => {
                try {
                  if (await onDelete()) onClose();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Error");
                }
              }}
            >
              {tx("Eliminar")}
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button type="submit" disabled={!name.trim()}>
            {tx("Guardar")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CashModal({
  portfolios,
  onClose,
  onSubmit,
}: {
  portfolios: Portfolio[];
  onClose: () => void;
  onSubmit: (actions: Record<string, unknown>[]) => Promise<void>;
}) {
  const [mode, setMode] = useState<"add" | "set">("add");
  const current = () => Object.fromEntries(portfolios.map((pf) => [pf.id, pf.cash ? String(pf.cash) : ""]));
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const adding = mode === "add";
  const parsed = portfolios.map((pf) => ({ id: pf.id, prev: pf.cash ?? 0, amount: Number(values[pf.id] || 0) }));
  const valid = parsed.every((c) => Number.isFinite(c.amount) && c.amount >= 0);
  const next = (c: (typeof parsed)[number]) => (adding ? c.prev + c.amount : c.amount);
  const total = valid ? parsed.reduce((s, c) => s + next(c), 0) : null;
  const changes = adding
    ? parsed.filter((c) => c.amount > 0).map((c) => ({ type: "addCash", id: c.id, amount: c.amount }))
    : parsed.filter((c) => c.amount !== c.prev).map((c) => ({ type: "setCash", id: c.id, cash: c.amount }));

  return (
    <Modal open onClose={onClose} title={tx("Cash disponible")}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          setBusy(true);
          try {
            await onSubmit(changes);
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Error");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Segmented
          value={mode}
          options={[
            { value: "add", label: tx("Agregar") },
            { value: "set", label: tx("Editar total") },
          ]}
          onChange={(m) => {
            if (m === mode) return;
            setMode(m);
            setValues(m === "set" ? current() : {});
            setError(null);
          }}
        />
        {portfolios.map((pf, i) => (
          <Field
            key={pf.id}
            label={`${pf.name} (USD)`}
            hint={
              adding && (
                <span className="num">
                  {plainUsd(pf.cash ?? 0)}
                  {valid && parsed[i].amount > 0 && ` → ${plainUsd(next(parsed[i]))}`}
                </span>
              )
            }
          >
            <input
              type="number"
              step="any"
              min="0"
              autoFocus={i === 0}
              className={`${inputCls} num`}
              placeholder="0.00"
              value={values[pf.id] ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, [pf.id]: e.target.value }))}
            />
          </Field>
        ))}
        {portfolios.length > 1 && total !== null && (
          <div className="num flex justify-between rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-xs">
            <span className="text-muted">Total</span>
            <span>{plainUsd(total)}</span>
          </div>
        )}
        {error && <p className="text-xs text-down">{error}</p>}
        <div className="flex justify-end gap-2 pt-1 max-md:[&_button]:min-h-11">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button type="submit" disabled={!valid || busy || (adding && changes.length === 0)}>
            {busy ? tx("Guardando") : adding ? tx("Agregar") : tx("Guardar")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
