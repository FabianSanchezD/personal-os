import { useState } from "react";
import { NumberModal } from "@/components/goals/NumberModal";
import { EditIcon, LinkIcon } from "@/components/icons";
import { Bars, Empty, Page, Progress } from "@/components/kit";
import { LearnForm, TYPES } from "@/components/learning/LearnForm";
import { duration, minutesOn, monthlyMinutes, weekMinutes, type StudyLogs } from "@/components/learning/study";
import { toast } from "@/components/Toast";
import { Button } from "@/components/ui";
import { shortDate } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import { colorVar, type Item, type Learning as LearningItem } from "@/lib/os";
import { patch, upsert, useItems } from "@/lib/store";

const SECTIONS: { status: LearningItem["status"]; title: string }[] = [
  { status: "active", title: tx("En curso") },
  { status: "next", title: tx("Siguiente") },
  { status: "done", title: tx("Terminado") },
];

export function Learning() {
  const items = useItems("learn");
  const logs = useItems("slog");
  const today = useToday();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const ids = new Set(items.map((i) => i.id));
  const months = monthlyMinutes(logs, ids, today);
  const edited = items.find((i) => i.id === editing);
  const add = (
    <Button className="max-md:min-h-11" onClick={() => setEditing("new")}>
      {tx("Agregar")}
    </Button>
  );

  return (
    <Page title={tx("Aprendizaje")} actions={items.length ? add : undefined}>
      {!items.length && <Empty action={add}>{tx("Los cursos, libros y temas que estás aprendiendo, y el tiempo que les das.")}</Empty>}
      {items.length > 0 && (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <section aria-label={tx("Tiempo de estudio")} className="space-y-4 lg:order-last">
            <div>
              <div className="text-xs text-muted">{tx("Esta semana")}</div>
              <div className="num mt-1 text-2xl tracking-tight">{duration(weekMinutes(logs, ids, today))}</div>
            </div>
            <div className="max-w-xs">
              <div className="mb-2 text-xs text-muted">{tx("Horas por mes")}</div>
              <Bars values={months.map((m) => m.minutes)} label={months.map((m) => `${m.label} ${duration(m.minutes)}`).join(", ")} />
              <div className="mt-1.5 flex gap-1 text-center text-[11px] text-faint" aria-hidden>
                {months.map((m) => (
                  <div key={m.label} className="flex-1">
                    <div className="num text-muted">{Math.round(m.minutes / 6) / 10}</div>
                    {m.label}
                  </div>
                ))}
              </div>
            </div>
          </section>

          <div className="min-w-0 space-y-8">
            {SECTIONS.map(({ status, title }) => {
              const list = items.filter((i) => i.status === status);
              if (status === "done") list.sort((a, b) => (b.done ?? "").localeCompare(a.done ?? ""));
              if (!list.length) return null;
              return (
                <section key={status}>
                  <h2 className="mb-1 text-sm font-medium">{title}</h2>
                  <ul className="divide-y divide-line border-t border-line">
                    {list.map((item) => (
                      <Row key={item.id} item={item} logs={logs} today={today} onEdit={() => setEditing(item.id)} />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
      {(editing === "new" || edited) && <LearnForm key={editing} item={edited} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function Row({ item, logs, today, onEdit }: { item: Item<"learn">; logs: StudyLogs; today: string; onEdit: () => void }) {
  const [asking, setAsking] = useState(false);
  const current = item.current ?? 0;
  const active = item.status === "active";
  const week = active ? weekMinutes(logs, new Set([item.id]), today) : 0;
  const amount = item.total ? tx("{0} de {1} {2}", current, item.total, item.unit ?? "") : item.current ? `${current} ${item.unit ?? ""}` : "";

  const change = (d: Partial<LearningItem>, message: string) => {
    const before = { status: item.status, current: item.current ?? null, done: item.done ?? null };
    patch("learn", item.id, d);
    toast(message, () => patch("learn", item.id, before));
  };
  const advance = (n: number) => {
    const finished = !!item.total && n >= item.total;
    change({ current: n, ...(finished ? { status: "done", done: today } : {}) }, finished ? tx("Terminado") : tx("Avance guardado"));
  };
  const study = (minutes: number) => {
    const before = minutesOn(logs, item.id, today);
    const key = `${item.id}:${today.slice(0, 4)}`;
    const set = (m: number) => upsert("slog", key, { [today.slice(5)]: m || null });
    set(before + minutes);
    toast(tx("{0} min anotados", minutes), () => set(before));
  };

  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: colorVar(item.color) }} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium break-words">{item.title}</div>
          <div className="text-xs text-muted">
            {TYPES.find((t) => t.value === item.type)?.label}
            {item.status === "done" && item.done ? tx(", terminado el {0}", shortDate(item.done)) : week ? tx(", {0} esta semana", duration(week)) : ""}
          </div>
          {item.notes && <p className="mt-1 line-clamp-2 text-xs whitespace-pre-wrap text-faint">{item.notes}</p>}
        </div>
        <div className="-my-1.5 flex shrink-0">
          {item.url && (
            <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={tx("Abrir enlace de {0}", item.title)} title={tx("Abrir enlace")} className={icon}>
              <LinkIcon size={16} />
            </a>
          )}
          <button onClick={onEdit} aria-label={tx("Editar {0}", item.title)} title={tx("Editar")} className={icon}>
            <EditIcon size={16} />
          </button>
        </div>
      </div>

      <div className="pl-5">
        {item.status !== "done" && !!item.total && <Progress value={current / item.total} color={colorVar(item.color)} className="mt-2" />}
        {item.status === "next" && (
          <Button variant="ghost" className="mt-2 max-md:min-h-11" onClick={() => change({ status: "active" }, tx("Pasó a En curso"))}>
            {tx("Empezar")}
          </Button>
        )}
        {active && (
          <div className="mt-2 space-y-2 max-md:[&_button]:min-h-11 max-md:[&_button]:min-w-11">
            <div className="flex flex-wrap items-center gap-2">
              {amount && <span className="num mr-auto text-xs text-muted max-md:w-full">{amount}</span>}
              {(item.total || item.unit) && (
                <>
                  <Button variant="ghost" className="num" aria-label={tx("Sumar 1 a {0}", item.title)} onClick={() => advance(current + 1)}>
                    +1
                  </Button>
                  <Button variant="ghost" onClick={() => setAsking(true)}>
                    {tx("Nuevo valor")}
                  </Button>
                </>
              )}
              <Button variant="ghost" onClick={() => change({ status: "done", done: today, ...(item.total ? { current: item.total } : {}) }, tx("Terminado"))}>
                {tx("Terminar")}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={tx("Anotar tiempo de hoy en {0}", item.title)}>
              <span className="mr-auto text-xs text-muted">{tx("Hoy")} {duration(minutesOn(logs, item.id, today))}</span>
              {[15, 30, 60].map((m) => (
                <Button key={m} variant="ghost" className="num" onClick={() => study(m)}>
                  +{m} min
                </Button>
              ))}
            </div>
          </div>
        )}
        {item.status !== "active" && amount && <div className="num mt-1.5 text-xs text-faint">{amount}</div>}
      </div>
      {asking && (
        <NumberModal title={item.title} label={tx("Vas en ({0})", item.unit ?? "")} initial={current} onClose={() => setAsking(false)} onSave={advance} />
      )}
    </li>
  );
}

const icon = "flex size-9 items-center justify-center rounded-lg text-faint hover:bg-hover hover:text-fg max-md:size-11";
