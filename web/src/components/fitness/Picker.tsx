import { useMemo, useRef, useState } from "react";
import { CheckIcon, ChevronIcon, PlusIcon, SearchIcon } from "@/components/icons";
import { Button, Field, Modal, Segmented, inputCls } from "@/components/ui";
import { MUSCLES, plain, searchExercises, useExercises } from "@/lib/exercises";
import { tr, tx } from "@/lib/i18n";
import type { Exercise, Muscle } from "@/lib/os";
import { create, useItems } from "@/lib/store";

/** 44 px tall on the phone. */
export const big = "max-md:h-11 max-md:px-4 max-md:text-sm";
export const iconBtn = "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg disabled:opacity-30 md:h-8 md:w-8";
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const TYPES: { value: Exercise["type"]; label: string }[] = [
  { value: "weight", label: tx("Peso") },
  { value: "body", label: "Reps" },
  { value: "time", label: tx("Tiempo") },
];

export function KindFields({ muscle, type, onChange }: { muscle: Muscle; type: Exercise["type"]; onChange: (d: { muscle?: Muscle; type?: Exercise["type"] }) => void }) {
  return (
    <div className="grid grid-cols-[2fr_3fr] gap-2">
      <select aria-label={tx("Músculo")} className={`${inputCls} max-md:h-11`} value={muscle} onChange={(e) => onChange({ muscle: e.target.value as Muscle })}>
        {MUSCLES.map((m) => (
          <option key={m} value={m}>
            {capital(tr(m))}
          </option>
        ))}
      </select>
      <Segmented value={type} options={TYPES} onChange={(t) => onChange({ type: t })} />
    </div>
  );
}

/** Searchable list of exercises. `multi` lets him mark several before adding them. */
export function Picker({ title, multi, onPick, onClose }: { title: string; multi?: boolean; onPick: (ids: string[]) => void; onClose: () => void }) {
  const { list } = useExercises();
  const workouts = useItems("workout");
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [creating, setCreating] = useState<{ name: string; muscle: Muscle; type: Exercise["type"] } | null>(null);

  // The ones he does most come first.
  const byUse = useMemo(() => {
    const uses = new Map<string, number>();
    for (const w of workouts) for (const e of w.exercises) uses.set(e.ex, (uses.get(e.ex) ?? 0) + 1);
    return [...list].sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
  }, [list, workouts]);
  const shown = searchExercises(q, muscle ? byUse.filter((e) => e.muscle === muscle) : byUse);
  const name = q.trim();
  const exists = list.some((e) => plain(e.name) === plain(name));

  const choose = (id: string) => {
    if (!multi) return onPick([id]);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  if (creating) {
    return (
      <Modal open onClose={onClose} title={tx("Nuevo ejercicio")}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!creating.name.trim()) return;
            const id = create("exercise", { ...creating, name: creating.name.trim() });
            setCreating(null);
            setQ("");
            choose(id);
          }}
        >
          <Field label={tx("Nombre")}>
            <input className={`${inputCls} max-md:h-11`} value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} />
          </Field>
          <KindFields muscle={creating.muscle} type={creating.type} onChange={(d) => setCreating({ ...creating, ...d })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className={big} onClick={() => setCreating(null)}>
              {tx("Volver")}
            </Button>
            <Button className={big}>{tx("Crear ejercicio")}</Button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title={title}>
      <div className="sticky -top-5 z-10 -mx-5 border-b border-line bg-surface px-5 pt-1 pb-3">
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint">
            <SearchIcon size={16} />
          </span>
          <input
            type="search"
            aria-label={tx("Buscar ejercicio")}
            placeholder={tx("Buscar ejercicio")}
            autoComplete="off"
            className={`${inputCls} h-11 pl-9 md:h-9`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="-mx-5 mt-2 flex gap-1 overflow-x-auto px-5 [scrollbar-width:none]">
          {[null, ...MUSCLES].map((m) => (
            <button
              key={m ?? "todos"}
              aria-pressed={m === muscle}
              onClick={() => setMuscle(m)}
              className={`h-11 shrink-0 rounded-lg px-3 text-xs md:h-8 ${m === muscle ? "bg-active text-fg" : "text-muted hover:text-fg"}`}
            >
              {m ? capital(tr(m)) : tx("Todos")}
            </button>
          ))}
        </div>
      </div>
      <ul className="-mx-2">
        {shown.map((e) => {
          const on = picked.includes(e.id);
          return (
            <li key={e.id} className="border-b border-line last:border-0">
              <button
                onClick={() => choose(e.id)}
                aria-pressed={multi ? on : undefined}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-hover md:min-h-10"
              >
                <span className="min-w-0 flex-1">
                  {e.name}
                  <span className="ml-2 text-xs text-faint">{capital(tr(e.muscle))}</span>
                </span>
                {on && <CheckIcon />}
              </button>
            </li>
          );
        })}
      </ul>
      {!exists && (
        <button
          onClick={() => setCreating({ name: capital(name), muscle: muscle ?? "otro", type: "weight" })}
          className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 text-left text-sm text-muted hover:bg-hover hover:text-fg"
        >
          <PlusIcon />
          {name ? tx("Crear \"{0}\"", capital(name)) : tx("Crear un ejercicio")}
        </button>
      )}
      {picked.length > 0 && (
        <div className="sticky -bottom-5 -mx-5 border-t border-line bg-surface px-5 py-3">
          <Button className="h-11 w-full text-sm" onClick={() => onPick(picked)}>
            {picked.length === 1 ? tx("Agregar 1 ejercicio") : tx("Agregar {0} ejercicios", picked.length)}
          </Button>
        </div>
      )}
    </Modal>
  );
}

