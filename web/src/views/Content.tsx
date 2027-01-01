import { useState, type PointerEvent } from "react";
import { Editor } from "@/components/content/Editor";
import { PlusIcon } from "@/components/icons";
import { Link, Page } from "@/components/kit";
import { startDrag, useDragging } from "@/components/tasks/drag";
import { Button, inputCls, Segmented } from "@/components/ui";
import { inStage, moved, parseContent, placeAt, platformOf, PLATFORMS, type Platform } from "@/lib/content";
import { shortDate, today } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { plainText } from "@/lib/markdown";
import { colorVar, type Content as Piece, type Item } from "@/lib/os";
import { dayOf, unlinked, usePosts, type Post } from "@/lib/posts";
import { go, useRoute } from "@/lib/route";
import { create, patch, patchMany, useItem, useItems } from "@/lib/store";
import { hostOf } from "@/lib/wishes";

type Stage = Piece["stage"];
const COLUMNS: { stage: Stage; title: string; empty: string }[] = [
  { stage: "idea", title: tx("Ideas"), empty: tx("Lo que quieres crear. Puedes pegar un enlace como referencia.") },
  { stage: "script", title: tx("Guiones"), empty: tx("Las ideas que ya estás escribiendo.") },
  { stage: "post", title: tx("Publicaciones"), empty: tx("Lo último que publicaste, con su enlace.") },
];
const LATEST = 3;

/** Where the dragged card would land: before a card, or at the end of the column. */
type Target = { stage: Stage; before?: string };
/** Without a target, letting go changes nothing. */
type Drag = { id: string; to?: Target };
type Grab = (e: PointerEvent<HTMLElement>, c: Item<"content">) => void;

export function Content() {
  const [, id] = useRoute();
  const items = useItems("content");
  const edited = useItem("content", id);
  const posts = usePosts();
  const synced = unlinked(posts.items, items);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** Only the pieces with this tag are shown, and new ones get it. */
  const [only, setOnly] = useState<Platform | "">("");
  const shown = (list: Item<"content">[]) => (only ? list.filter((c) => platformOf(c)?.value === only) : list);
  useDragging();

  function find(x: number, y: number, c: Item<"content">): Target | undefined {
    // What is seen there: not a column under the top bar or the tab bar, whose edges let the pointer through.
    if (y > innerHeight - (document.getElementById("tabs")?.offsetHeight ?? 0)) return;
    const col = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-stage]");
    if (!col) return;
    const stage = col.dataset.stage as Stage;
    // Posts go by date, so the place there doesn't matter.
    if (stage === "post") return { stage };
    const before = [...col.querySelectorAll<HTMLElement>("[data-card]")].find((el) => {
      const r = el.getBoundingClientRect();
      return el.dataset.card !== c.id && y < r.top + r.height / 2;
    });
    return { stage, before: before?.dataset.card };
  }

  const grab: Grab = (e, c) => {
    let to: Target | undefined;
    startDrag(e, {
      source: e.currentTarget,
      scrollers: () => [{ el: document.getElementById("main"), bottom: document.getElementById("tabs")?.offsetHeight }],
      move: (x, y) => {
        to = find(x, y, c);
        setDrag((old) => (old && old.to?.stage === to?.stage && old.to?.before === to?.before ? old : { id: c.id, to }));
      },
      drop: () => {
        if (!to) return;
        const { stage, before } = to;
        const change = stage === c.stage ? {} : moved(c, stage);
        if (stage === "post") {
          if (c.stage === "post") return;
          patch("content", c.id, change);
          // To paste its link.
          return go(`/contenido/${c.id}`);
        }
        const rest = inStage(items, stage).filter((x) => x.id !== c.id);
        const i = rest.findIndex((x) => x.id === before);
        patchMany("content", placeAt(rest, i < 0 ? rest.length : i, c.id).map(({ id, order }) => ({ id, d: id === c.id ? { ...change, order } : { order } })));
      },
      end: () => setDrag(null),
    });
  };

  return (
    <Page
      title={tx("Contenido")}
      wide
      actions={<Segmented<Platform | ""> value={only} options={[{ value: "", label: tx("Todo") }, ...PLATFORMS]} onChange={setOnly} />}
    >
      <div className="grid lg:min-h-[calc(100dvh-11rem)] lg:grid-cols-3">
        {COLUMNS.map((c) => (
          <Column
            key={c.stage}
            {...c}
            items={shown(inStage(c.stage === "post" ? [...items, ...synced] : items, c.stage))}
            platform={only || undefined}
            posts={posts.items}
            synced={synced}
            failed={c.stage === "post" && posts.failed}
            drag={drag}
            grab={grab}
          />
        ))}
      </div>
      {edited && <Editor key={edited.id} item={edited} posts={posts.items} synced={synced} />}
    </Page>
  );
}

