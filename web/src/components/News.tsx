import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { NewsCategory, NewsItem, NewsResponse } from "@/lib/types";
import { CloseIcon, RefreshIcon, SearchIcon } from "./icons";
import { Segmented, timeAgo } from "./ui";
import { tx } from "@/lib/i18n";

const POLL_MS = 60_000;

const CATEGORY: Record<NewsCategory, string> = { macro: "Macro", crypto: "Crypto", ai: "AI", markets: tx("Mercados") };

type Filter = "all" | "mine" | NewsCategory;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: tx("Todo") },
  { value: "macro", label: "Macro" },
  { value: "crypto", label: "Crypto" },
  { value: "ai", label: "AI" },
  { value: "markets", label: tx("Mercados") },
  { value: "mine", label: tx("Míos") },
];

const matches = (n: NewsItem, f: Filter) => f === "all" || (f === "mine" ? n.symbols.length > 0 : n.category === f);

const request = (q: string, body?: object) => api<NewsResponse>(`/api/news${q ? `?q=${encodeURIComponent(q)}` : ""}`, body);

export function useNews() {
  const [news, setNews] = useState<NewsResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(
    () =>
      request("").then(
        (n) => {
          setNews(n);
          setError(false);
        },
        () => setError(true),
      ),
    [],
  );

  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      setNews(await request("", { type: "refresh" }));
      setError(false);
    } catch {
      setError(true);
    } finally {
      setRefreshing(false);
    }
  };

  const markRead = (id: string) => {
    setNews((n) => n && { ...n, items: n.items.map((i) => (i.id === id ? { ...i, read: true } : i)) });
    request("", { type: "read", id }).catch(() => {});
  };

  return { news, refreshing, error, refresh, markRead };
}

export type NewsState = ReturnType<typeof useNews>;

function Status({ state }: { state: NewsState }) {
  const { news, refreshing, error, refresh } = state;
  return (
    <div className="flex items-center gap-2 text-[11px] text-faint">
      <span title={news?.failing.length ? tx("Sin respuesta: {0}", news.failing.join(", ")) : undefined}>
        {error
          ? tx("Sin conexión con el servidor")
          : news?.updatedAt
            ? tx("{0} · {1}/{2} fuentes", timeAgo(news.updatedAt), news.feedsOk, news.feedsTotal)
            : tx("Indexando fuentes")}
      </span>
      <button
        onClick={refresh}
        disabled={refreshing}
        aria-label={tx("Actualizar noticias")}
        title={tx("Actualizar noticias")}
        className="rounded-md p-1 hover:bg-hover hover:text-fg max-md:p-3.5"
      >
        <span className={`block ${refreshing ? "animate-spin" : ""}`}>
          <RefreshIcon size={14} />
        </span>
      </button>
    </div>
  );
}

