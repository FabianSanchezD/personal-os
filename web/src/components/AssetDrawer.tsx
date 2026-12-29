import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { ChartPoint, ChartRange, NewsItem, PositionView } from "@/lib/types";
import { AssetIcon } from "./AssetIcon";
import { CloseIcon } from "./icons";
import { LineChart } from "./LineChart";
import { NewsRow } from "./News";
import { Button, fmtNative, fmtPct, fmtPrice, fmtQty, fmtSigned, fmtUsd, RangeTabs, tone } from "./ui";
import { locale, tr, tx } from "@/lib/i18n";

const RANGES: ChartRange[] = ["1D", "1S", "1M", "3M", "1A"];

function PriceChart({ p }: { p: PositionView }) {
  const [range, setRange] = useState<ChartRange>("1M");
  const [data, setData] = useState<{ range: ChartRange; points: ChartPoint[] } | null>(null);

  useEffect(() => {
    let live = true;
    api<{ points?: ChartPoint[] }>(`/api/chart?kind=${p.kind}&symbol=${encodeURIComponent(p.symbol)}&range=${range}`)
      .then((j) => live && setData({ range, points: j.points ?? [] }))
      .catch(() => live && setData({ range, points: [] }));
    return () => {
      live = false;
    };
  }, [p.kind, p.symbol, range]);

  const points = data?.points ?? [];
  const loading = data?.range !== range;
  const change = points.length > 1 ? points.at(-1)!.v / points[0].v - 1 : null;

  return (
    <div>
      <div className="mb-3 flex items-end justify-between">
        <div>
          <div className="num text-2xl tracking-tight">${fmtPrice(p.price)}</div>
          <div className={`num text-xs ${change === null || loading ? "text-faint" : tone(change)}`}>
            {change === null || loading ? "--" : tx("{0} en {1}", fmtPct(change), tr(range))}
          </div>
        </div>
        <div className="pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11">
          <RangeTabs value={range} options={RANGES} onChange={setRange} />
        </div>
      </div>
      {points.length ? (
        <div className={loading ? "opacity-40" : ""}>
          <LineChart
            points={points}
            height={240}
            baseline={p.entry}
            baselineLabel={tx("Tu entrada {0}", fmtPrice(p.entry))}
            label={tx("Precio de {0} en {1}", p.symbol, tr(range))}
            formatAxis={(v) => (v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : fmtPrice(v))}
            formatTime={(t) =>
              new Date(t).toLocaleString(locale, data!.range === "1D" ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" })
            }
            tooltip={(i) => (
              <>
                <div className="num text-fg">${fmtPrice(points[i].v)}</div>
                <div className="text-faint">{new Date(points[i].t).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}</div>
              </>
            )}
          />
        </div>
      ) : (
        <div className="flex h-[240px] items-center justify-center text-xs text-faint">
          {loading ? tx("Cargando gráfico") : tx("No hay historial de precio para {0}.", p.symbol)}
        </div>
      )}
    </div>
  );
}

export function AssetDrawer({
  position: p,
  portfolioName,
  news,
  onRead,
  onDismiss,
  onIncrease,
  onClose,
  onDelete,
}: {
  position: PositionView;
  portfolioName: string;
  news: NewsItem[];
  onRead: (id: string) => void;
  onDismiss: () => void;
  onIncrease: () => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onDismiss();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onDismiss]);

  const stats: [string, string, string?][] = [
    [tx("Cantidad"), `${fmtQty(p.qty)}${p.inverse ? " USD" : ""}`],
    [tx("Entrada"), `$${fmtPrice(p.entry)}`],
    [tx("Valor"), fmtUsd(p.value_usd)],
    ["PnL", `${p.inverse ? fmtNative(p.pnl_native, p.pnl_currency) : fmtSigned(p.pnl_usd)} (${fmtPct(p.roe)})`, tone(p.pnl_usd)],
    ...(p.liq_price ? ([[tx("Liquidación aprox."), `$${fmtPrice(p.liq_price)}`]] as [string, string][]) : []),
    [tx("Abierta"), new Date(p.opened_at).toLocaleDateString(locale, { dateStyle: "medium" })],
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && onDismiss()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={p.symbol}
        className="slide-in h-full w-full max-w-lg space-y-6 overflow-y-auto overscroll-contain border-l border-line-strong bg-surface p-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <AssetIcon symbol={p.symbol} kind={p.kind} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-medium">
              {p.symbol}
              {p.kind === "perp" && <span className="text-faint">/{p.quote}</span>}
            </h2>
            <div className="text-xs text-muted">{portfolioName}</div>
          </div>
          <button onClick={onDismiss} autoFocus aria-label={tx("Cerrar panel")} className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg">
            <CloseIcon />
          </button>
        </div>

        <PriceChart key={p.id} p={p} />

        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line">
          {stats.map(([k, v, t]) => (
            <div key={k} className="bg-surface px-3.5 py-3">
              <dt className="text-[11px] text-muted">{k}</dt>
              <dd className={`num mt-1 text-sm ${t ?? ""}`}>{v}</dd>
            </div>
          ))}
          {stats.length % 2 === 1 && <div className="bg-surface" />}
        </dl>
        {p.note && <p className="text-xs leading-relaxed text-muted">{p.note}</p>}

        <div className="flex gap-2 max-md:[&_button]:min-h-11">
          <Button className="flex-1" onClick={onIncrease}>
            {tx("Añadir")}
          </Button>
          <Button variant="ghost" className="flex-1" onClick={onClose}>
            {tx("Cerrar posición")}
          </Button>
        </div>

        <button onClick={onDelete} className="!mt-2 min-h-11 text-xs text-muted hover:text-down">
          {tx("Eliminar sin guardar PnL")}
        </button>

        <section>
          <h3 className="mb-1.5 text-sm font-medium">{tx("News de")} {p.symbol}</h3>
          <div className="-mx-3">
            {news.slice(0, 8).map((n) => (
              <NewsRow key={n.id} item={n} onRead={onRead} />
            ))}
          </div>
          {!news.length && <p className="text-xs text-faint">{tx("Nada relevante en los últimos días.")}</p>}
        </section>
      </div>
    </div>
  );
}
