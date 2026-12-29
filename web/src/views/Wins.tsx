import { useMemo, useState, type FormEvent } from "react";
import { Badge, type BadgeType } from "@/components/habits/Badge";
import { PlusIcon } from "@/components/icons";
import { ColorPicker, Empty, Page } from "@/components/kit";
import { toast } from "@/components/Toast";
import { Button, Field, inputCls, Modal } from "@/components/ui";
import { day, MONTHS, shortDate } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import { colorVar, habitColor, type Color, type Item } from "@/lib/os";
import { create, patch, remove, useItems } from "@/lib/store";
import { MILESTONES, streakOf } from "@/lib/streak";

const WORKOUTS = [10, 25, 50, 100, 200, 300, 400, 500, 750, 1000];
const FIRST_BADGES = 12;

interface Earned {
  key: string;
  type: BadgeType;
  title: string;
  date: string;
  color: string;
}
interface Ahead {
  key: string;
  type: BadgeType;
  left: number;
  text: string;
}

export function Wins() {
  const wins = useItems("win");
  const [editing, setEditing] = useState<Item<"win"> | "new" | null>(null);
  const [all, setAll] = useState(false);
  const { earned, ahead } = useBadges();

  const sorted = [...wins].sort((a, b) => b.date.localeCompare(a.date));
  const years = [...new Set(sorted.map((w) => w.date.slice(0, 4)))];

  return (
    <Page
      title={tx("Logros")}
      actions={
        <Button className="flex items-center gap-1.5 pointer-coarse:h-11" onClick={() => setEditing("new")}>
          <PlusIcon size={14} />
          {tx("Agregar logro")}
        </Button>
      }
    >
      {!wins.length && (
        <Empty action={<Button onClick={() => setEditing("new")}>{tx("Anotar el primero")}</Button>}>{tx("Anota lo que ya lograste para poder volver a verlo.")}</Empty>
      )}
      {years.map((year) => (
        <section key={year}>
          <h2 className="num mb-1 text-sm text-muted">{year}</h2>
          <ol className="divide-y divide-line border-y border-line">
            {sorted
              .filter((w) => w.date.startsWith(year))
              .map((w) => (
                <li key={w.id}>
                  <button type="button" onClick={() => setEditing(w)} className="flex w-full items-start gap-3 py-3 text-left hover:bg-hover">
                    <span className="num w-12 shrink-0 pt-0.5 text-xs text-muted">
                      {day(w.date).getDate()} {MONTHS[day(w.date).getMonth()]}
                    </span>
                    <span className="mt-1.5 h-2 w-2 shrink-0" style={{ background: colorVar(w.color) }} />
                    <span className="min-w-0">
                      <span className="block text-sm break-words">{w.title}</span>
                      {w.note && <span className="mt-0.5 block text-xs break-words whitespace-pre-line text-muted">{w.note}</span>}
                    </span>
                  </button>
                </li>
              ))}
          </ol>
        </section>
      ))}

      <section className="pt-3">
        <h2 className="text-sm font-medium">{tx("Marcas")}</h2>
        <p className="mt-1 text-xs text-muted">{tx("Se ganan solas con tus rachas, metas, aprendizajes y entrenos.")}</p>
        {ahead.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {ahead.map((a) => (
              <li key={a.key} className="flex items-center gap-2.5 text-xs text-muted">
                <Badge type={a.type} color="var(--faint)" size={18} />
                {a.text}
              </li>
            ))}
          </ul>
        )}
        {earned.length > 0 && (
          <ul className="mt-4 grid gap-x-8 border-t border-line sm:grid-cols-2 lg:grid-cols-3">
            {(all ? earned : earned.slice(0, FIRST_BADGES)).map((b) => (
              <li key={b.key} className="flex items-center gap-3 border-b border-line py-3">
                <Badge type={b.type} color={b.color} />
                <span className="min-w-0">
                  <span className="block truncate text-sm">{b.title}</span>
                  <span className="num block text-xs text-faint">{shortDate(b.date)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {earned.length > FIRST_BADGES && (
          <Button variant="ghost" className="mt-3 pointer-coarse:h-11" onClick={() => setAll(!all)}>
            {all ? tx("Ver menos") : tx("Ver las {0}", earned.length)}
          </Button>
        )}
      </section>

      {editing && <WinForm win={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function useBadges() {
  const today = useToday();
  const habits = useItems("habit");
  const logs = useItems("hlog");
  const savers = useItems("saver");
  const goals = useItems("goal");
  const learning = useItems("learn");
  const workouts = useItems("workout");

  return useMemo(() => {
    const earned: Earned[] = [];
    const ahead: Ahead[] = [];
    const left = (n: number, one: string, many: string) => (n === 1 ? tx("Te falta 1 {0}", one) : tx("Te faltan {0} {1}", n, many));

    for (const h of habits) {
      const s = streakOf(h, logs, savers, today);
      for (const r of s.reached) earned.push({ key: `s${h.id}${r.days}`, type: "streak", title: tx("{0}: {1} días", h.name, r.days), date: r.date, color: colorVar(habitColor(h.color)) });
      // Marks are earned once, so aim at the first one the best streak never got to.
      const next = MILESTONES.find((m) => m > s.best);
      if (next && s.count && !h.archived)
        ahead.push({ key: `s${h.id}`, type: "streak", left: next - s.count, text: tx("{0} para {1} en {2}", left(next - s.count, tx("día"), tx("días")), next, h.name) });
    }
    for (const g of goals) if (g.done) earned.push({ key: `g${g.id}`, type: "goal", title: g.name, date: g.done, color: colorVar(g.color) });
    for (const l of learning) if (l.done) earned.push({ key: `l${l.id}`, type: "learn", title: l.title, date: l.done, color: colorVar(l.color) });

    const days = workouts.map((w) => w.day).sort();
    for (const n of WORKOUTS) if (days.length >= n) earned.push({ key: `w${n}`, type: "workout", title: tx("{0} entrenos", n), date: days[n - 1], color: "var(--c-orange)" });
    const next = WORKOUTS.find((n) => n > days.length);
    if (next && days.length) ahead.push({ key: "w", type: "workout", left: next - days.length, text: tx("{0} para {1}", left(next - days.length, tx("entreno"), tx("entrenos")), next) });

    return {
      earned: earned.sort((a, b) => b.date.localeCompare(a.date)),
      ahead: ahead.sort((a, b) => a.left - b.left).slice(0, 3),
    };
  }, [habits, logs, savers, goals, learning, workouts, today]);
}

function WinForm({ win, onClose }: { win: Item<"win"> | null; onClose: () => void }) {
  const today = useToday();
  const [title, setTitle] = useState(win?.title ?? "");
  const [date, setDate] = useState(win?.date ?? today);
  const [color, setColor] = useState<Color>(win?.color ?? "amber");
  const [note, setNote] = useState(win?.note ?? "");
  const valid = title.trim() && date;

  function save(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const data = { title: title.trim(), date, color, note: note.trim() || undefined };
    if (win) patch("win", win.id, data);
    else create("win", data);
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={win ? tx("Editar logro") : tx("Nuevo logro")}>
      <form onSubmit={save} className="space-y-4">
        <Field label={tx("Qué lograste")}>
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tx("Primera media maratón")} autoFocus={!win} />
        </Field>
        <Field label={tx("Fecha")}>
          <input className={`${inputCls} num`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <ColorPicker value={color} onChange={setColor} />
        <Field label={tx("Nota")} hint={tx("Opcional")}>
          <textarea className={inputCls} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          {win && (
            <Button
              type="button"
              variant="danger"
              className="pointer-coarse:h-11"
              onClick={() => {
                toast(tx("Logro borrado"), remove("win", win.id));
                onClose();
              }}
            >
              {tx("Borrar")}
            </Button>
          )}
          <Button type="submit" className="ml-auto pointer-coarse:h-11" disabled={!valid}>
            {tx("Guardar")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
