import { useEffect, useRef, useState } from "react";
import { PlusIcon } from "@/components/icons";
import { Link, Page } from "@/components/kit";
import { toast } from "@/components/Toast";
import { Button, Field, inputCls, Modal, Segmented } from "@/components/ui";
import { inStage, parseContent, STAGES } from "@/lib/content";
import { shortDate, today } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import type { Content as Piece, Item } from "@/lib/os";
import { dayOf, unlinked, usePosts, type Post } from "@/lib/posts";
import { go, useRoute } from "@/lib/route";
import { create, patch, remove, useItem, useItems } from "@/lib/store";
import { hostOf, webLink } from "@/lib/wishes";

const COLUMNS: { stage: Piece["stage"]; title: string; add: string; empty: string }[] = [
  { stage: "idea", title: tx("Ideas"), add: tx("Nueva idea"), empty: tx("Lo que quieres crear. Puedes pegar un enlace como referencia.") },
  { stage: "script", title: tx("Guiones"), add: tx("Nuevo guion"), empty: tx("Las ideas que ya estás escribiendo.") },
  { stage: "post", title: tx("Publicaciones"), add: tx("Título y enlace"), empty: tx("Lo último que publicaste, con su enlace.") },
];
const LATEST = 3;

export function Content() {
  const [, id] = useRoute();
  const items = useItems("content");
  const edited = useItem("content", id);
  const posts = usePosts();
  const synced = unlinked(posts.items, items);
  return (
    <Page title={tx("Contenido")} wide>
      <div className="grid items-start gap-x-6 gap-y-9 lg:grid-cols-3">
        {COLUMNS.map((c) => (
          <Column key={c.stage} {...c} items={inStage(c.stage === "post" ? [...items, ...synced] : items, c.stage)} posts={posts.items} synced={synced} failed={c.stage === "post" && posts.failed} />
        ))}
      </div>
      {edited && <Editor key={edited.id} item={edited} posts={posts.items} synced={synced} />}
    </Page>
  );
}

function Column({ stage, title, add, empty, items, posts, synced, failed }: (typeof COLUMNS)[number] & { items: Item<"content">[]; posts: Post[]; synced: Item<"content">[]; failed: boolean }) {
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
  const parsed = parseContent(text);
  const more = stage === "post" ? items.length - LATEST : 0;
  return (
    <section aria-label={title} className="min-w-0">
      <h2 className="mb-3 flex items-baseline gap-2 text-sm font-medium">
        {title}
        <span className="num text-xs font-normal text-faint">{items.length}</span>
      </h2>
      <form
        className="mb-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!parsed.title) return;
          const { title, url } = parsed;
          create("content", { title, stage, created: new Date().toISOString(), ...(stage === "post" ? { postUrl: url, posted: dayOf(posts, url) ?? today() } : { url }) });
          setText("");
        }}
      >
        <input
          className={`${inputCls} max-md:min-h-11`}
          maxLength={1000}
          aria-label={add}
          placeholder={add}
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" disabled={!parsed.title} aria-label={`${tx("Agregar")}: ${title}`} className="shrink-0 max-md:min-h-11 max-md:min-w-11">
          <PlusIcon size={16} />
        </Button>
      </form>
      {failed && <p className="py-2 text-xs text-muted">{tx("No se pudieron actualizar tus publicaciones.")}</p>}
      {!items.length && <p className="py-4 text-sm text-muted">{empty}</p>}
      <ul className="divide-y divide-line">
        {(more > 0 && !all ? items.slice(0, LATEST) : items).map((c) => (
          <Row key={c.id} c={c} synced={synced.includes(c)} />
        ))}
      </ul>
      {more > 0 && (
        <button onClick={() => setAll(!all)} aria-expanded={all} className="min-h-11 text-sm text-muted hover:text-fg">
          {all ? tx("Mostrar menos") : tx("Mostrar {0} más", more)}
        </button>
      )}
    </section>
  );
}

/** The fields that change when a piece moves to another stage. */
const moved = (c: Piece, stage: Piece["stage"]) => ({ stage, moved: new Date().toISOString(), ...(stage === "post" && !c.posted && { posted: today() }) });