interface ColumnProps {
  stage: Stage;
  title: string;
  empty: string;
  items: Item<"content">[];
  platform?: Platform;
  posts: Post[];
  synced: Item<"content">[];
  failed: boolean;
  drag: Drag | null;
  grab: Grab;
}

function Column({ stage, title, empty, items, platform, posts, synced, failed, drag, grab }: ColumnProps) {
  const [all, setAll] = useState(false);
  const more = stage === "post" ? items.length - LATEST : 0;
  const here = drag?.to?.stage === stage ? drag.to : null;
  return (
    <section
      data-stage={stage}
      aria-label={title}
      className="min-w-0 border-line-strong max-lg:border-t max-lg:py-6 max-lg:first:border-t-0 max-lg:first:pt-0 lg:border-l lg:px-5 lg:first:border-l-0 lg:first:pl-0 lg:last:pr-0"
    >
      <h2 className="mb-3 flex items-baseline gap-2 text-sm font-medium">
        {title}
        <span className="num text-xs font-normal text-faint">{items.length}</span>
      </h2>
      {stage === "script" ? <NewScript platform={platform} /> : <QuickAdd stage={stage} title={title} platform={platform} posts={posts} />}
      {failed && <p className="pb-3 text-xs text-muted">{tx("No se pudieron actualizar tus publicaciones.")}</p>}
      {!items.length && <p className="py-2 text-sm text-muted">{empty}</p>}
      <ul className="relative">
        {here && stage === "post" && <DropLine />}
        {(more > 0 && !all ? items.slice(0, LATEST) : items).map((c) => (
          <li key={c.id} className="relative pb-3">
            {here?.before === c.id && <DropLine />}
            <Card c={c} grab={synced.includes(c) ? undefined : grab} dragged={drag?.id === c.id} />
          </li>
        ))}
        <li className="relative" aria-hidden>
          {here && stage !== "post" && !here.before && <DropLine />}
        </li>
      </ul>
      {more > 0 && (
        <button onClick={() => setAll(!all)} aria-expanded={all} className="min-h-11 text-sm text-muted hover:text-fg">
          {all ? tx("Mostrar menos") : tx("Mostrar {0} más", more)}
        </button>
      )}
    </section>
  );
}

const DropLine = () => <div className="pointer-events-none absolute inset-x-0 -top-[7px] z-50 h-0.5 rounded-full bg-accent" />;

/** Opens the editor at once; one left empty is deleted when it closes. */
function NewScript({ platform }: { platform?: Platform }) {
  const add = () => go(`/contenido/${create("content", { title: "", stage: "script", platform, created: new Date().toISOString() })}`);
  return (
    <button
      type="button"
      onClick={add}
      className="mb-3 flex h-9.5 w-full items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm text-muted hover:border-line-strong hover:text-fg max-md:h-11"
    >
      <PlusIcon size={16} />
      {tx("Nuevo guion")}
    </button>
  );
}

