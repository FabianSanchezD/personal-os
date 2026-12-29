import type { AnchorHTMLAttributes, ReactNode } from "react";
import { COLORS, colorVar, type Color } from "@/lib/os";
import { go } from "@/lib/route";
import { CheckIcon } from "./icons";

/** Building blocks shared by every view. Forms, buttons and modals are in ui.tsx. */

export function Link({ to, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  return (
    <a
      href={to}
      {...props}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        go(to);
      }}
    />
  );
}

/** Page frame: title on the left, actions on the right. `wide` for boards and tables. */
export function Page({ title, sub, actions, wide, children }: { title: string; sub?: ReactNode; actions?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`mx-auto w-full space-y-5 ${wide ? "max-w-[1600px]" : "max-w-[1168px]"}`}>
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
          {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({ title, action, className = "", children }: { title?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`rounded-2xl border border-line bg-surface p-4 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium">{title}</h2>
          {action && <div className="text-xs text-muted">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-muted">
      <p className="max-w-sm">{children}</p>
      {action}
    </div>
  );
}

export function Progress({ value, color, className = "" }: { value: number; color?: string; className?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className={`h-1.5 overflow-hidden rounded-full bg-active ${className}`}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color ?? "var(--accent)" }} />
    </div>
  );
}

/** Round checkbox. The hit area is 36 px even when the circle is smaller. */
export function Check({ on, color, label, size = 20, onClick }: { on: boolean; color?: string; label: string; size?: number; onClick: () => void }) {
  const c = color ?? "var(--accent)";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="group/check -m-2 flex shrink-0 items-center justify-center p-2"
    >
      <span
        className={`flex items-center justify-center rounded-full border-[1.5px] ${on ? "text-bg" : "text-transparent group-hover/check:text-muted"}`}
        style={{ width: size, height: size, borderColor: c, background: on ? c : undefined }}
      >
        <CheckIcon size={size * 0.7} />
      </span>
    </button>
  );
}

export function ColorPicker({ value, onChange, colors = COLORS }: { value: Color; onChange: (c: Color) => void; colors?: readonly Color[] }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Color">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={c === value}
          aria-label={c}
          onClick={() => onChange(c)}
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${c === value ? "bg-active" : "hover:bg-hover"}`}
        >
          <span className="h-4 w-4 rounded-full" style={{ background: colorVar(c) }} />
        </button>
      ))}
    </div>
  );
}

/** Six small bars, the current period in color. For the summary cards. */
export function Bars({ values, color, label }: { values: number[]; color?: string; label: string }) {
  const max = Math.max(...values, 1e-9);
  return (
    <div className="flex h-10 items-end gap-1" role="img" aria-label={label}>
      {values.map((v, i) => (
        <div
          key={i}
          className="flex-1 rounded-sm"
          style={{
            height: `${Math.max(4, (v / max) * 100)}%`,
            background: i === values.length - 1 ? (color ?? "var(--accent)") : "var(--line-strong)",
          }}
        />
      ))}
    </div>
  );
}

/** Fill for a pixel of the year grids: 0 = empty, 1 = full color. */
export const pixel = (color: string, level: number) =>
  level <= 0 ? "var(--active)" : `color-mix(in oklab, ${color} ${Math.round(25 + 75 * Math.min(1, level))}%, var(--surface))`;
