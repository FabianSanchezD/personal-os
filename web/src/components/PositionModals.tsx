import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { averageEntry, liquidationPrice, marginNative, pnlNative, settlementCurrency, toUsd } from "@/lib/pnl";
import type { Kind, Portfolio, Position, PositionView, Side } from "@/lib/types";
import { Button, Field, fmtPrice, inputCls, Modal, plainNative, plainQty, plainSigned, Segmented, tone } from "./ui";
import { tx } from "@/lib/i18n";

async function fetchPrice(kind: string, symbol: string): Promise<number | null> {
  if (!symbol.trim()) return null;
  return (await api<{ price: number | null }>(`/api/price?kind=${kind}&symbol=${encodeURIComponent(symbol.trim())}`)).price;
}

const localNow = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

export interface NewPosition {
  portfolioId: string;
  kind: Kind;
  symbol: string;
  quote: string;
  side: Side;
  qty: number;
  entry: number;
  leverage: number;
  openedAt: string;
  note?: string;
}

interface AddProps {
  onClose: () => void;
  portfolios: Portfolio[];
  defaultPortfolioId: string | null;
  onSubmit: (p: NewPosition) => Promise<void>;
}

export function AddPositionModal({ open, ...props }: AddProps & { open: boolean }) {
  return (
    <Modal open={open} onClose={props.onClose} title={tx("Nueva posición")}>
      <AddPositionForm {...props} />
    </Modal>
  );
}

