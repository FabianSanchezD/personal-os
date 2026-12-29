import { useState } from "react";
import { ChevronIcon, CloseIcon, PlusIcon } from "@/components/icons";
import { ColorPicker, Empty, Page } from "@/components/kit";
import { toast } from "@/components/Toast";
import { Button, Field, inputCls } from "@/components/ui";
import { plain, useExercises } from "@/lib/exercises";
import { count, parseNum, parseRoutines, type ParsedRoutine } from "@/lib/fitness";
import { COLORS, type Color, type Exercise, type Item, type Muscle, type Routine } from "@/lib/os";
import { go } from "@/lib/route";
import { create, getItems, newId, nextOrder, patch, useItem, useSync } from "@/lib/store";
import { DEFAULT_REST } from "./draft";
import { big, iconBtn, KindFields, moveTo, Picker, Reorder } from "./Picker";
import { RestSelect } from "./Sets";
import { tx } from "@/lib/i18n";

interface Row {
  key: string;
  /** Missing = `name` becomes a custom exercise when the routine is saved. */
  ex?: string;
  name: string;
  muscle: Muscle;
  type: Exercise["type"];
  sets: string;
  reps: string;
  kg: string;
  rest: number;
  note: string;
  base?: Routine["exercises"][number]["base"];
  /** Original text of a pasted exercise. */
  line?: string;
}
interface Form {
  key: string;
  name: string;
  color: Color;
  notes: string;
  rows: Row[];
}

const emptyRow = (ex: string): Row => ({ key: newId(), ex, name: "", muscle: "otro", type: "weight", sets: "3", reps: "", kg: "", rest: DEFAULT_REST, note: "" });

const fromRoutine = (r: Item<"routine">): Form => ({
  key: r.id,
  name: r.name,
  color: r.color ?? "indigo",
  notes: r.notes ?? "",
  rows: r.exercises.map((p) => ({
    ...emptyRow(p.ex),
    sets: String(p.sets),
    reps: p.reps,
    kg: p.kg === undefined ? "" : String(p.kg),
    rest: p.rest ?? DEFAULT_REST,
    note: p.note ?? "",
    base: p.base,
  })),
});

const fromParsed = (r: ParsedRoutine, i: number, have: number): Form => ({
  key: newId(),
  name: r.name,
  color: COLORS[(have + i) % COLORS.length],
  notes: r.notes ?? "",
  rows: r.exercises.map((e) => ({
    ...emptyRow(e.ex ?? ""),
    ex: e.ex,
    name: e.name,
    type: e.type,
    sets: String(e.sets),
    reps: e.reps,
    kg: e.kg === undefined ? "" : String(e.kg),
    rest: e.rest ?? DEFAULT_REST,
    note: e.note ?? "",
    line: e.line,
  })),
});

/** Saves the new exercises of the forms (once each) and returns the routines. */
function toRoutines(forms: Form[]): Omit<Routine, "order">[] {
  const made = new Map<string, string>();
  const idOf = (r: Row) => {
    if (r.ex) return r.ex;
    const name = r.name.trim() || tx("Ejercicio");
    const id = made.get(plain(name)) ?? create("exercise", { name, muscle: r.muscle, type: r.type });
    made.set(plain(name), id);
    return id;
  };
  return forms.map((f) => ({
    name: f.name.trim() || tx("Rutina"),
    color: f.color,
    ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
    exercises: f.rows.map((r) => {
      const kg = parseNum(r.kg);
      return {
        ex: idOf(r),
        sets: Math.min(20, Math.max(1, Math.round(parseNum(r.sets) ?? 3))),
        reps: r.reps.trim(),
        rest: r.rest,
        ...(kg === undefined ? {} : { kg }),
        ...(r.note.trim() ? { note: r.note.trim() } : {}),
        ...(r.base ? { base: r.base } : {}),
      };
    }),
  }));
}

