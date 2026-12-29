import { tx } from "@/lib/i18n";
import type { ReactNode } from "react";

/** Settings group: what it is on the left, its controls on the right (stacked on the phone). */
export function Group({ title, about, children }: { title: string; about?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-x-10 gap-y-3 border-t border-line py-6 md:grid-cols-[15rem_minmax(0,1fr)]">
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        {about && <p className="mt-1 text-xs leading-relaxed text-muted">{about}</p>}
      </div>
      <div className="min-w-0 max-w-xl">{children}</div>
    </section>
  );
}

export function Row({ label, about, children }: { label: string; about?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <div className="text-sm">{label}</div>
        {about && <div className="text-xs text-muted">{about}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-3">{children}</div>
    </div>
  );
}

export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="-my-2 flex h-11 items-center">
      <span className={`flex h-5 w-9 items-center rounded-full border px-0.5 ${on ? "border-accent bg-accent" : "border-line-strong bg-surface-2"}`}>
        <span className={`h-3.5 w-3.5 rounded-full transition-transform duration-150 motion-reduce:transition-none ${on ? "translate-x-4 bg-on-accent" : "bg-muted"}`} />
      </span>
    </button>
  );
}

export const message = (e: unknown) => (e instanceof Error ? e.message : tx("No se pudo completar"));
