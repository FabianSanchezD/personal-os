import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { relDate, ymd } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import type { HeldAsset, NetWorthDay } from "@/lib/types";
import { ChevronIcon } from "../icons";
import { fmtPrice, fmtQty, fmtSigned, fmtUsd, Modal, tone } from "../ui";
import { AssetCell } from "./Positions";

const message = (e: unknown) => (e instanceof Error ? e.message : "Error");
const sum = (d: NetWorthDay) => d.cash + d.value_usd;

/** Every saved day with its net worth. A day opens to show what was held. An empty portfolioId means all of them. */
export function NetWorthHistory({ profileId, portfolioId, onClose }: { profileId: string; portfolioId: string; onClose: () => void }) {
  const url = `/api/history?profile=${profileId}&portfolio=${portfolioId}`;
  const [saved, setSaved] = useState<NetWorthDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<NetWorthDay[]>(url).then(
      (d) => live && setSaved(d),
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, [url]);

  // The server cuts days in UTC, so two of them can end on the same local date: the newest one counts.
  const days = useMemo(() => {
    const all = (saved ?? []).map((d) => ({ ...d, date: ymd(new Date(d.at)) }));
    return all.filter((d, i) => d.date !== all[i - 1]?.date);
  }, [saved]);

  return (
    <Modal open onClose={onClose} title={tx("Historial de patrimonio")}>
      <p className="-mt-2 mb-3 text-xs text-muted">{tx("Se guarda una vez al día, con la última lectura del día.")}</p>
      {error && <p className="text-xs text-down">{error}</p>}
      {!saved && !error && <p className="py-6 text-center text-sm text-faint">{tx("Cargando")}</p>}
      {saved?.length === 0 && (
        <p className="py-6 text-center text-sm text-muted">
          {tx("Aún no hay días guardados. El primero aparece cuando haya precio para todas tus posiciones.")}
        </p>
      )}
      <ul className="divide-y divide-line">
        {days.map((d, i) => {
          const before = days[i + 1];
          const change = before ? sum(d) - sum(before) : 0;
          const open = openDay === d.day;
          return (
            <li key={d.day}>
              <button
                aria-expanded={open}
                onClick={() => setOpenDay(open ? null : d.day)}
                className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-hover"
              >
                <span className={`shrink-0 text-faint ${open ? "" : "-rotate-90"}`}>
                  <ChevronIcon size={16} />
                </span>
                <span className="flex-1 text-sm first-letter:uppercase">{relDate(d.date)}</span>
                <span className="text-right">
                  <span className="num block text-sm">{fmtUsd(sum(d))}</span>
                  {before && <span className={`num block text-[11px] ${tone(change)}`}>{fmtSigned(change)}</span>}
                </span>
              </button>
              {open && <Held url={`${url}&day=${d.day}`} cash={d.cash} />}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

/** The same asset bought several times, or in several sub-portfolios, is one line. */
function merge(assets: HeldAsset[]) {
  const lines = new Map<string, HeldAsset>();
  for (const a of assets) {
    const key = [a.kind, a.symbol, a.quote, a.side, a.leverage].join(":");
    const line = lines.get(key);
    if (line) {
      line.qty += a.qty;
      line.value_usd += a.value_usd;
    } else lines.set(key, { ...a });
  }
  return [...lines].sort(([, a], [, b]) => b.value_usd - a.value_usd);
}

function Held({ url, cash }: { url: string; cash: number }) {
  const [assets, setAssets] = useState<HeldAsset[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<HeldAsset[]>(url).then(
      (a) => live && setAssets(a),
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, [url]);

  if (error) return <p className="pb-3 text-xs text-down">{error}</p>;
  if (!assets) return <p className="pb-3 text-xs text-faint">{tx("Cargando")}</p>;
  if (!assets.length && !cash) return <p className="pb-3 text-xs text-muted">{tx("No tenías posiciones ni efectivo este día.")}</p>;
  return (
    <ul className="mb-3 space-y-3 rounded-lg bg-surface-2 p-3">
      {merge(assets).map(([key, a]) => (
        <li key={key} className="flex items-center justify-between gap-3">
          <AssetCell p={a} />
          <div className="text-right">
            <div className="num text-sm">{fmtUsd(a.value_usd)}</div>
            <div className="num text-[11px] text-faint">
              {fmtQty(a.qty)} @ {fmtPrice(a.price)}
            </div>
          </div>
        </li>
      ))}
      {cash > 0 && (
        <li className="flex items-center justify-between gap-3 text-sm">
          <span>{tx("Cash disponible")}</span>
          <span className="num">{fmtUsd(cash)}</span>
        </li>
      )}
    </ul>
  );
}
