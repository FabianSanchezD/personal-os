import type { ReactNode } from "react";
import { Link } from "@/components/kit";
import { tx } from "@/lib/i18n";

/** Section without a box: a title, an optional link to its full view and the content. */
export function Block({ title, to, link, aside, className = "", children }: { title: string; to?: string; link?: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={className}>
      <div className="mb-1 flex min-h-8 items-center gap-3">
        <h2 className="text-sm font-medium">{title}</h2>
        {aside && <span className="text-xs text-muted tabular-nums">{aside}</span>}
        {to && (
          <Link to={to} className="-mr-2 ml-auto rounded-md px-2 py-1.5 text-xs text-muted hover:text-fg pointer-coarse:py-3.5">
            {link ?? tx("Ver todo")}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * 100).toFixed(2)},${(30 - ((v - min) / span) * 28).toFixed(2)}`).join("");
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-10 w-full" role="img" aria-label={label}>
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