export function RoutineEditor({ id }: { id: string }) {
  const routine = useItem("routine", id);
  const sync = useSync();
  if (id === "nueva") return <Editor initial={{ key: "", name: "", color: COLORS[getItems("routine").length % COLORS.length], notes: "", rows: [] }} />;
  if (routine) return <Editor key={id} initial={fromRoutine(routine)} id={id} />;
  if (sync === "loading") return null;
  return <Empty action={<Button onClick={() => go("/fitness")}>{tx("Ver rutinas")}</Button>}>{tx("Esta rutina ya no existe.")}</Empty>;
}

function Editor({ initial, id }: { initial: Form; id?: string }) {
  const [form, setForm] = useState(initial);
  const save = () => {
    const [r] = toRoutines([form]);
    if (id) patch("routine", id, { ...r, notes: r.notes ?? null });
    else create("routine", { ...r, order: nextOrder(getItems("routine")) });
    toast(tx("Rutina guardada"));
    go("/fitness");
  };
  return (
    <div className="mx-auto max-w-3xl">
      <Page title={id ? tx("Editar rutina") : tx("Nueva rutina")}>
        <RoutineFields form={form} onChange={(f) => setForm(f)} autoFocus={!id} />
        <div className="flex gap-2">
          <Button variant="ghost" className={big} onClick={() => go("/fitness")}>
            {tx("Cancelar")}
          </Button>
          <Button className={`flex-1 md:flex-none ${big}`} onClick={save} disabled={!form.rows.length}>
            {tx("Guardar rutina")}
          </Button>
        </div>
      </Page>
    </div>
  );
}

const small = "mb-1 block text-xs text-faint";

