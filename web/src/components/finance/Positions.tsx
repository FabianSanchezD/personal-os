import { useMemo, useState } from "react";
import type { PositionView, StateResponse } from "@/lib/types";
import { AssetIcon } from "../AssetIcon";
import { CheckIcon, CloseIcon, PlusIcon } from "../icons";
import { Empty } from "../kit";
import { Button, fmtNative, fmtPct, fmtPrice, fmtQty, fmtSigned, fmtUsd, Segmented, tone } from "../ui";
import { locale, tx } from "@/lib/i18n";

export const KIND_LABEL = { crypto: "Crypto", stock: tx("Acción"), perp: "Perp" } as const;
export const KINDS = ["crypto", "stock", "perp"] as const;

const th = "px-2 first:pl-4 last:pr-3 py-2.5 text-left text-[11px] font-normal text-faint whitespace-nowrap";
const td = "px-2 first:pl-4 last:pr-3 py-2.5 whitespace-nowrap";

export function AssetCell({
  p,
  portfolio,
}: {
  p: { symbol: string; kind: PositionView["kind"]; quote: string; side: string; leverage: number };
  portfolio?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <AssetIcon symbol={p.symbol} kind={p.kind} />
      <div>
        <div className="text-sm font-medium">
          {p.symbol}
          {p.kind === "perp" && <span className="font-normal text-faint">/{p.quote}</span>}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-faint">
          {KIND_LABEL[p.kind]}
          {p.kind === "perp" && (
            <>
              <span className={p.side === "long" ? "text-up" : "text-down"}>{p.side === "long" ? "Long" : "Short"}</span>
              <span className="num">{p.leverage}x</span>
              {p.symbol === p.quote && <span>{tx("inverso")}</span>}
            </>
          )}
          {portfolio && <span>· {portfolio}</span>}
        </div>
      </div>
    </div>
  );
}

type OpenSortKey = "symbol" | "value" | "pnl";

function useSorted(rows: PositionView[]) {
  const [sort, setSort] = useState<{ key: OpenSortKey; dir: "asc" | "desc" }>({ key: "value", dir: "desc" });
  const sorted = useMemo(() => {
    const get = (p: PositionView): number | string => {
      switch (sort.key) {
        case "symbol":
          return p.symbol;
        case "value":
          return p.value_usd;
        case "pnl":
          return p.pnl_usd;
      }
    };
    const m = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      return (typeof x === "string" ? x.localeCompare(y as string) : x - (y as number)) * m;
    });
  }, [rows, sort]);
  const toggle = (key: OpenSortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "desc" ? "asc" : "desc" } : { key, dir: key === "symbol" ? "asc" : "desc" }));
  return { sorted, sort, toggle };
}