/** Moves the item with `key` to position `to`. */
export function moveTo<T extends { key: string }>(list: T[], key: string, to: number) {
  const from = list.findIndex((x) => x.key === key);
  if (from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Compact list to change the order: drag the handle or use the arrows. */
export function Reorder({ items, onMove, onClose }: { items: { key: string; label: string }[]; onMove: (key: string, to: number) => void; onClose: () => void }) {
  const box = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<string | null>(null);

  const drag = (key: string) => {
    setHeld(key);
    const move = (e: PointerEvent) => {
      const rows = [...box.current!.children];
      const i = rows.findIndex((r) => e.clientY < r.getBoundingClientRect().bottom);
      onMove(key, i < 0 ? rows.length - 1 : i);
    };
    const stop = () => {
      setHeld(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  return (
    <Modal open onClose={onClose} title={tx("Ordenar ejercicios")}>
      <ul ref={box} className="-mx-2">
        {items.map((x, i) => (
          <li key={x.key} className={`flex items-center border-b border-line text-sm last:border-0 ${held === x.key ? "bg-active" : ""}`}>
            <span
              onPointerDown={(e) => {
                e.preventDefault();
                drag(x.key);
              }}
              className="flex h-12 w-11 shrink-0 cursor-grab touch-none items-center justify-center text-faint"
              aria-hidden
            >
              <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                <path d="M3 5.5h10M3 10.5h10" />
              </svg>
            </span>
            <span className="min-w-0 flex-1 truncate">{x.label}</span>
            <button className={iconBtn} disabled={i === 0} aria-label={tx("Subir {0}", x.label)} onClick={() => onMove(x.key, i - 1)}>
              <span className="rotate-180">
                <ChevronIcon />
              </span>
            </button>
            <button className={iconBtn} disabled={i === items.length - 1} aria-label={tx("Bajar {0}", x.label)} onClick={() => onMove(x.key, i + 1)}>
              <ChevronIcon />
            </button>
          </li>
        ))}
      </ul>
      <Button className="mt-4 h-11 w-full text-sm" onClick={onClose}>
        {tx("Listo")}
      </Button>
    </Modal>
  );
}