function RoutineFields({ form, onChange, autoFocus }: { form: Form; onChange: (f: (form: Form) => Form) => void; autoFocus?: boolean }) {
  const { find } = useExercises();
  const [open, setOpen] = useState<"add" | "order" | { replace: string } | null>(null);
  const rows = (f: (rows: Row[]) => Row[]) => onChange((x) => ({ ...x, rows: f(x.rows) }));
  const edit = (key: string, d: Partial<Row>) => rows((l) => l.map((r) => (r.key === key ? { ...r, ...d } : r)));
  const nameOf = (r: Row) => (r.ex ? find(r.ex).name : r.name);
  const close = () => setOpen(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <Field label={tx("Nombre")}>
            <input
              className={`${inputCls} max-md:h-11`}
              placeholder={tx("Empuje")}
              autoFocus={autoFocus}
              value={form.name}
              onChange={(e) => onChange((f) => ({ ...f, name: e.target.value }))}
            />
          </Field>
        </div>
        <ColorPicker value={form.color} onChange={(color) => onChange((f) => ({ ...f, color }))} />
      </div>
      <Field label={tx("Notas")}>
        <input
          className={`${inputCls} max-md:h-11`}
          placeholder={tx("Opcional")}
          value={form.notes}
          onChange={(e) => onChange((f) => ({ ...f, notes: e.target.value }))}
        />
      </Field>

      <ol className="border-t border-line">
        {form.rows.map((r, i) => {
          const name = nameOf(r);
          const type = r.ex ? find(r.ex).type : r.type;
          return (
            <li key={r.key} className="border-b border-line py-3">
              <div className="flex items-center">
                <button className="min-h-11 min-w-0 flex-1 text-left md:min-h-8" onClick={() => setOpen({ replace: r.key })} title={tx("Cambiar ejercicio")}>
                  <span className="text-sm font-medium">{name}</span>
                  {!r.ex && <span className="ml-2 text-xs text-(--c-amber)">{tx("Nuevo")}</span>}
                  {r.line && <span className="block truncate text-xs text-faint">{r.line}</span>}
                </button>
                <button className={iconBtn} disabled={!i} aria-label={tx("Subir {0}", name)} onClick={() => rows((l) => moveTo(l, r.key, i - 1))}>
                  <span className="rotate-180">
                    <ChevronIcon />
                  </span>
                </button>
                <button className={iconBtn} disabled={i === form.rows.length - 1} aria-label={tx("Bajar {0}", name)} onClick={() => rows((l) => moveTo(l, r.key, i + 1))}>
                  <ChevronIcon />
                </button>
                <button
                  className={`${iconBtn} -mr-2`}
                  aria-label={tx("Quitar {0}", name)}
                  onClick={() => {
                    rows((l) => l.filter((x) => x.key !== r.key));
                    toast(tx("Ejercicio quitado"), () => rows((l) => l.toSpliced(i, 0, r)));
                  }}
                >
                  <CloseIcon size={16} />
                </button>
              </div>
              {!r.ex && (
                <div className="mt-1 mb-3 space-y-2">
                  <input aria-label={tx("Nombre del ejercicio")} className={`${inputCls} max-md:h-11`} value={r.name} onChange={(e) => edit(r.key, { name: e.target.value })} />
                  <KindFields muscle={r.muscle} type={r.type} onChange={(d) => edit(r.key, d)} />
                </div>
              )}
              <div className="mt-1 grid grid-cols-[3.25rem_1fr_4.5rem_5.25rem] gap-2">
                <label>
                  <span className={small}>{tx("Series")}</span>
                  <input inputMode="numeric" className={`${inputCls} num h-11 px-2 text-center md:h-9`} value={r.sets} onChange={(e) => edit(r.key, { sets: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                </label>
                <label>
                  <span className={small}>{type === "time" ? tx("Tiempo") : "Reps"}</span>
                  <input className={`${inputCls} num h-11 px-2 text-center md:h-9`} placeholder={type === "time" ? "45s" : "8-10"} value={r.reps} onChange={(e) => edit(r.key, { reps: e.target.value })} />
                </label>
                <label>
                  <span className={small}>Kg</span>
                  <input
                    inputMode="decimal"
                    disabled={type !== "weight"}
                    className={`${inputCls} num h-11 px-2 text-center disabled:opacity-40 md:h-9`}
                    value={type === "weight" ? r.kg : ""}
                    onChange={(e) => edit(r.key, { kg: e.target.value.replace(",", ".").replace(/[^\d.]/g, "") })}
                  />
                </label>
                <label>
                  <span className={small}>{tx("Descanso")}</span>
                  <RestSelect value={r.rest} onChange={(rest) => edit(r.key, { rest })} className="num h-11 !px-2 md:h-9" />
                </label>
              </div>
              <input
                aria-label={tx("Nota de {0}", name)}
                placeholder={tx("Nota")}
                className="mt-1 h-11 w-full bg-transparent text-sm text-muted placeholder:text-faint md:h-8"
                value={r.note}
                onChange={(e) => edit(r.key, { note: e.target.value })}
              />
            </li>
          );
        })}
      </ol>
      <div className="flex gap-2">
        <Button variant="ghost" className={`flex flex-1 items-center justify-center gap-2 md:flex-none ${big}`} onClick={() => setOpen("add")}>
          <PlusIcon size={16} />
          {tx("Agregar ejercicios")}
        </Button>
        {form.rows.length > 2 && (
          <Button variant="ghost" className={big} onClick={() => setOpen("order")}>
            {tx("Ordenar")}
          </Button>
        )}
      </div>

      {open === "add" && (
        <Picker
          title={tx("Agregar ejercicios")}
          multi
          onClose={close}
          onPick={(ids) => {
            rows((l) => [...l, ...ids.map(emptyRow)]);
            close();
          }}
        />
      )}
      {open === "order" && <Reorder items={form.rows.map((r) => ({ key: r.key, label: nameOf(r) }))} onMove={(key, to) => rows((l) => moveTo(l, key, to))} onClose={close} />}
      {open && typeof open === "object" && (
        <Picker
          title={tx("Cambiar ejercicio")}
          onClose={close}
          onPick={([ex]) => {
            // The starting numbers belong to the old exercise.
            rows((l) => l.map((r) => (r.key === open.replace && r.ex !== ex ? { ...r, ex, base: undefined } : r)));
            close();
          }}
        />
      )}
    </div>
  );
}

const EXAMPLE = `Día 1: Empuje
Press banca 4x8 70kg descanso 2 min
Fondos 3xAMRAP

Día 2: Tirón
Dominadas 4x6-8
Curl bíceps 3 x 10-12 @ 15`;

export function PasteRoutines() {
  const { list } = useExercises();
  const [text, setText] = useState("");
  const [review, setReview] = useState<{ forms: Form[]; ignored: string[] } | null>(null);

  if (review) {
    const { forms, ignored } = review;
    const total = forms.reduce((n, f) => n + f.rows.length, 0);
    const fresh = new Set(forms.flatMap((f) => f.rows.filter((r) => !r.ex).map((r) => plain(r.name)))).size;
    const save = () => {
      const order = nextOrder(getItems("routine"));
      toRoutines(forms.filter((f) => f.rows.length)).forEach((r, i) => create("routine", { ...r, order: order + i }));
      toast(forms.length === 1 ? tx("Rutina guardada") : tx("Rutinas guardadas"));
      go("/fitness");
    };
    return (
      <div className="mx-auto max-w-3xl">
        <Page
          title={tx("Revisar rutinas")}
          sub={tx("{0} con {1}{2}. Toca un nombre para cambiarlo.", count(forms.length, tx("rutina")), count(total, tx("ejercicio")), fresh ? `. ${fresh === 1 ? tx("1 es nuevo y se creará") : tx("{0} son nuevos y se crearán", fresh)}` : "")}
        >
          {ignored.length > 0 && (
            <div className="text-sm">
              <p className="text-muted">{tx("Líneas que no se usaron")}</p>
              <ul className="mt-1 text-xs text-faint">
                {ignored.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          )}
          {forms.map((f) => (
            <section key={f.key} aria-label={f.name} className="space-y-3 pb-4">
              <RoutineFields
                form={f}
                onChange={(edit) => setReview((r) => r && { ...r, forms: r.forms.map((x) => (x.key === f.key ? edit(x) : x)) })}
              />
              {forms.length > 1 && (
                <button
                  className="text-xs text-down max-md:h-11 max-md:text-sm"
                  onClick={() => {
                    setReview({ ...review, forms: forms.filter((x) => x.key !== f.key) });
                    toast(tx("Rutina quitada"), () => setReview(review));
                  }}
                >
                  {tx("No guardar esta rutina")}
                </button>
              )}
            </section>
          ))}
          <div className="sticky flex gap-2 border-line bg-bg py-3 max-md:-bottom-4 max-md:-mx-1 max-md:rounded-2xl max-md:border max-md:px-3 md:-bottom-10 md:border-t">
            <Button variant="ghost" className={big} onClick={() => setReview(null)}>
              {tx("Volver al texto")}
            </Button>
            <Button className={`flex-1 md:flex-none ${big}`} onClick={save} disabled={!total}>
              {tx("Guardar")} {count(forms.length, tx("rutina"))}
            </Button>
          </div>
        </Page>
      </div>
    );
  }

  const parsed = parseRoutines(text, list);
  const total = parsed.routines.reduce((n, r) => n + r.exercises.length, 0);
  return (
    <div className="mx-auto max-w-3xl">
      <Page title={tx("Pegar rutina")} sub={tx("Un ejercicio por línea. Un título como “Día 1: Empuje” empieza otra rutina.")}>
        <textarea
          aria-label={tx("Texto de la rutina")}
          className={`${inputCls} min-h-72 leading-6`}
          placeholder={EXAMPLE}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex items-center gap-3">
          <Button variant="ghost" className={big} onClick={() => go("/fitness")}>
            {tx("Cancelar")}
          </Button>
          <Button
            className={big}
            disabled={!total}
            onClick={() => {
              const have = getItems("routine").length;
              setReview({ forms: parsed.routines.map((r, i) => fromParsed(r, i, have)), ignored: parsed.ignored });
              document.getElementById("main")?.scrollTo(0, 0);
            }}
          >
            {tx("Revisar")}
          </Button>
          {text.trim() && (
            <p className="text-xs text-muted" role="status">
              {total ? `${count(parsed.routines.length, tx("rutina"))}, ${count(total, tx("ejercicio"))}` : tx("Aún no reconozco ejercicios")}
            </p>
          )}
        </div>
      </Page>
    </div>
  );
}
