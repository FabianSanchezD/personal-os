import { useState, type MouseEvent } from "react";
import { CheckIcon, MoreIcon, PlusIcon } from "@/components/icons";
import { Empty, Link } from "@/components/kit";
import { toast } from "@/components/Toast";
import { Button, Modal, inputCls } from "@/components/ui";
import { useExercises, type Ex } from "@/lib/exercises";
import { clock, setText, type Session } from "@/lib/fitness";
import { ghostsOf, newExercise, newSet, readSet, toText, unitOf, type DraftExercise, type DraftSet, type Ghost } from "./draft";
import { big, iconBtn, moveTo, Picker, Reorder } from "./Picker";
import { tx } from "@/lib/i18n";

const RESTS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];

export function RestSelect({ value, onChange, className = "" }: { value: number; onChange: (secs: number) => void; className?: string }) {
  const options = RESTS.includes(value) ? RESTS : [...RESTS, value].sort((a, b) => a - b);
  return (
    <select aria-label={tx("Descanso")} className={`${inputCls} ${className}`} value={value} onChange={(e) => onChange(+e.target.value)}>
      {options.map((s) => (
        <option key={s} value={s}>
          {s ? clock(s) : tx("Sin")}
        </option>
      ))}
    </select>
  );
}

const cell =
  "num h-11 w-full min-w-0 rounded-lg border border-transparent bg-surface-2 px-1 text-center text-base placeholder:text-faint md:h-9 md:text-sm";
const digits = (s: string) => s.replace(",", ".").replace(/[^\d.]/g, "");

/** The menu and the pickers open over the list; one at a time. */
type Open = { what: "menu" | "replace"; key: string } | { what: "add" | "order" } | null;

/**
 * Exercises with their sets, for the workout in progress and for editing an old one.
 * With `onCheck` each set has a check and shows what he did last time; without it every set counts.
 */
export function SetsEditor({
  exercises,
  onChange,
  last,
  onCheck,
}: {
  exercises: DraftExercise[];
  onChange: (f: (list: DraftExercise[]) => DraftExercise[]) => void;
  last?: (ex: string) => Session | undefined;
  onCheck?: (x: DraftExercise, s: DraftSet, on: boolean) => void;
}) {
  const { find } = useExercises();
  const [open, setOpen] = useState<Open>(null);
  const [noting, setNoting] = useState<string | null>(null);
  const edit = (key: string, d: Partial<DraftExercise>) => onChange((l) => l.map((x) => (x.key === key ? { ...x, ...d } : x)));
  const menu = open?.what === "menu" ? exercises.find((x) => x.key === open.key) : undefined;
  const close = () => setOpen(null);

  const drop = (x: DraftExercise) => {
    const at = exercises.indexOf(x);
    onChange((l) => l.filter((y) => y.key !== x.key));
    toast(tx("Ejercicio quitado"), () => onChange((l) => (l.some((y) => y.key === x.key) ? l : l.toSpliced(at, 0, x))));
    close();
  };

  return (
    <div>
      {exercises.length === 0 && <Empty>{tx("Agrega el primer ejercicio y anota tus series.")}</Empty>}
      {exercises.map((x) => (
        <Block
          key={x.key}
          x={x}
          e={find(x.ex)}
          last={last?.(x.ex)}
          noting={noting === x.key}
          onEdit={(d) => edit(x.key, d)}
          onSet={(id, d) => onChange((l) => l.map((y) => (y.key === x.key ? { ...y, sets: y.sets.map((s) => (s.id === id ? { ...s, ...d } : s)) } : y)))}
          onMenu={() => setOpen({ what: "menu", key: x.key })}
          onCheck={onCheck}
        />
      ))}
      <Button variant="ghost" className="mt-4 flex h-11 w-full items-center justify-center gap-2 text-sm" onClick={() => setOpen({ what: "add" })}>
        <PlusIcon size={16} />
        {tx("Agregar ejercicio")}
      </Button>

      {menu && (
        <Modal open onClose={close} title={find(menu.ex).name}>
          {onCheck && (
            <label className="mb-2 flex items-center justify-between gap-4 text-sm">
              {tx("Descanso entre series")}
              <RestSelect value={menu.rest} onChange={(rest) => edit(menu.key, { rest })} className="h-11 !w-28" />
            </label>
          )}
          <div className="-mx-2 flex flex-col text-sm">
            <MenuItem
              onClick={() => {
                setNoting(menu.key);
                close();
              }}
            >
              {menu.note ? tx("Editar nota") : tx("Agregar nota")}
            </MenuItem>
            <MenuItem onClick={() => setOpen({ what: "replace", key: menu.key })}>{tx("Reemplazar ejercicio")}</MenuItem>
            {exercises.length > 1 && <MenuItem onClick={() => setOpen({ what: "order" })}>{tx("Cambiar el orden")}</MenuItem>}
            <Link to={`/fitness/ejercicio/${menu.ex}`} className="flex min-h-12 items-center rounded-lg px-2 hover:bg-hover">
              {tx("Ver historial y récords")}
            </Link>
            <MenuItem danger onClick={() => drop(menu)}>
              {tx("Quitar ejercicio")}
            </MenuItem>
          </div>
        </Modal>
      )}
      {open?.what === "replace" && (
        <Picker
          title={tx("Reemplazar ejercicio")}
          onClose={close}
          onPick={([ex]) => {
            // Numbers of the old exercise mean nothing for the new one.
            onChange((l) =>
              l.map((x) => (x.key === open.key && x.ex !== ex ? { ...newExercise(ex, 0), key: x.key, rest: x.rest, sets: x.sets.map(newSet) } : x)),
            );
            close();
          }}
        />
      )}
      {open?.what === "add" && (
        <Picker
          title={tx("Agregar ejercicios")}
          multi
          onClose={close}
          onPick={(ids) => {
            onChange((l) => [...l, ...ids.map((ex) => newExercise(ex, last?.(ex)?.sets.filter((s) => !s.warmup).length || 3))]);
            close();
          }}
        />
      )}
      {open?.what === "order" && (
        <Reorder items={exercises.map((x) => ({ key: x.key, label: find(x.ex).name }))} onMove={(key, to) => onChange((l) => moveTo(l, key, to))} onClose={close} />
      )}
    </div>
  );
}

