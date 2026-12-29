import { useMemo, useState } from "react";
import type { Snapshot } from "@/lib/types";
import { LineChart } from "./LineChart";
import { fmtSigned, fmtUsd, fmtUsdCompact, RangeTabs, tone } from "./ui";
import { locale, tr, tx } from "@/lib/i18n";

type Range = "24H" | "7D" | "30D" | "90D" | "1A";
const RANGE_HOURS: Record<Range, number> = { "24H": 24, "7D": 168, "30D": 720, "90D": 2160, "1A": 8760 };
const RANGES = Object.keys(RANGE_HOURS) as Range[];

interface Point {
  t: number;
  v: number;
  value: number;
}

export function PnlChart({ snapshots }: { snapshots: Snapshot[] }) {
  const [range, setRange] = useState<Range>("30D");

  const points = useMemo<Point[]>(() => {
    // Aggregate per bucket across the selected sub-portfolios, carrying each portfolio's last
    // known value forward so a missing bucket doesn't look like a drop to zero.
    const buckets = [...new Set(snapshots.map((s) => s.bucket))].sort();
    const last = new Map<string, Snapshot>();
    const byBucket = new Map<string, Snapshot[]>();
    for (const s of snapshots) byBucket.set(s.bucket, [...(byBucket.get(s.bucket) ?? []), s]);
    const lastT = buckets.length ? Date.parse(buckets.at(-1)! + ":00:00Z") : 0;
    const cutoff = lastT - RANGE_HOURS[range] * 3600e3;
    const out: Point[] = [];
    for (const b of buckets) {
      for (const s of byBucket.get(b)!) last.set(s.portfolio_id, s);
      const t = Date.parse(b + ":00:00Z");
      if (t < cutoff) continue;
      let pnl = 0;
      let value = 0;
      for (const s of last.values()) {
        pnl += s.unrealized_usd + s.realized_usd;
        value += s.value_usd;
      }
      out.push({ t, v: pnl, value });
    }
    return out;
  }, [snapshots, range]);

  const last = points.at(-1);
  const delta = points.length > 1 ? last!.v - points[0].v : 0;
  const time = (t: number) =>
    new Date(t).toLocaleString(locale, range === "24H" ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });

  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xs text-muted">{tx("Historial de PnL")}</h2>
          <div className={`num mt-1 text-lg ${tone(last?.v ?? 0)}`}>{fmtSigned(last?.v ?? 0)}</div>
          <div className="num text-xs text-faint">{last ? tx("{0} en {1}", fmtSigned(delta), tr(range)) : tx("Sin datos aún")}</div>
        </div>
        <RangeTabs value={range} options={RANGES} onChange={setRange} />
      </div>
      {points.length === 0 ? (
        <div className="flex h-[200px] items-center justify-center text-xs text-faint">
          {tx("Se guarda un punto cada hora mientras la app está corriendo.")}
        </div>
      ) : (
        <LineChart
          points={points}
          baseline={0}
          fromBaseline
          label={tx("Historial de PnL en {0}, último valor {1}", tr(range), fmtSigned(last!.v))}
          formatAxis={fmtUsdCompact}
          formatTime={time}
          tooltip={(i) => (
            <>
              <div className="num text-fg">{fmtSigned(points[i].v)}</div>
              <div className="num text-muted">{tx("Valor")} {fmtUsd(points[i].value)}</div>
              <div className="text-faint">
                {new Date(points[i].t).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}
              </div>
            </>
          )}
        />
      )}
    </section>
  );
}
