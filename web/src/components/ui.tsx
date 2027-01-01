import { tr, tx } from "@/lib/i18n";
import { useEffect, type ReactNode } from "react";
import { moneyHidden, subsHidden } from "@/lib/privacy";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

// The plain* versions ignore the privacy mode: forms need the real numbers to be usable.
export const plainUsd = (n: number) => usd.format(n);
export const plainSigned = (n: number) => (n > 0 ? "+" : n < 0 ? "-" : "") + usd.format(Math.abs(n));
export const plainQty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 8 });

const masked =
  <A extends unknown[]>(format: (...args: A) => string, hidden = moneyHidden) =>
  (...args: A) =>
    hidden() ? "•••••" : format(...args);

export const fmtUsd = masked(plainUsd);
export const fmtSubUsd = masked(plainUsd, subsHidden);
export const fmtUsdCompact = masked((n: number) => usdCompact.format(n));
export const fmtSigned = masked(plainSigned);
export const fmtQty = masked(plainQty);
export const fmtPct = (n: number) =>
  (n > 0 ? "+" : n < 0 ? "-" : "") + Math.abs(n * 100).toFixed(2) + "%";

export function fmtPrice(n: number | null | undefined) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "--";
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 6 : 8;
  return n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: abs >= 1000 ? 2 : 0 });
}

export function plainNative(n: number, cur: string) {
  if (cur === "USD" || cur === "USDT" || cur === "USDC") return plainSigned(n) + (cur === "USD" ? "" : ` ${cur}`);
  return (n > 0 ? "+" : n < 0 ? "-" : "") + Math.abs(n).toFixed(8).replace(/0+$/, "").replace(/\.$/, "") + ` ${cur}`;
}

export const fmtNative = masked(plainNative);

export const tone = (n: number) => (n > 0 ? "text-up" : n < 0 ? "text-down" : "text-muted");

export function Modal({
  open,
  onClose,
  title,
  wide,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** For long texts. */
  wide?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal
        aria-label={title}
        className={`max-h-[88dvh] w-full ${wide ? "max-w-2xl" : "max-w-md"} overflow-y-auto overscroll-contain rounded-t-2xl border border-line-strong bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-medium">{title}</h2>
          <button onClick={onClose} className="-m-2 p-2 text-muted hover:text-fg" aria-label={tx("Cerrar")}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between text-xs text-muted">
        <span>{label}</span>
        {hint && <span className="text-faint">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export const inputCls =
  "w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-line-strong";

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-lg border border-line bg-surface-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md px-3 py-1.5 text-xs transition-colors ${
            value === o.value ? "bg-active text-fg" : "text-muted hover:text-fg"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-fg text-bg hover:opacity-85 disabled:opacity-40",
    ghost: "border border-line text-muted hover:border-line-strong hover:text-fg",
    danger: "border border-down/30 text-down hover:bg-down/10",
  }[variant];
  return (
    <button
      {...props}
      className={`rounded-lg px-3 py-2 text-xs font-medium transition ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function RangeTabs<T extends string>({ value, options, onChange }: { value: T; options: T[]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-0.5">
      {options.map((r) => (
        <button
          key={r}
          onClick={() => onChange(r)}
          aria-pressed={r === value}
          className={`num rounded-md px-2 py-1 text-[11px] ${r === value ? "bg-active text-fg" : "text-faint hover:text-fg"}`}
        >
          {tr(r)}
        </button>
      ))}
    </div>
  );
}

export function timeAgo(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (m < 1) return "ahora";
  if (m < 60) return tx("hace {0} min", m);
  if (m < 1440) return tx("hace {0} h", Math.round(m / 60));
  return tx("hace {0} d", Math.round(m / 1440));
}