function QuickAdd({ stage, title, platform, posts }: { stage: Stage; title: string; platform?: Platform; posts: Post[] }) {
  const [text, setText] = useState("");
  const parsed = parseContent(text);
  const label = stage === "idea" ? tx("Nueva idea") : tx("Título y enlace");
  return (
    <form
      className="mb-3 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed.title) return;
        const { title, url } = parsed;
        create("content", { title, stage, platform, created: new Date().toISOString(), ...(stage === "post" ? { postUrl: url, posted: dayOf(posts, url) ?? today() } : { url }) });
        setText("");
      }}
    >
      <input
        className={`${inputCls} max-md:min-h-11`}
        maxLength={1000}
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        enterKeyHint="done"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Button type="submit" disabled={!parsed.title} aria-label={`${tx("Agregar")}: ${title}`} className="shrink-0 max-md:min-h-11 max-md:min-w-11">
        <PlusIcon size={16} />
      </Button>
    </form>
  );
}

function Cover({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      src={`/api/cover?url=${encodeURIComponent(url)}`}
      alt=""
      loading="lazy"
      draggable={false}
      className="mb-3 aspect-video w-full rounded-lg bg-surface-2 object-cover"
      onError={() => setFailed(true)}
    />
  );
}

/** A piece as a small window. Without `grab` it is a post from a social account: it opens there and can't be moved. */
function Card({ c, grab, dragged }: { c: Item<"content">; grab?: Grab; dragged: boolean }) {
  const detail = c.stage === "script" ? plainText(c.script ?? "") || tx("Sin texto todavía") : c.notes;
  const url = c.stage === "post" ? c.postUrl : c.url;
  const tag = platformOf(c);
  const cover = url && /^https?:\/\//i.test(url) && <Cover key={url} url={url} />;
  // Opens it to write the script, or to paste the link of the post.
  const advance = () => {
    patch("content", c.id, moved(c, c.stage === "idea" ? "script" : "post"));
    go(`/contenido/${c.id}`);
  };
  // The link covers the whole card. The browser's own dragging of links would cancel ours.
  const main = "block after:absolute after:inset-0 after:rounded-xl";
  return (
    <div
      data-card={c.id}
      onPointerDown={grab && ((e) => grab(e, c))}
      className={`relative rounded-xl border border-line-strong bg-surface p-3.5 shadow-[0_8px_20px_-10px_var(--glass-shadow)] hover:bg-surface-2 ${grab ? "cursor-grab select-none [-webkit-touch-callout:none]" : ""} ${dragged ? "opacity-40" : ""}`}
    >
      {grab ? (
        <Link to={`/contenido/${c.id}`} draggable={false} className={main}>
          {cover}
          <span className="block text-sm leading-snug break-words">{c.title || tx("Sin título")}</span>
          {detail && <span className="mt-1 line-clamp-2 text-xs text-muted">{detail}</span>}
        </Link>
      ) : (
        <a href={url} target="_blank" rel="noopener noreferrer" className={main}>
          {cover}
          <span className="line-clamp-2 text-sm leading-snug break-words">{c.title}</span>
        </a>
      )}
      {(c.stage !== "post" || c.posted || url || tag) && (
        <div className="mt-2 flex min-h-5 items-center gap-3 text-xs">
          {tag && (
            <span className="flex shrink-0 items-center gap-1.5 text-muted">
              <span className="size-1.5 rounded-full" style={{ background: colorVar(tag.color) }} />
              {tag.label}
            </span>
          )}
          {c.posted && c.stage === "post" && <span className="shrink-0 text-faint">{shortDate(c.posted)}</span>}
          {url && /^https?:\/\//i.test(url) && (
            <a href={url} target="_blank" rel="noopener noreferrer" draggable={false} className="relative z-10 min-w-0 truncate text-accent-ink hover:underline max-md:py-3">
              {hostOf(url)}
            </a>
          )}
          {c.stage !== "post" && (
            <button onClick={advance} className="relative z-10 ml-auto shrink-0 text-muted hover:text-fg max-md:py-3">
              {c.stage === "idea" ? tx("Escribir guion") : tx("Marcar publicado")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