export function MenuItem({ danger, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return <button type="button" {...props} className={`min-h-12 rounded-lg px-2 text-left hover:bg-hover ${danger ? "text-down" : ""}`} />;
}

function Block({
  x,
  e,
  last,
  noting,
  onEdit,
  onSet,
  onMenu,
  onCheck,
}: {
  x: DraftExercise;
  e: Ex;
  last?: Session;
  noting: boolean;
  onEdit: (d: Partial<DraftExercise>) => void;
  onSet: (id: string, d: Partial<DraftSet>) => void;
  onMenu: () => void;
  onCheck?: (x: DraftExercise, s: DraftSet, on: boolean) => void;
}) {
  const live = !!onCheck;
  const weight = e.type === "weight";
  const ghosts: (Ghost | undefined)[] = live ? ghostsOf(x, e, last) : [];
  const cols = { gridTemplateColumns: `2.75rem ${live ? "minmax(0,1fr)" : ""} ${weight ? "clamp(4rem,9vw,5.5rem)" : ""} clamp(4rem,9vw,5.5rem) ${live ? "3rem" : ""}` };
  const numbers = x.sets.map((s, i) => (s.warmup ? "C" : String(x.sets.slice(0, i + 1).filter((y) => !y.warmup).length)));

  const check = (s: DraftSet, ghost: Ghost | undefined, ev: MouseEvent<HTMLElement>) => {
    if (s.done) {
      onSet(s.id, { done: false });
      return onCheck!(x, s, false);
    }
    const r = readSet(s, e, ghost);
    if (typeof r === "string") {
      ev.currentTarget.closest("[data-set]")?.querySelector<HTMLInputElement>(`[name=${r}]`)?.focus();
      return;
    }
    onSet(s.id, { ...toText(r, e), done: true });
    onCheck!(x, s, true);
  };

  const addSet = () => {
    const prev = x.sets.at(-1);
    // Editing has no placeholders, so a new set starts as a copy.
    onEdit({ sets: [...x.sets, live || !prev ? { ...newSet(), done: !live } : { ...prev, id: newSet().id }] });
  };
  const dropSet = () => {
    const at = x.sets.length - 1;
    const old = x.sets[at];
    onEdit({ sets: x.sets.slice(0, -1) });
    if (old.kg || old.amount) toast(tx("Serie quitada"), () => onEdit({ sets: x.sets }));
  };

  return (
    <section id={`x-${x.key}`} className="scroll-mt-20 border-b border-line py-4 first:pt-2">
      <div className="flex items-center gap-1">
        <h2 className="min-w-0 flex-1 text-base font-medium">{e.name}</h2>
        <button className={`${iconBtn} -mr-2`} onClick={onMenu} aria-label={tx("Opciones de {0}", e.name)}>
          <MoreIcon />
        </button>
      </div>
      {live && (x.plan || x.rest > 0) && (
        <p className="text-xs text-muted">
          {[x.plan, x.rest > 0 && tx("descanso {0}", clock(x.rest))].filter(Boolean).join(", ")}
        </p>
      )}
      {x.hint && <p className="mt-1 text-xs text-muted">{x.hint}</p>}
      {(noting || x.note) && (
        <input
          aria-label={tx("Nota de {0}", e.name)}
          placeholder={tx("Nota")}
          autoFocus={noting}
          className={`${inputCls} mt-2 max-md:h-11`}
          value={x.note ?? ""}
          onChange={(ev) => onEdit({ note: ev.target.value })}
        />
      )}

      <div className="mt-3 grid gap-x-2 text-center text-xs text-faint" style={cols} aria-hidden>
        <span>{tx("Serie")}</span>
        {live && <span>{tx("Anterior")}</span>}
        {weight && <span>Kg</span>}
        <span>{unitOf(e)}</span>
      </div>
      {x.sets.map((s, i) => {
        const ghost = ghosts[i];
        const label = tx("serie {0} de {1}", i + 1, e.name);
        return (
          <div key={s.id} data-set className={`-mx-2 mt-1 grid items-center gap-x-2 rounded-xl px-2 py-1 ${live && s.done ? "bg-up/10" : ""}`} style={cols}>
            <button
              onClick={() => onSet(s.id, { warmup: !s.warmup })}
              aria-pressed={!!s.warmup}
              aria-label={tx("Calentamiento, {0}", label)}
              title={tx("Marcar como calentamiento")}
              className={`num flex h-11 items-center justify-center rounded-lg text-sm hover:bg-hover md:h-9 ${s.warmup ? "text-(--c-amber)" : "text-muted"}`}
            >
              {numbers[i]}
            </button>
            {live &&
              (ghost?.prev ? (
                <button
                  onClick={() => onSet(s.id, toText(ghost.prev!, e))}
                  aria-label={tx("Copiar {0} en la {1}", setText(ghost.prev, e.type), label)}
                  className="num h-11 truncate rounded-lg text-sm text-muted hover:bg-hover hover:text-fg md:h-9"
                >
                  {setText(ghost.prev, e.type)}
                </button>
              ) : (
                <span className="text-center text-sm text-faint">-</span>
              ))}
            {weight && (
              <input
                name="kg"
                aria-label={tx("Kilos, {0}", label)}
                inputMode="decimal"
                autoComplete="off"
                className={cell}
                placeholder={ghost?.kg}
                value={s.kg}
                onFocus={(ev) => ev.target.select()}
                onChange={(ev) => onSet(s.id, { kg: digits(ev.target.value) })}
              />
            )}
            <input
              name="amount"
              aria-label={`${unitOf(e)}, ${label}`}
              inputMode={unitOf(e) === "Min" ? "decimal" : "numeric"}
              autoComplete="off"
              className={cell}
              placeholder={ghost?.amount}
              value={s.amount}
              onFocus={(ev) => ev.target.select()}
              onChange={(ev) => onSet(s.id, { amount: digits(ev.target.value) })}
            />
            {live && (
              <button
                role="checkbox"
                aria-checked={!!s.done}
                aria-label={tx("Hecha, {0}", label)}
                onClick={(ev) => check(s, ghost, ev)}
                className={`flex h-11 items-center justify-center rounded-lg md:h-9 ${s.done ? "bg-up text-bg" : "border border-line-strong text-faint hover:text-fg"}`}
              >
                <CheckIcon size={22} />
              </button>
            )}
          </div>
        );
      })}
      <div className="mt-2 flex gap-2">
        <Button variant="ghost" className={big} onClick={addSet}>
          {tx("Agregar serie")}
        </Button>
        {x.sets.length > 1 && (
          <button className="rounded-lg px-3 text-xs text-muted hover:text-fg max-md:h-11 max-md:text-sm" onClick={dropSet}>
            {tx("Quitar la última")}
          </button>
        )}
      </div>
    </section>
  );
}
