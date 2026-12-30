import { useCallback, useMemo, useState } from "react";
import { AssetDrawer } from "@/components/AssetDrawer";
import { ProfileSwitcher, Subportfolios } from "@/components/finance/Accounts";
import { CashModal, NameModal, type NameDialog } from "@/components/finance/Dialogs";
import { NetWorthHistory } from "@/components/finance/NetWorthHistory";
import { Overview } from "@/components/finance/Overview";
import { Positions } from "@/components/finance/Positions";
import { Page } from "@/components/kit";
import { NewsPanel, useNews } from "@/components/News";
import { PnlChart } from "@/components/PnlChart";
import { AddPositionModal, ClosePositionModal, IncreasePositionModal, type NewPosition } from "@/components/PositionModals";
import { toast } from "@/components/Toast";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { locale, tx } from "@/lib/i18n";
import { loadPortfolio, portfolioAction, usePortfolio } from "@/lib/portfolio";
import { useMoneyHidden } from "@/lib/privacy";
import { go } from "@/lib/route";
import type { PositionView } from "@/lib/types";

const action = (body: Record<string, unknown>) => api<{ id?: string }>("/api/action", body);
const report = (e: unknown) => toast(e instanceof Error ? e.message : "Error");

export function Finance() {
  const data = usePortfolio();
  const news = useNews();
  useMoneyHidden();
  // Sub-portfolio filter. An id that no longer exists (deleted, or another profile's) means all.
  const [picked, setPicked] = useState("all");
  const [tab, setTab] = useState<"open" | "realized">("open");
  const [adding, setAdding] = useState(false);
  const [closing, setClosing] = useState<PositionView | null>(null);
  const [increasing, setIncreasing] = useState<PositionView | null>(null);
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [editingCash, setEditingCash] = useState(false);
  const [showingHistory, setShowingHistory] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const closeDetail = useCallback(() => setDetailId(null), []);

  const portfolios = useMemo(() => data?.portfolios ?? [], [data]);
  const selected = portfolios.some((p) => p.id === picked) ? picked : "all";
  const inScope = useCallback((portfolioId: string) => selected === "all" || portfolioId === selected, [selected]);

  const open = useMemo(() => (data?.positions ?? []).filter((p) => p.status === "open" && inScope(p.portfolio_id)), [data, inScope]);
  const events = useMemo(() => (data?.events ?? []).filter((e) => inScope(e.portfolio_id)), [data, inScope]);
  const snapshots = useMemo(() => (data?.snapshots ?? []).filter((s) => inScope(s.portfolio_id)), [data, inScope]);

  const totals = useMemo(() => {
    const value = open.reduce((s, p) => s + p.value_usd, 0);
    const cost = open.reduce((s, p) => s + p.cost_usd, 0);
    const unrealized = open.reduce((s, p) => s + p.pnl_usd, 0);
    const realized = events.reduce((s, e) => s + e.pnl_usd - e.fees_usd, 0);
    const byKind = { crypto: 0, stock: 0, perp: 0 };
    for (const p of open) byKind[p.kind] += p.value_usd;
    const cash = portfolios.filter((pf) => inScope(pf.id)).reduce((s, pf) => s + (pf.cash ?? 0), 0);
    return { value, cost, unrealized, realized, total: unrealized + realized, byKind, cash };
  }, [open, events, portfolios, inScope]);

  const perPortfolio = useMemo(() => {
    const m = new Map<string, { value: number; pnl: number }>();
    for (const pf of portfolios) m.set(pf.id, { value: pf.cash ?? 0, pnl: 0 });
    for (const p of data?.positions ?? []) {
      if (p.status !== "open") continue;
      const e = m.get(p.portfolio_id);
      if (e) {
        e.value += p.value_usd;
        e.pnl += p.pnl_usd;
      }
    }
    for (const ev of data?.events ?? []) {
      const e = m.get(ev.portfolio_id);
      if (e) e.pnl += ev.pnl_usd - ev.fees_usd;
    }
    return m;
  }, [data, portfolios]);

  if (!data) {
    return (
      <Page title={tx("Finanzas")} wide>
        <p className="text-sm text-faint">{tx("Cargando el portafolio")}</p>
      </Page>
    );
  }

  const detail = open.find((p) => p.id === detailId) ?? null;
  const pfName = (id: string) => portfolios.find((p) => p.id === id)?.name ?? "";

  const switchProfile = (id: string | null) => {
    setPicked("all");
    setDetailId(null);
    loadPortfolio(id).catch(report);
  };

  async function submitName(name: string) {
    if (!nameDialog || !data) return;
    if (nameDialog.mode === "newProfile") {
      const r = await action({ type: "createProfile", name });
      switchProfile(r.id!);
    } else if (nameDialog.mode === "renameProfile") {
      await portfolioAction({ type: "renameProfile", id: nameDialog.id, name });
    } else if (nameDialog.mode === "newPortfolio") {
      const r = await portfolioAction({ type: "createPortfolio", profileId: data.profileId, name });
      setPicked(r.id!);
    } else {
      await portfolioAction({ type: "renamePortfolio", id: nameDialog.id, name });
    }
  }

  // Server deletes can't be undone, so these ask first.
  async function deleteNamed() {
    if (!nameDialog || !data) return false;
    if (nameDialog.mode === "renameProfile") {
      if (!confirm(tx("¿Eliminar el perfil \"{0}\" con todos sus subportafolios y PnL?", nameDialog.name))) return false;
      await action({ type: "deleteProfile", id: nameDialog.id });
      switchProfile(nameDialog.id === data.profileId ? null : data.profileId);
    } else if (nameDialog.mode === "renamePortfolio") {
      if (!confirm(tx("¿Eliminar \"{0}\" con sus posiciones y PnL guardado?", nameDialog.name))) return false;
      await portfolioAction({ type: "deletePortfolio", id: nameDialog.id });
      setPicked("all");
    }
    return true;
  }

  async function deletePosition(p: PositionView) {
    if (!confirm(tx("¿Eliminar {0} sin registrar PnL? Usa \"Cerrar\" para guardar el resultado.", p.symbol))) return;
    setDetailId(null);
    await portfolioAction({ type: "deletePosition", id: p.id }).catch(report);
  }

  const canDelete = nameDialog?.mode === "renamePortfolio" || (nameDialog?.mode === "renameProfile" && data.profiles.length > 1);
  const time = new Date(data.pricesAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });

  return (
    <Page
      title={tx("Finanzas")}
      sub={tx("Precios de las {0}", time)}
      wide
      actions={
        <>
          <ProfileSwitcher
            profiles={data.profiles}
            current={data.profileId}
            onSwitch={switchProfile}
            onRename={(p) => setNameDialog({ mode: "renameProfile", id: p.id, name: p.name })}
            onNew={() => setNameDialog({ mode: "newProfile" })}
          />
          <Button className="max-md:min-h-11" onClick={() => setAdding(true)}>
            {tx("Nueva posición")}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_22.5rem]">
        <div className="min-w-0 space-y-4">
          <Overview
            title={selected === "all" ? tx("Todos los subportafolios") : pfName(selected)}
            totals={totals}
            closes={events.length}
            onCash={() => setEditingCash(true)}
            onHistory={() => setShowingHistory(true)}
          />

          {data.missingPrices.length > 0 && (
            <div className="rounded-lg border border-down/30 px-3 py-2 text-xs text-down">
              {tx("Sin precio para")} {data.missingPrices.join(", ")}{tx(". Se usa el precio de entrada y no se guarda snapshot.")}
            </div>
          )}

          <Subportfolios
            portfolios={portfolios}
            totals={perPortfolio}
            selected={selected}
            onSelect={setPicked}
            onEdit={(pf) => setNameDialog({ mode: "renamePortfolio", id: pf.id, name: pf.name })}
            onNew={() => setNameDialog({ mode: "newPortfolio" })}
          />

          <div className="pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11">
            <PnlChart snapshots={snapshots} />
          </div>

          <Positions
            tab={tab}
            onTab={setTab}
            open={open}
            events={events}
            showPortfolio={selected === "all"}
            pfName={pfName}
            onSelect={(p) => setDetailId(p.id)}
            onClose={setClosing}
            onIncrease={setIncreasing}
            onDelete={deletePosition}
            onDeleteEvent={(id) => {
              if (confirm(tx("¿Eliminar este registro de PnL?"))) portfolioAction({ type: "deleteEvent", id }).catch(report);
            }}
            onAdd={() => setAdding(true)}
          />
        </div>

        <aside aria-label="News" className="hidden xl:block">
          <div className="sticky top-0 h-[calc(100dvh-6.5rem)] overflow-y-auto border-l border-line">
            <NewsPanel state={news} onOpenAll={() => go("/news")} />
          </div>
        </aside>
      </div>

      {detail && (
        <AssetDrawer
          position={detail}
          portfolioName={pfName(detail.portfolio_id)}
          news={(news.news?.items ?? []).filter((n) => n.symbols.includes(detail.symbol))}
          onRead={news.markRead}
          onDismiss={closeDetail}
          onIncrease={() => {
            setDetailId(null);
            setIncreasing(detail);
          }}
          onClose={() => {
            setDetailId(null);
            setClosing(detail);
          }}
          onDelete={() => deletePosition(detail)}
        />
      )}

      <AddPositionModal
        open={adding}
        onClose={() => setAdding(false)}
        portfolios={portfolios}
        defaultPortfolioId={selected === "all" ? null : selected}
        onSubmit={async (p: NewPosition) => {
          await portfolioAction({ type: "addPosition", ...p });
        }}
      />
      <IncreasePositionModal
        position={increasing}
        onClose={() => setIncreasing(null)}
        onSubmit={async (v) => {
          await portfolioAction({ type: "increasePosition", ...v });
        }}
      />
      <ClosePositionModal
        position={closing}
        onClose={() => setClosing(null)}
        onSubmit={async (v) => {
          await portfolioAction({ type: "closePosition", ...v });
          setTab("realized");
        }}
      />
      {showingHistory && (
        <NetWorthHistory profileId={data.profileId} portfolioId={selected === "all" ? "" : selected} onClose={() => setShowingHistory(false)} />
      )}
      {editingCash && (
        <CashModal
          portfolios={portfolios.filter((pf) => inScope(pf.id))}
          onClose={() => setEditingCash(false)}
          onSubmit={async (actions) => {
            for (const a of actions) await action(a);
            await loadPortfolio();
          }}
        />
      )}
      <NameModal dialog={nameDialog} onClose={() => setNameDialog(null)} onSubmit={submitName} onDelete={canDelete ? deleteNamed : undefined} />
    </Page>
  );
}