function Filters({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {FILTERS.map((f) => (
        <button
          key={f.value}
          onClick={() => onChange(f.value)}
          aria-pressed={value === f.value}
          className={`rounded-md px-1.5 py-1 text-xs max-md:min-h-11 max-md:px-2.5 ${value === f.value ? "bg-active text-fg" : "text-muted hover:text-fg"}`}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

export function NewsRow({ item, onRead, large = false }: { item: NewsItem; onRead: (id: string) => void; large?: boolean }) {
  const more = item.sources.length - 1;
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => onRead(item.id)}
      onAuxClick={(e) => e.button === 1 && onRead(item.id)}
      className="block rounded-xl px-3 py-2.5 hover:bg-hover"
    >
      <span className="flex items-center gap-1.5 text-[11px] text-faint">
        {!item.read && (
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent">
            <span className="sr-only">{tx("Sin leer")}</span>
          </span>
        )}
        <span className="text-muted">{item.source}</span>
        {more > 0 && (
          <span title={item.sources.join(", ")} className="text-accent-ink">
            +{more} {tx("fuente")}{more === 1 ? "" : "s"}
          </span>
        )}
        <span>· {CATEGORY[item.category]}</span>
        <span className="ml-auto shrink-0">{timeAgo(item.publishedAt)}</span>
      </span>
      <span
        className={`mt-1 block leading-snug text-pretty ${large ? "text-[15px] font-medium" : "text-[13px]"} ${
          item.read ? "text-muted" : "text-fg"
        }`}
      >
        {item.title}
      </span>
      {large && item.summary && item.summary !== item.title && <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">{item.summary}</span>}
      {item.symbols.length > 0 && (
        <span className="mt-1.5 flex gap-1">
          {item.symbols.map((s) => (
            <span key={s} className="num rounded bg-accent/15 px-1.5 py-0.5 text-[10px] text-accent-ink">
              {s}
            </span>
          ))}
        </span>
      )}
    </a>
  );
}

const Empty = ({ children }: { children: string }) => <p className="px-3 py-10 text-center text-xs text-faint">{children}</p>;

/** Right-hand column of the dashboard: the stories that matter most right now. */
export function NewsPanel({ state, onOpenAll }: { state: NewsState; onOpenAll: () => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const items = (state.news?.items ?? []).filter((n) => matches(n, filter)).slice(0, 25);
  return (
    <div>
      <div className="sticky top-0 z-10 border-b border-line bg-bg px-4 pt-4 pb-3">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-sm font-medium">News</h2>
          <Status state={state} />
        </div>
        <Filters value={filter} onChange={setFilter} />
      </div>
      <div className="p-1.5">
        {items.map((n, i) => (
          <NewsRow key={n.id} item={n} onRead={state.markRead} large={i < 3} />
        ))}
        {state.news && !items.length && <Empty>{tx("No hay noticias recientes en esta categoría.")}</Empty>}
        {items.length > 0 && (
          <button onClick={onOpenAll} className="w-full rounded-xl px-3 py-3 text-left text-xs text-muted hover:bg-hover hover:text-fg">
            {tx("Ver todas las noticias")}
          </button>
        )}
      </div>
    </div>
  );
}

/** Full index: search over the last 30 days, by importance or by date. */
export function NewsView({ state }: { state: NewsState }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<"top" | "new">("top");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; items: NewsItem[] } | null>(null);
  const query = q.trim();

  useEffect(() => {
    if (!query) return;
    let live = true;
    const t = setTimeout(() => {
      request(query).then(
        (r) => live && setFound({ q: query, items: r.items }),
        () => live && setFound({ q: query, items: [] }),
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const source = query ? found?.items : state.news?.items;
  const items = useMemo(() => {
    const list = (source ?? []).filter((n) => matches(n, filter));
    return sort === "new" ? list.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)) : list;
  }, [source, filter, sort]);

  const markRead = (id: string) => {
    state.markRead(id);
    setFound((f) => f && { ...f, items: f.items.map((i) => (i.id === id ? { ...i, read: true } : i)) });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-medium tracking-tight">News</h1>
        <Status state={state} />
      </header>
      <div className="relative text-muted">
        <span className="absolute top-1/2 left-3 -translate-y-1/2">
          <SearchIcon size={16} />
        </span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={tx("Buscar noticias")}
          placeholder={tx("Buscar en los últimos 30 días")}
          className="w-full rounded-xl border border-line bg-surface py-2.5 pr-10 pl-9 text-sm text-fg placeholder:text-faint"
        />
        {q && (
          <button onClick={() => setQ("")} aria-label={tx("Limpiar búsqueda")} className="absolute top-1/2 right-0 flex size-11 -translate-y-1/2 items-center justify-center hover:text-fg">
            <CloseIcon size={14} />
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 max-md:[&_button]:min-h-11">
        <Filters value={filter} onChange={setFilter} />
        <Segmented
          value={sort}
          onChange={setSort}
          options={[
            { value: "top", label: tx("Importantes") },
            { value: "new", label: tx("Recientes") },
          ]}
        />
      </div>
      <div className="rounded-2xl border border-line bg-surface p-1.5">
        {items.map((n) => (
          <NewsRow key={n.id} item={n} onRead={markRead} large />
        ))}
        {source && !items.length && <Empty>{query ? tx("Ninguna noticia coincide con la búsqueda.") : tx("No hay noticias recientes en esta categoría.")}</Empty>}
        {!source && <Empty>{tx("Cargando")}</Empty>}
      </div>
    </div>
  );
}
