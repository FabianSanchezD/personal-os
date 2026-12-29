import { useState } from "react";
import type { Portfolio, Profile } from "@/lib/types";
import { CheckIcon, ChevronIcon, EditIcon, PlusIcon } from "../icons";
import { fmtSigned, fmtUsd, Modal, tone } from "../ui";
import { tx } from "@/lib/i18n";

const edit = "flex size-11 shrink-0 items-center justify-center rounded-lg text-faint hover:bg-hover hover:text-fg";

export function ProfileSwitcher({
  profiles,
  current,
  onSwitch,
  onRename,
  onNew,
}: {
  profiles: Profile[];
  current: string;
  onSwitch: (id: string) => void;
  onRename: (p: Profile) => void;
  onNew: () => void;
}) {
  const [open, setOpen] = useState(false);
  const name = profiles.find((p) => p.id === current)?.name ?? tx("Perfil");
  const pick = (then: () => void) => () => {
    setOpen(false);
    then();
  };
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label={tx("Perfil {0}, cambiar", name)}
        className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs text-muted hover:border-line-strong hover:text-fg max-md:min-h-11"
      >
        <span className="max-w-40 truncate">{name}</span>
        <ChevronIcon size={14} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={tx("Perfiles")}>
        <ul className="divide-y divide-line">
          {profiles.map((p) => (
            <li key={p.id} className="flex items-center gap-1">
              <button
                onClick={pick(() => onSwitch(p.id))}
                aria-current={p.id === current || undefined}
                className={`flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-2 text-left text-sm hover:bg-hover ${p.id === current ? "text-fg" : "text-muted"}`}
              >
                <span className="truncate">{p.name}</span>
                {p.id === current && <CheckIcon size={16} />}
              </button>
              <button onClick={pick(() => onRename(p))} aria-label={tx("Editar el perfil {0}", p.name)} title={tx("Editar")} className={edit}>
                <EditIcon size={16} />
              </button>
            </li>
          ))}
        </ul>
        <button onClick={pick(onNew)} className="mt-2 flex min-h-11 items-center gap-2 px-2 text-sm text-muted hover:text-fg">
          <PlusIcon size={16} />
          {tx("Nuevo perfil")}
        </button>
      </Modal>
    </>
  );
}

export function Subportfolios({
  portfolios,
  totals,
  selected,
  onSelect,
  onEdit,
  onNew,
}: {
  portfolios: Portfolio[];
  totals: Map<string, { value: number; pnl: number }>;
  selected: string;
  onSelect: (id: string) => void;
  onEdit: (p: Portfolio) => void;
  onNew: () => void;
}) {
  const all = [...totals.values()].reduce((s, v) => ({ value: s.value + v.value, pnl: s.pnl + v.pnl }), { value: 0, pnl: 0 });
  const row = (id: string, name: string, s: { value: number; pnl: number }, pf?: Portfolio) => (
    <li key={id} className={`flex items-center border-b border-line ${selected === id ? "bg-active" : ""}`}>
      <button
        onClick={() => onSelect(id)}
        aria-pressed={selected === id}
        className="flex min-h-13 min-w-0 flex-1 items-center justify-between gap-3 px-3 py-2 text-left hover:bg-hover"
      >
        <span className={`truncate text-sm ${selected === id ? "font-medium text-fg" : "text-muted"}`}>{name}</span>
        <span className="num shrink-0 text-right">
          <span className="block text-sm">{fmtUsd(s.value)}</span>
          <span className={`block text-[11px] ${tone(s.pnl)}`}>{fmtSigned(s.pnl)}</span>
        </span>
      </button>
      {pf ? (
        <button onClick={() => onEdit(pf)} aria-label={tx("Editar {0}", name)} title={tx("Renombrar o eliminar")} className={edit}>
          <EditIcon size={16} />
        </button>
      ) : (
        <span className="w-11 shrink-0" />
      )}
    </li>
  );
  return (
    <section aria-label={tx("Subportafolios")}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">{tx("Subportafolios")}</h2>
        <button onClick={onNew} className="flex min-h-11 items-center gap-1.5 text-xs text-muted hover:text-fg md:min-h-8">
          <PlusIcon size={14} />
          {tx("Nuevo")}
        </button>
      </div>
      <ul className="grid border-t border-line sm:grid-cols-2 sm:gap-x-4">
        {row("all", tx("Todos"), all)}
        {portfolios.map((pf) => row(pf.id, pf.name, totals.get(pf.id)!, pf))}
      </ul>
    </section>
  );
}