function OpenTable({
  rows,
  showPortfolio,
  pfName,
  onSelect,
  onClose,
  onIncrease,
  onDelete,
}: {
  rows: PositionView[];
  showPortfolio: boolean;
  pfName: (id: string) => string;
  onSelect: (p: PositionView) => void;
  onClose: (p: PositionView) => void;
  onIncrease: (p: PositionView) => void;
  onDelete: (p: PositionView) => void;
}) {
  const { sorted, sort, toggle } = useSorted(rows);
  const sortTh = (key: OpenSortKey, label: string, right = true) => (
    <th className={`${th} ${right ? "text-right" : ""}`} aria-sort={sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        onClick={() => toggle(key)}
        className={`inline-flex items-center gap-1 hover:text-fg ${sort.key === key ? "text-fg" : ""}`}
      >
        {label}
        <span className="text-[9px]">{sort.key === key ? (sort.dir === "desc" ? "▼" : "▲") : ""}</span>
      </button>
    </th>
  );
  const hasPerps = rows.some((p) => p.kind === "perp");
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-line">
          {sortTh("symbol", tx("Activo"), false)}
          <th className={`${th} text-right`}>{tx("Cantidad")}</th>
          <th className={`${th} text-right`}>{tx("Precio / entrada")}</th>
          {hasPerps && <th className={`${th} text-right`}>Liq.</th>}
          {sortTh("value", tx("Valor"))}
          {sortTh("pnl", "PnL")}
          <th className={th} />
        </tr>
      </thead>
      <tbody>
        {sorted.map((p) => (
          <tr key={p.id} onClick={() => onSelect(p)} className="group cursor-pointer border-b border-line last:border-0 hover:bg-hover">
            <td className={td}>
              <button
                className="rounded-lg text-left"
                aria-label={tx("Ver gráfico de {0}", p.symbol)}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(p);
                }}
              >
                <AssetCell p={p} portfolio={showPortfolio ? pfName(p.portfolio_id) : undefined} />
              </button>
            </td>
            <td className={`${td} num text-right`}>
              {fmtQty(p.qty)}
              {p.inverse && <span className="text-faint"> USD</span>}
            </td>
            <td className={`${td} num text-right`}>
              <div>{fmtPrice(p.price)}</div>
              <div className="text-[11px] text-faint">{fmtPrice(p.entry)}</div>
            </td>
            {hasPerps && (
              <td className={`${td} num text-right text-xs text-faint`}>
                {p.liq_price ? fmtPrice(p.liq_price) : "--"}
                {p.liq_price && p.price && (p.side === "long" ? p.price <= p.liq_price : p.price >= p.liq_price) && (
                  <div className="text-[10px] text-down">{tx("liquidada")}</div>
                )}
              </td>
            )}
            <td className={`${td} num text-right`}>{fmtUsd(p.value_usd)}</td>
            <td className={`${td} num text-right ${tone(p.pnl_usd)}`}>
              <div>{p.inverse ? fmtNative(p.pnl_native, p.pnl_currency) : fmtSigned(p.pnl_usd)}</div>
              <div className="text-[10px] opacity-70">
                {p.inverse ? `${fmtSigned(p.pnl_usd)} · ` : ""}
                {fmtPct(p.roe)}
              </div>
            </td>
            <td className={`${td} text-right`}>
              <span className="inline-flex gap-0.5" onClick={(e) => e.stopPropagation()}>
                <RowAction label={tx("Añadir a {0}", p.symbol)} onClick={() => onIncrease(p)}>
                  <PlusIcon size={15} />
                </RowAction>
                <RowAction label={tx("Cerrar {0} y guardar PnL", p.symbol)} onClick={() => onClose(p)}>
                  <CheckIcon size={15} />
                </RowAction>
                <RowAction label={tx("Eliminar {0} sin guardar PnL", p.symbol)} onClick={() => onDelete(p)} danger>
                  <CloseIcon size={15} />
                </RowAction>
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RowAction({
  label,
  danger = false,
  onClick,
  children,
}: {
  label: string;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`rounded-md p-1.5 text-muted pointer-coarse:p-3.5 hover:bg-active ${danger ? "hover:text-down" : "hover:text-fg"}`}
    >
      {children}
    </button>
  );
}

function RealizedTable({
  rows,
  showPortfolio,
  pfName,
  onDelete,
}: {
  rows: StateResponse["events"];
  showPortfolio: boolean;
  pfName: (id: string) => string;
  onDelete: (id: string) => void;
}) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-line">
          <th className={th}>{tx("Fecha")}</th>
          <th className={th}>{tx("Activo")}</th>
          {showPortfolio && <th className={th}>{tx("Subportafolio")}</th>}
          <th className={`${th} text-right`}>{tx("Cantidad")}</th>
          <th className={`${th} text-right`}>{tx("Entrada")}</th>
          <th className={`${th} text-right`}>{tx("Salida")}</th>
          <th className={`${th} text-right`}>{tx("Comisiones")}</th>
          <th className={`${th} text-right`}>PnL</th>
          <th className={th} />
        </tr>
      </thead>
      <tbody>
        {rows.map((e) => {
          const net = e.pnl_usd - e.fees_usd;
          const inverse = e.kind === "perp" && e.symbol === e.quote;
          return (
            <tr key={e.id} className="group border-b border-line last:border-0 hover:bg-hover">
              <td className={`${td} num text-xs text-muted`}>
                {new Date(e.ts).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}
              </td>
              <td className={td}>
                <AssetCell p={e} />
              </td>
              {showPortfolio && <td className={`${td} text-xs text-muted`}>{pfName(e.portfolio_id)}</td>}
              <td className={`${td} num text-right`}>
                {fmtQty(e.qty)}
                {inverse && <span className="text-faint"> USD</span>}
              </td>
              <td className={`${td} num text-right text-muted`}>{fmtPrice(e.entry)}</td>
              <td className={`${td} num text-right`}>{fmtPrice(e.exit_price)}</td>
              <td className={`${td} num text-right text-xs text-faint`}>{e.fees_usd ? fmtUsd(e.fees_usd) : "--"}</td>
              <td className={`${td} num text-right ${tone(net)}`}>
                <div>{fmtSigned(net)}</div>
                {inverse && <div className="text-[10px] opacity-70">{fmtNative(e.pnl_native, e.pnl_currency)}</div>}
              </td>
              <td className={`${td} text-right`}>
                <button
                  onClick={() => onDelete(e.id)}
                  className="rounded-md p-1.5 text-faint opacity-0 group-hover:opacity-100 hover:text-down focus-visible:opacity-100 pointer-coarse:p-4 pointer-coarse:opacity-100"
                  aria-label={tx("Eliminar registro")}
                >
                  <CloseIcon size={14} />
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const liquidated = (p: PositionView) => !!p.liq_price && !!p.price && (p.side === "long" ? p.price <= p.liq_price : p.price >= p.liq_price);

/** The open positions as rows with the key figures. Tapping one opens the drawer, which has every action. */
function OpenList({ rows, showPortfolio, pfName, onSelect }: { rows: PositionView[]; showPortfolio: boolean; pfName: (id: string) => string; onSelect: (p: PositionView) => void }) {
  const { sorted, sort, toggle } = useSorted(rows);
  const arrow = sort.dir === "desc" ? " ↓" : " ↑";
  return (
    <>
      <div className="border-b border-line px-3 py-2 [&_button]:min-h-10">
        <Segmented
          value={sort.key}
          onChange={toggle}
          options={(
            [
              ["value", tx("Valor")],
              ["pnl", "PnL"],
              ["symbol", tx("Activo")],
            ] as const
          ).map(([value, label]) => ({ value, label: sort.key === value ? label + arrow : label }))}
        />
      </div>
      <ul className="divide-y divide-line">
        {sorted.map((p) => (
          <li key={p.id}>
            <button onClick={() => onSelect(p)} className="block w-full px-3 py-3 text-left hover:bg-hover" aria-label={tx("Ver {0}", p.symbol)}>
              <span className="flex items-center justify-between gap-3">
                <AssetCell p={p} portfolio={showPortfolio ? pfName(p.portfolio_id) : undefined} />
                <span className="num shrink-0 text-right">
                  <span className="block text-sm">{fmtUsd(p.value_usd)}</span>
                  <span className={`block text-xs ${tone(p.pnl_usd)}`}>
                    {fmtSigned(p.pnl_usd)} ({fmtPct(p.roe)})
                  </span>
                </span>
              </span>
              <span className="num mt-1.5 flex flex-wrap justify-between gap-x-3 text-[11px] text-faint">
                <span>
                  {fmtQty(p.qty)}
                  {p.inverse && " USD"} a {fmtPrice(p.price)}
                </span>
                <span>{tx("Entrada")} {fmtPrice(p.entry)}</span>
                {p.liq_price && <span className={liquidated(p) ? "text-down" : ""}>{liquidated(p) ? tx("Liquidada") : "Liq."} {fmtPrice(p.liq_price)}</span>}
                {p.inverse && <span className={tone(p.pnl_usd)}>{fmtNative(p.pnl_native, p.pnl_currency)}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function RealizedList({ rows, showPortfolio, pfName, onDelete }: { rows: StateResponse["events"]; showPortfolio: boolean; pfName: (id: string) => string; onDelete: (id: string) => void }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((e) => {
        const net = e.pnl_usd - e.fees_usd;
        const inverse = e.kind === "perp" && e.symbol === e.quote;
        return (
          <li key={e.id} className="py-3 pl-3">
            <div className="flex items-center gap-2">
              <AssetCell p={e} portfolio={showPortfolio ? pfName(e.portfolio_id) : undefined} />
              <div className={`num ml-auto shrink-0 text-right ${tone(net)}`}>
                <div className="text-sm">{fmtSigned(net)}</div>
                {inverse && <div className="text-[11px]">{fmtNative(e.pnl_native, e.pnl_currency)}</div>}
              </div>
              <button onClick={() => onDelete(e.id)} aria-label={tx("Eliminar registro de {0}", e.symbol)} className="flex size-11 shrink-0 items-center justify-center rounded-md text-faint hover:text-down">
                <CloseIcon size={14} />
              </button>
            </div>
            <div className="num mt-1.5 flex flex-wrap justify-between gap-x-3 pr-3 text-[11px] text-faint">
              <span>{new Date(e.ts).toLocaleDateString(locale, { dateStyle: "medium" })}</span>
              <span>
                {fmtQty(e.qty)}
                {inverse && " USD"}, {fmtPrice(e.entry)} → {fmtPrice(e.exit_price)}
              </span>
              {e.fees_usd ? <span>{tx("Comisión")} {fmtUsd(e.fees_usd)}</span> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Open positions and realized PnL: a table when the column is wide enough, rows otherwise. */
export function Positions({
  tab,
  onTab,
  open,
  events,
  showPortfolio,
  pfName,
  onSelect,
  onClose,
  onIncrease,
  onDelete,
  onDeleteEvent,
  onAdd,
}: {
  tab: "open" | "realized";
  onTab: (t: "open" | "realized") => void;
  open: PositionView[];
  events: StateResponse["events"];
  showPortfolio: boolean;
  pfName: (id: string) => string;
  onSelect: (p: PositionView) => void;
  onClose: (p: PositionView) => void;
  onIncrease: (p: PositionView) => void;
  onDelete: (p: PositionView) => void;
  onDeleteEvent: (id: string) => void;
  onAdd: () => void;
}) {
  const shown = { showPortfolio, pfName };
  return (
    <section className="@container rounded-2xl border border-line bg-surface">
      <div className="flex gap-1 border-b border-line px-3 pt-2">
        {(
          [
            ["open", tx("Abiertas"), open.length],
            ["realized", tx("PnL realizado"), events.length],
          ] as const
        ).map(([k, label, n]) => (
          <button
            key={k}
            onClick={() => onTab(k)}
            aria-pressed={tab === k}
            className={`-mb-px border-b px-3 py-2.5 text-xs max-md:min-h-11 ${tab === k ? "border-fg text-fg" : "border-transparent text-muted hover:text-fg"}`}
          >
            {label} <span className="num text-faint">{n}</span>
          </button>
        ))}
      </div>
      {tab === "open" && !open.length ? (
        <Empty action={<Button variant="ghost" className="max-md:min-h-11" onClick={onAdd}>{tx("Agregar la primera")}</Button>}>{tx("No hay posiciones abiertas.")}</Empty>
      ) : tab === "realized" && !events.length ? (
        <Empty>{tx("Al cerrar una posición, su PnL queda guardado aquí.")}</Empty>
      ) : (
        <>
          <div className="hidden overflow-x-auto @2xl:block">
            {tab === "open" ? (
              <OpenTable rows={open} {...shown} onSelect={onSelect} onClose={onClose} onIncrease={onIncrease} onDelete={onDelete} />
            ) : (
              <RealizedTable rows={events} {...shown} onDelete={onDeleteEvent} />
            )}
          </div>
          <div className="@2xl:hidden">
            {tab === "open" ? <OpenList rows={open} {...shown} onSelect={onSelect} /> : <RealizedList rows={events} {...shown} onDelete={onDeleteEvent} />}
          </div>
        </>
      )}
    </section>
  );
}