function Row({ c, synced }: { c: Item<"content">; synced: boolean }) {
  const detail = c.stage === "script" ? c.script || tx("Sin texto todavía") : c.notes;
  const url = c.stage === "post" ? c.postUrl : c.url;
  // Opens it to write the script, or to paste the link of the post.
  const advance = () => {
    patch("content", c.id, moved(c, c.stage === "idea" ? "script" : "post"));
    go(`/contenido/${c.id}`);
  };
  return (
    <li className="py-3">
      {synced ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 rounded-md text-sm break-words hover:text-accent-ink max-md:py-1">
          {c.title}
        </a>
      ) : (
        <Link to={`/contenido/${c.id}`} className="block rounded-md hover:text-accent-ink max-md:py-1">
          <span className="block text-sm break-words">{c.title}</span>
          {detail && <span className="mt-0.5 line-clamp-2 text-xs text-muted">{detail}</span>}
        </Link>
      )}
      <div className="mt-1 flex min-h-6 items-center gap-3 text-xs">
        {c.posted && c.stage === "post" && <span className="shrink-0 text-faint">{shortDate(c.posted)}</span>}
        {url && /^https?:\/\//i.test(url) && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-accent-ink hover:underline max-md:py-3">
            {hostOf(url)}
          </a>
        )}
        {c.stage !== "post" && (
          <button onClick={advance} className="ml-auto shrink-0 text-muted hover:text-fg max-md:py-3">
            {c.stage === "idea" ? tx("Escribir guion") : tx("Marcar publicado")}
          </button>
        )}
      </div>
    </li>
  );
}

const FIELDS = ["title", "stage", "script", "notes", "url", "postUrl", "posted", "moved"] as const;
/** The server refuses items over 64 KB. The rest is room for how it writes them. */
const MAX_BYTES = 64_000;

/** Leaving it any way keeps the changes, also with Back or by switching apps, so a long script is never lost. */
function Editor({ item, posts, synced }: { item: Item<"content">; posts: Post[]; synced: Item<"content">[] }) {
  // What was last saved here: only what changed since is sent, so edits from Claude or another device survive.
  const before = useRef<Piece>(item);
  const deleted = useRef(false);
  const [d, setD] = useState(item);
  const set = (x: Partial<Piece>) => setD({ ...d, ...x });

  /** With the link of a post that is already known, its day is known too. */
  const link = (postUrl: string) => {
    const posted = dayOf(posts, webLink(postUrl));
    set({ postUrl, ...(posted && { posted }) });
  };
  const tooLong = new TextEncoder().encode(JSON.stringify(d)).length > MAX_BYTES;
  // It stays open instead of losing what the server would refuse.
  const close = () => !tooLong && go("/contenido");

  function save() {
    if (deleted.current || tooLong) return;
    const next: Piece = {
      ...d,
      title: d.title.trim() || before.current.title,
      script: d.script?.trim() || undefined,
      notes: d.notes?.trim() || undefined,
      url: webLink(d.url ?? ""),
      postUrl: webLink(d.postUrl ?? ""),
    };
    const changed = FIELDS.filter((f) => (next[f] ?? "") !== (before.current[f] ?? ""));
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
      latest.current();
    };
  }, []);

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
          <Segmented value={d.stage} options={STAGES} onChange={(stage) => stage !== d.stage && set(moved(d, stage))} />
        </div>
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
        {(d.stage !== "idea" || d.script) && (
          <Field label={tx("Guion")}>
            <textarea rows={12} className={`${inputCls} block resize-y leading-relaxed`} value={d.script ?? ""} onChange={(e) => set({ script: e.target.value })} />
          </Field>
        )}
        <Field label={tx("Referencia")}>
          <input className={inputCls} inputMode="url" placeholder={tx("Opcional")} value={d.url ?? ""} onChange={(e) => set({ url: e.target.value })} />
        </Field>
        <Field label={tx("Notas")}>
          <textarea rows={3} className={`${inputCls} block resize-y`} placeholder={tx("Opcional")} value={d.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        {tooLong && (
          <p role="alert" className="text-sm text-down">
            {tx("Es demasiado largo para guardarlo. Acórtalo un poco.")}
          </p>
        )}
        <div className="flex justify-between gap-2 max-md:[&_button]:min-h-11">
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              const undo = remove("content", item.id);
              deleted.current = true;
              go("/contenido");
              toast(tx("Borrado"), undo);
            }}
          >
            {tx("Borrar")}
          </Button>
          <Button type="submit" disabled={tooLong}>{tx("Guardar")}</Button>
        </div>
      </form>
    </Modal>
  );
}
