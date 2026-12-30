import { toggleMoney, useMoneyHidden } from "@/lib/privacy";
import { DitherScene } from "../DitherScene";
import { EyeIcon, EyeOffIcon } from "../icons";
import { fmtPct, fmtSigned, fmtUsd, tone } from "../ui";
import { KIND_LABEL, KINDS } from "./Positions";
import { tx } from "@/lib/i18n";

export interface Totals {
  value: number;
  cost: number;
  unrealized: number;
  realized: number;
  total: number;
  cash: number;
  byKind: Record<(typeof KINDS)[number], number>;
}

/** Net worth over the dithered exchange, then the four figures behind it and the split by asset class. */
export function Overview({ title, totals, closes, onCash, onHistory }: { title: string; totals: Totals; closes: number; onCash: () => void; onHistory: () => void }) {
  const hidden = useMoneyHidden();
  const eye = hidden ? tx("Mostrar montos") : tx("Ocultar montos");
  return (
    <>
      <header className="relative overflow-hidden rounded-2xl border border-line bg-surface">
        <DitherScene subject="exchange" className="absolute inset-0 h-full w-full max-sm:opacity-25" />
        <div className="relative flex min-h-52 flex-col justify-between gap-6 p-5 md:p-6">
          <h2 className="text-sm text-muted">{title}</h2>
          <div>
            <div className="flex items-center gap-1 text-sm text-muted">
              {tx("Patrimonio")}
              <button
                onClick={toggleMoney}
                aria-label={eye}
                title={eye}
                className="-my-1.5 rounded-md p-1.5 hover:bg-hover hover:text-fg max-md:-my-3 max-md:p-3.5"
              >
                {hidden ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
              </button>
            </div>
            <div className="mt-1 text-4xl font-medium tracking-tight tabular-nums md:text-5xl">{fmtUsd(totals.value + totals.cash)}</div>
            <div className="mt-2 text-sm tabular-nums">
              <span className={tone(totals.total)}>{fmtSigned(totals.total)}</span> <span className="text-muted">{tx("PnL total")}</span>
            </div>
            <button onClick={onHistory} className="-mb-2 mt-1 py-2 text-xs text-accent-ink hover:underline max-md:min-h-11">
              {tx("Historial de patrimonio")}
            </button>
          </div>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
        <button onClick={onCash} className="bg-surface p-4 text-left hover:bg-surface-2">
          <div className="text-xs text-muted">{tx("Cash disponible")}</div>
          <div className="num mt-2 text-lg">{fmtUsd(totals.cash)}</div>
          <div className="mt-0.5 text-[11px] text-accent-ink">{tx("Agregar o editar")}</div>
        </button>
        <Kpi label={tx("Valor posiciones")} value={fmtUsd(totals.value)} sub={tx("Costo {0}", fmtUsd(totals.cost))} />
        <Kpi
          label={tx("PnL no realizado")}
          value={fmtSigned(totals.unrealized)}
          sub={totals.cost ? fmtPct(totals.unrealized / totals.cost) : "--"}
          tone={tone(totals.unrealized)}
        />
        <Kpi label={tx("PnL realizado")} value={fmtSigned(totals.realized)} sub={tx("{0} cierre{1}", closes, closes === 1 ? "" : "s")} tone={tone(totals.realized)} />
      </section>

      {totals.value > 0 && (
        <section aria-label={tx("Distribución")} className="px-1">
          <div className="flex h-2 gap-0.5">
            {KINDS.map((k) =>
              totals.byKind[k] > 0 ? (
                <div key={k} className="rounded-sm" style={{ width: `${(totals.byKind[k] / totals.value) * 100}%`, background: `var(--kind-${k})` }} />
              ) : null,
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
            {KINDS.map((k) =>
              totals.byKind[k] > 0 ? (
                <span key={k} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm" style={{ background: `var(--kind-${k})` }} />
                  {KIND_LABEL[k]}
                  <span className="num text-fg">{((totals.byKind[k] / totals.value) * 100).toFixed(1)}%</span>
                </span>
              ) : null,
            )}
          </div>
        </section>
      )}
    </>
  );
}

function Kpi({ label, value, sub, tone: t = "" }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className={`num mt-2 text-lg ${t}`}>{value}</div>
      <div className={`num mt-0.5 text-[11px] ${t || "text-faint"}`}>{sub}</div>
    </div>
  );
}