function AddPositionForm({ onClose, portfolios, defaultPortfolioId, onSubmit }: AddProps) {
  const [kind, setKind] = useState<Kind>("crypto");
  const [portfolioId, setPortfolioId] = useState(defaultPortfolioId ?? portfolios[0]?.id ?? "");
  const [symbol, setSymbol] = useState("");
  const [margin, setMargin] = useState<"USDT" | "USDC" | "COIN">("USDT");
  const [side, setSide] = useState<Side>("long");
  const [leverage, setLeverage] = useState("10");
  const [qty, setQty] = useState("");
  const [entry, setEntry] = useState("");
  const [openedAt, setOpenedAt] = useState(localNow);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingPrice, setLoadingPrice] = useState(false);

  const sym = symbol.trim().toUpperCase();
  const quote = kind === "perp" ? (margin === "COIN" ? sym || "BTC" : margin) : "USD";
  const draft: Position = {
    id: "",
    portfolio_id: portfolioId,
    kind,
    symbol: sym || "BTC",
    quote,
    side: kind === "perp" ? side : "long",
    qty: Number(qty) || 0,
    entry: Number(entry) || 0,
    leverage: kind === "perp" ? Number(leverage) || 1 : 1,
    status: "open",
    opened_at: "",
    closed_at: null,
    note: null,
  };
  const inverse = kind === "perp" && margin === "COIN";
  const valid = draft.qty > 0 && draft.entry > 0 && sym.length > 0 && portfolioId;

  const qtyLabel =
    kind === "stock"
      ? tx("Acciones")
      : kind === "crypto"
        ? tx("Cantidad{0}", sym ? ` (${sym})` : "")
        : inverse
          ? tx("Tamaño (contratos en USD)")
          : tx("Tamaño{0}", sym ? ` (${sym})` : "");

  async function useCurrent() {
    setLoadingPrice(true);
    setError(null);
    try {
      let p = await fetchPrice(kind, sym);
      // A crypto lookup for a stock ticker (QQQ, SOFI...) fails: try it as a stock and switch the type.
      if (!p && kind === "crypto") {
        p = await fetchPrice("stock", sym);
        if (p) setKind("stock");
      }
      if (p) setEntry(String(p));
      else setError(tx("No se encontró precio para {0}", sym));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setLoadingPrice(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      if (kind === "crypto" && !(await fetchPrice("crypto", sym)) && (await fetchPrice("stock", sym))) {
        setKind("stock");
        throw new Error(tx("{0} es una acción: se cambió el tipo a \"Acción\". Revisa y vuelve a agregar.", sym));
      }
      await onSubmit({
        portfolioId,
        kind,
        symbol: sym,
        quote,
        side: draft.side,
        qty: draft.qty,
        entry: draft.entry,
        leverage: draft.leverage,
        openedAt: new Date(openedAt).toISOString(),
        note: note.trim() || undefined,
      });
      setSymbol("");
      setQty("");
      setEntry("");
      setNote("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form onSubmit={submit} className="space-y-3">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: "crypto", label: "Crypto" },
            { value: "stock", label: tx("Acción") },
            { value: "perp", label: tx("Perpetuo") },
          ]}
        />

        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Subportafolio")}>
            <select className={inputCls} value={portfolioId} onChange={(e) => setPortfolioId(e.target.value)}>
              {portfolios.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={kind === "stock" ? "Ticker" : tx("Activo")}>
            <input
              className={`${inputCls} uppercase`}
              placeholder={kind === "stock" ? "AAPL" : "BTC"}
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              autoFocus
            />
          </Field>
        </div>

        {kind === "perp" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label={tx("Par / margen")}>
                <Segmented
                  value={margin}
                  onChange={setMargin}
                  options={[
                    { value: "USDT", label: `${sym || "BTC"}/USDT` },
                    { value: "USDC", label: "USDC" },
                    { value: "COIN", label: `${sym || "BTC"}/${sym || "BTC"}` },
                  ]}
                />
              </Field>
              <Field label={tx("Dirección")}>
                <Segmented
                  value={side}
                  onChange={setSide}
                  options={[
                    { value: "long", label: "Long" },
                    { value: "short", label: "Short" },
                  ]}
                />
              </Field>
            </div>
            <Field label="Leverage" hint={`${leverage}x`}>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={125}
                  value={leverage}
                  onChange={(e) => setLeverage(e.target.value)}
                  className="flex-1 accent-accent"
                />
                <input
                  type="number"
                  className={`${inputCls} num w-20`}
                  value={leverage}
                  min={1}
                  max={200}
                  step="any"
                  onChange={(e) => setLeverage(e.target.value)}
                />
              </div>
            </Field>
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={qtyLabel}>
            <input
              type="number"
              step="any"
              min="0"
              className={`${inputCls} num`}
              placeholder="0.00"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </Field>
          <Field
            label={tx("Precio de entrada")}
            hint={
              <button type="button" onClick={useCurrent} className="hover:text-fg" disabled={!sym || loadingPrice}>
                {loadingPrice ? tx("buscando") : tx("usar actual")}
              </button>
            }
          >
            <input
              type="number"
              step="any"
              min="0"
              className={`${inputCls} num`}
              placeholder="0.00"
              value={entry}
              onChange={(e) => setEntry(e.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx("Fecha")}>
            <input
              type="datetime-local"
              className={`${inputCls} num`}
              value={openedAt}
              onChange={(e) => setOpenedAt(e.target.value)}
            />
          </Field>
          <Field label={tx("Nota")}>
            <input className={inputCls} placeholder={tx("Opcional")} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>

        {valid && (
          <div className="num grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-xs">
            {kind === "perp" ? (
              <>
                <span className="text-muted">{tx("Nocional")}</span>
                <span className="text-right">
                  {inverse ? `${fmtPrice(draft.qty)} USD` : `${fmtPrice(draft.qty * draft.entry)} ${quote}`}
                </span>
                <span className="text-muted">{tx("Margen")}</span>
                <span className="text-right">
                  {fmtPrice(marginNative(draft))} {settlementCurrency(draft)}
                </span>
                <span className="text-muted">{tx("Liquidación aprox.")}</span>
                <span className="text-right text-down">{fmtPrice(liquidationPrice(draft))}</span>
              </>
            ) : (
              <>
                <span className="text-muted">{tx("Costo")}</span>
                <span className="text-right">${fmtPrice(draft.qty * draft.entry)}</span>
              </>
            )}
          </div>
        )}

        {error && <p className="text-xs text-down">{error}</p>}

        <div className="flex justify-end gap-2 pt-1 max-md:[&_button]:min-h-11">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button type="submit" disabled={!valid || busy}>
            {busy ? tx("Guardando") : tx("Agregar")}
          </Button>
        </div>
      </form>
    </>
  );
}

interface CloseProps {
  onClose: () => void;
  onSubmit: (v: { id: string; qty: number; price: number; fees: number; closedAt: string }) => Promise<void>;
}

export function ClosePositionModal({ position, ...props }: CloseProps & { position: PositionView | null }) {
  if (!position) return null;
  return <ClosePositionForm key={position.id} position={position} {...props} />;
}

function ClosePositionForm({ position, onClose, onSubmit }: CloseProps & { position: PositionView }) {
  const [pct, setPct] = useState(100);
  const [qty, setQty] = useState(String(position.qty));
  const [price, setPrice] = useState(position.price ? String(position.price) : "");
  const [fees, setFees] = useState("");
  const [closedAt, setClosedAt] = useState(localNow);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo(() => {
    const q = Number(qty);
    const p = Number(price);
    if (!(q > 0 && p > 0)) return null;
    const native = pnlNative(position, p, Math.min(q, position.qty));
    return { native, usd: toUsd(position, native, p) - (Number(fees) || 0) };
  }, [position, qty, price, fees]);

  const unit = position.inverse ? "USD" : position.symbol;
  // Same tolerance as the server: rounding dust counts as a full close.
  const left = position.qty - Number(qty);
  const dust = position.qty * 1e-9;
  const tooMuch = left < -dust;
  const partial = left > dust;
  const setFraction = (f: number) => {
    setPct(f);
    setQty(String(+(position.qty * (f / 100)).toPrecision(12)));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!preview) return;
    setBusy(true);
    try {
      await onSubmit({
        id: position.id,
        qty: Number(qty),
        price: Number(price),
        fees: Number(fees) || 0,
        closedAt: new Date(closedAt).toISOString(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={tx("Cerrar {0}{1}", position.symbol, position.kind === "perp" ? `/${position.quote}` : "")}>
      <form onSubmit={submit} className="space-y-3">
        <Field label={tx("Cantidad a cerrar ({0})", unit)} hint={tx("de {0}", plainQty(position.qty))}>
          <input
            type="number"
            step="any"
            className={`${inputCls} num`}
            value={qty}
            onChange={(e) => {
              setQty(e.target.value);
              setPct(0);
            }}
          />
        </Field>
        <div className="flex gap-1.5">
          {[25, 50, 75, 100].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFraction(f)}
              className={`num flex-1 rounded-md border py-1 text-[11px] max-md:min-h-11 ${
                pct === f ? "border-line-strong bg-active text-fg" : "border-line text-muted hover:text-fg"
              }`}
            >
              {f}%
            </button>
          ))}
        </div>
        {preview && (
          <p className={`text-xs ${tooMuch ? "text-down" : "text-muted"}`}>
            {tooMuch
              ? tx("Solo tienes {0} {1}.", plainQty(position.qty), unit)
              : partial
                ? tx("Quedan abiertos {0} {1} ({2}%).", plainQty(left), unit, +((left / position.qty) * 100).toFixed(2))
                : tx("Se cierra la posición completa.")}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Precio de salida")}>
            <input type="number" step="any" className={`${inputCls} num`} value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label={tx("Comisiones (USD)")}>
            <input
              type="number"
              step="any"
              min="0"
              className={`${inputCls} num`}
              placeholder="0"
              value={fees}
              onChange={(e) => setFees(e.target.value)}
            />
          </Field>
        </div>
        <Field label={tx("Fecha")}>
          <input type="datetime-local" className={`${inputCls} num`} value={closedAt} onChange={(e) => setClosedAt(e.target.value)} />
        </Field>

        {preview && (
          <div className="num flex items-center justify-between rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-xs">
            <span className="text-muted">{tx("PnL realizado")}</span>
            <span className={tone(preview.usd)}>
              {position.inverse ? `${plainNative(preview.native, position.pnl_currency)} · ` : ""}
              {plainSigned(preview.usd)}
            </span>
          </div>
        )}
        {error && <p className="text-xs text-down">{error}</p>}
        <div className="flex justify-end gap-2 pt-1 max-md:[&_button]:min-h-11">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button type="submit" disabled={!preview || tooMuch || busy}>
            {busy ? tx("Guardando") : partial ? tx("Cerrar parte y guardar PnL") : tx("Cerrar y guardar PnL")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface IncreaseProps {
  onClose: () => void;
  onSubmit: (v: { id: string; qty: number; price: number }) => Promise<void>;
}

export function IncreasePositionModal({ position, ...props }: IncreaseProps & { position: PositionView | null }) {
  if (!position) return null;
  return <IncreasePositionForm key={position.id} position={position} {...props} />;
}

function IncreasePositionForm({ position, onClose, onSubmit }: IncreaseProps & { position: PositionView }) {
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState(position.price ? String(position.price) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unit = position.inverse ? "USD" : position.symbol;
  const preview = useMemo(() => {
    const q = Number(qty);
    const p = Number(price);
    if (!(q > 0 && p > 0)) return null;
    return { entry: averageEntry(position, q, p), qty: position.qty + q };
  }, [position, qty, price]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!preview) return;
    setBusy(true);
    try {
      await onSubmit({ id: position.id, qty: Number(qty), price: Number(price) });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={tx("Añadir a {0}{1}", position.symbol, position.kind === "perp" ? `/${position.quote}` : "")}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Cantidad a añadir ({0})", unit)} hint={tx("tienes {0}", plainQty(position.qty))}>
            <input
              type="number"
              step="any"
              min="0"
              autoFocus
              className={`${inputCls} num`}
              placeholder="0.00"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </Field>
          <Field label={tx("Precio de compra")}>
            <input type="number" step="any" min="0" className={`${inputCls} num`} value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
        </div>
        {preview && (
          <div className="num grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-xs">
            <span className="text-muted">{tx("Entrada actual")}</span>
            <span className="text-right">{fmtPrice(position.entry)}</span>
            <span className="text-muted">{tx("Nueva entrada promedio")}</span>
            <span className="text-right">{fmtPrice(preview.entry)}</span>
            <span className="text-muted">{tx("Nueva cantidad")}</span>
            <span className="text-right">{plainQty(preview.qty)}</span>
          </div>
        )}
        {error && <p className="text-xs text-down">{error}</p>}
        <div className="flex justify-end gap-2 pt-1 max-md:[&_button]:min-h-11">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button type="submit" disabled={!preview || busy}>
            {busy ? tx("Guardando") : tx("Añadir a la posición")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
