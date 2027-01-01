import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/Toast";
import { Button, Field, inputCls, Modal, Segmented } from "@/components/ui";
import { moved, PLATFORMS, STAGES, type Platform } from "@/lib/content";
import { tx } from "@/lib/i18n";
import { plainText, titleFrom } from "@/lib/markdown";
import type { Content as Piece, Item } from "@/lib/os";
import { dayOf, type Post } from "@/lib/posts";
import { go } from "@/lib/route";
import { getItems, patch, remove } from "@/lib/store";
import { webLink } from "@/lib/wishes";
import { ScriptPage } from "./ScriptPage";

const FIELDS = ["title", "stage", "platform", "script", "notes", "url", "postUrl", "posted", "moved", "order"] as const;
/** The server refuses items over 64 KB. The rest is room for how it writes them. */
const MAX_BYTES = 64_000;
/** What was left without saving for being too long, until it is opened again. */
const unsaved = new Map<string, { before: Piece; d: Item<"content"> }>();
const TEXTS = ["title", "script", "notes", "url", "postUrl"] as const;
const hasContent = (c: Piece) => TEXTS.some((f) => c[f]?.trim());

/** An idea or a post in a window, a script in the whole screen. Leaving it any way keeps the changes, also with Back or by switching apps, so a long script is never lost. */
export function Editor({ item, posts, synced }: { item: Item<"content">; posts: Post[]; synced: Item<"content">[] }) {
  // What was last saved here: only what changed since is sent, so edits from Claude or another device survive.
  const [draft] = useState(() => unsaved.get(item.id));
  const before = useRef<Piece>(draft?.before ?? item);
  const deleted = useRef(false);
  const [startedEmpty] = useState(!hasContent(item));
  const [d, setD] = useState(draft?.d ?? item);
  /** The script of a post, opened from its window. */
  const [writing, setWriting] = useState(false);
  const set = (x: Partial<Piece>) => setD((old) => ({ ...old, ...x }));

  /** With the link of a post that is already known, its day is known too. */
  const link = (postUrl: string) => {
    const posted = dayOf(posts, webLink(postUrl));
    set({ postUrl, ...(posted && { posted }) });
  };
  const tooLong = new TextEncoder().encode(JSON.stringify(d)).length > MAX_BYTES;
  // It stays open instead of losing what the server would refuse.
  const close = () => !tooLong && go("/contenido");

  function save(leaving = false) {
    if (deleted.current) return;
    if (tooLong) return void unsaved.set(item.id, { before: before.current, d });
    unsaved.delete(item.id);
    const stored = getItems("content").find((c) => c.id === item.id);
    /** Nobody changed it somewhere else since it was last saved here. */
    const same = (f: (typeof FIELDS)[number]) => (stored?.[f] ?? "") === (before.current[f] ?? "");
    // A new script left empty, unless another device wrote something in it.
    if (leaving && startedEmpty && !hasContent(d) && FIELDS.every(same)) return void remove("content", item.id);
    const next: Piece = {
      ...d,
      title: d.title.trim() || before.current.title || (leaving ? stored?.title || titleFrom(d.script ?? "") : ""),
      // As it was written: in Markdown the spaces at the start count.
      script: d.script?.trim() ? d.script : undefined,
      notes: d.notes?.trim() || undefined,
      url: webLink(d.url ?? ""),
      postUrl: webLink(d.postUrl ?? ""),
    };
    // Clearing a field only clears what was seen here.
    const changed = FIELDS.filter((f) => (next[f] ?? "") !== (before.current[f] ?? "") && (next[f] !== undefined || same(f)));
    if (changed.length) patch("content", item.id, Object.fromEntries(changed.map((f) => [f, next[f] ?? null])));
    before.current = next;
  }

  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => {
    const leave = () => document.visibilityState === "hidden" && latest.current();
    document.addEventListener("visibilitychange", leave);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      latest.current(true);
    };
  }, []);
  // Also while writing, a moment after the last key.
  useEffect(() => {
    const t = setTimeout(() => latest.current(), 1500);
    return () => clearTimeout(t);
  }, [d]);

  const discard = () => {
    const undo = remove("content", item.id);
    deleted.current = true;
    unsaved.delete(item.id);
    go("/contenido");
    toast(tx("Borrado"), undo);
  };
  const stages = <Segmented value={d.stage} options={STAGES} onChange={(stage) => stage !== d.stage && set(moved(d, stage))} />;
  const platform = (
    <div>
      <div className="mb-1.5 text-xs text-muted">{tx("Red social")}</div>
      <Segmented<Platform | "">
        value={d.platform ?? ""}
        options={[{ value: "", label: d.stage === "post" ? tx("Según el enlace") : tx("Sin etiqueta") }, ...PLATFORMS]}
        onChange={(v) => set({ platform: v || undefined })}
      />
    </div>
  );
  const extra = (
    <>
      <Field label={tx("Referencia")}>
        <input className={inputCls} inputMode="url" placeholder={tx("Opcional")} value={d.url ?? ""} onChange={(e) => set({ url: e.target.value })} />
      </Field>
      <Field label={tx("Notas")}>
        <textarea rows={3} className={`${inputCls} block resize-y`} placeholder={tx("Opcional")} value={d.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
    </>
  );
  const alert = tooLong && (
    <p role="alert" className="text-sm text-down">
      {tx("Es demasiado largo para guardarlo. Acórtalo un poco.")}
    </p>
  );

  if (d.stage === "script" || writing)
    return (
      <ScriptPage
        title={d.title}
        script={d.script ?? ""}
        onTitle={(title) => set({ title })}
        onScript={(script) => set({ script })}
        onClose={close}
        stage={stages}
        actions={
          <>
            <Button type="button" variant="danger" onClick={discard} className="max-md:min-h-11">
              {tx("Borrar")}
            </Button>
            <Button type="button" disabled={tooLong} onClick={close} className="max-md:min-h-11">
              {tx("Listo")}
            </Button>
          </>
        }
        details={
          <details className="mt-2">
            <summary className="flex min-h-8 w-fit cursor-pointer items-center text-xs text-muted hover:text-fg max-md:min-h-11">{tx("Red social, notas y referencia")}</summary>
            <div className="max-w-2xl space-y-3 pt-1 pb-2">
              {platform}
              {extra}
            </div>
          </details>
        }
        alert={alert}
      />
    );

  return (
    <Modal open wide onClose={close} title={STAGES.find((s) => s.value === d.stage)?.label ?? ""}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <Field label={tx("Título")}>
          <input className={inputCls} value={d.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <div>
          <div className="mb-1.5 text-xs text-muted">{tx("Etapa")}</div>
          {stages}
        </div>
        {platform}
        {d.stage === "post" && (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <Field label={tx("Enlace de la publicación")}>
              <input className={inputCls} inputMode="url" placeholder={tx("Opcional")} value={d.postUrl ?? ""} list="synced-posts" onChange={(e) => link(e.target.value)} />
              <datalist id="synced-posts">
                {synced.map((p) => (
                  <option key={p.id} value={p.postUrl}>
                    {p.title}
                  </option>
                ))}
              </datalist>
            </Field>
            <Field label={tx("Publicado el")}>
              <input type="date" className={inputCls} value={d.posted ?? ""} onChange={(e) => set({ posted: e.target.value || undefined })} />
            </Field>
          </div>
        )}
        {(d.script || d.stage === "post") && (
          <button type="button" onClick={() => setWriting(true)} className="block w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-left hover:border-line-strong">
            <span className="block text-xs text-muted">{d.script ? tx("Abrir guion") : tx("Agregar guion")}</span>
            {d.script && <span className="mt-1 line-clamp-2 text-sm">{plainText(d.script)}</span>}
          </button>
        )}
        {extra}
        {alert}
        <div className="flex justify-between gap-2 max-md:[&_button]:min-h-11">
          <Button
            type="button"
            variant="danger"
            onClick={discard}
          >
            {tx("Borrar")}
          </Button>
          <Button type="submit" disabled={tooLong}>{tx("Guardar")}</Button>
        </div>
      </form>
    </Modal>
  );
}
