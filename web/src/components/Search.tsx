import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { api } from "@/lib/api";
import { hhmm, useEvents } from "@/lib/calendar";
import { addDays, daysBetween, relDate, shortDate, ymd } from "@/lib/dates";
import { plain, useExercises } from "@/lib/exercises";
import { useToday } from "@/lib/now";
import type { Item } from "@/lib/os";
import { usePortfolio } from "@/lib/portfolio";
import { parseQuick } from "@/lib/quickadd";
import { go } from "@/lib/route";
import { toggleSidebar, useRail, wide } from "@/lib/sidebar";
import { STAGES } from "@/lib/content";
import { useItems } from "@/lib/store";
import { setTheme, useDark, useTheme } from "@/lib/theme";
import { chargeFrom } from "@/lib/subs";
import type { NewsItem, NewsResponse } from "@/lib/types";
import { useDraft } from "./fitness/draft";
import { addTask, inDays, nextOf } from "./home/data";
import {
  ContentIcon,
  CountdownIcon,
  FinanceIcon,
  FitnessIcon,
  GoalsIcon,
  HabitsIcon,
  LearnIcon,
  MoonIcon,
  NewsIcon,
  PlannerIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SidebarIcon,
  SubsIcon,
  SunIcon,
  TasksIcon,
  WinsIcon,
  WishesIcon,
} from "./icons";
import { NAV } from "./Shell";
import { TaskEditor } from "./tasks/TaskEditor";
import { timeAgo } from "./ui";
import { tr, tx } from "@/lib/i18n";

interface Entry {
  id: string;
  group: string;
  title: string;
  sub?: string;
  /** Other words that find it. */
  also?: string;
  icon: ComponentType<{ size?: number }>;
  /** Finished or archived things go last. */
  old?: boolean;
  run: () => void;
}

const PER_GROUP = 5;
const NEWS_PAUSE = 300;

/** 0 = no match. Every typed word has to begin a word of the entry; the closer to the start of the title, the better. */
function score(query: string, words: string[], title: string, rest: string) {
  const inTitle = ` ${title}`;
  const all = `${inTitle} ${rest}`;
  if (!words.every((w) => all.includes(` ${w}`))) return 0;
  if (title === query) return 5;
  if (title.startsWith(query)) return 4;
  if (inTitle.includes(` ${query}`)) return 3;
  return words.every((w) => inTitle.includes(` ${w}`)) ? 2 : 1;
}

export function Search({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [task, setTask] = useState<Item<"task"> | null>(null);
  const [news, setNews] = useState<{ q: string; items: NewsItem[] }>({ q: "", items: [] });
  const list = useRef<HTMLDivElement>(null);
  const today = useToday();
  const entries = useEntries(onClose, setTask);
  const projects = useItems("project");

  const q = plain(query);
  const typed = query.trim();
  const newsQuery = typed.length >= 3 ? typed : "";

  // Gives the focus back to where it was.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    if (!newsQuery) return;
    const stop = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await api<NewsResponse>(`/api/news?q=${encodeURIComponent(newsQuery)}`, undefined, { signal: stop.signal });
        setNews({ q: newsQuery, items: r.items.slice(0, PER_GROUP) });
      } catch {} // offline: the rest of the search still works
    }, NEWS_PAUSE);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [newsQuery]);

  const groups = useMemo(() => {
    if (!q) return [tx("Acciones"), tx("Secciones")].map((name) => ({ name, items: entries.filter((e) => e.group === name).map((e) => e.entry) }));
    const words = q.split(" ");
    const found = new Map<string, { best: number; items: { e: Entry; s: number }[] }>();
    for (const { entry: e, group, title, rest } of entries) {
      const s = score(q, words, title, rest) - (e.old ? 0.5 : 0);
      if (s <= 0) continue;
      const g = found.get(group) ?? found.set(group, { best: 0, items: [] }).get(group)!;
      g.items.push({ e, s });
      g.best = Math.max(g.best, s);
    }
    // The sort is stable, so ties keep the order of the sections.
    return [...found]
      .sort((a, b) => b[1].best - a[1].best)
      .map(([name, g]) => ({ name, items: g.items.sort((a, b) => b.s - a.s).slice(0, PER_GROUP).map((x) => x.e) }));
  }, [entries, q]);

  const parsed = typed ? parseQuick(typed, today, projects.filter((p) => !p.archived)) : null;
  const shown = [...groups];
  if (parsed?.title) {
    const project = projects.find((p) => p.id === parsed.project)?.name;
    const when = [parsed.due && relDate(parsed.due), parsed.time].filter(Boolean).join(" ");
    shown.push({
      name: tx("Crear"),
      items: [
        {
          id: "new-task",
          group: tx("Crear"),
          title: tx("Nueva tarea: {0}", parsed.title),
          sub: [when, project].filter(Boolean).join(", ") || undefined,
          icon: PlusIcon,
          run: () => {
            addTask(typed, today);
            onClose();
          },
        },
      ],
    });
  }
  // Last, because they arrive late and must not move what Enter would do.
  if (newsQuery && news.items.length && newsQuery.startsWith(news.q)) {
    shown.push({
      name: "News",
      items: news.items.map((n) => ({
        id: `news:${n.id}`,
        group: "News",
        title: n.title,
        sub: `${n.source}, ${timeAgo(n.publishedAt)}`,
        icon: NewsIcon,
        run: () => {
          window.open(n.url, "_blank", "noopener");
          onClose();
        },
      })),
    });
  }

  const flat = shown.flatMap((g) => g.items);
  const at = Math.max(0, flat.findIndex((e) => e.id === picked));
  const active = flat[at];
  const domId = (e: Entry) => `s-${e.id}`;

  const move = (to: number) => {
    const e = flat[(to + flat.length) % flat.length];
    if (!e) return;
    setPicked(e.id);
    document.getElementById(domId(e))?.scrollIntoView({ block: "nearest" });
  };

  if (task) return <TaskEditor task={task} onClose={onClose} />;
  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black/50 md:items-start md:bg-black/30 md:pt-[12vh] md:pl-56" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal
        aria-label={tx("Buscar")}
        className="pt-safe flex h-dvh w-full flex-col max-md:bg-surface md:glass md:h-auto md:max-h-[70vh] md:max-w-xl md:overflow-hidden md:rounded-3xl md:[--tint:72%]"
      >
        <div className="flex shrink-0 items-center gap-2.5 px-4 text-muted max-md:border-b max-md:border-line">
          <SearchIcon />
          <input
            autoFocus
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls="search-results"
            aria-autocomplete="list"
            aria-activedescendant={active && domId(active)}
            aria-label={tx("Buscar en todo")}
            placeholder={tx("Buscar o crear una tarea")}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPicked(null);
              list.current?.scrollTo(0, 0);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "ArrowDown") move(at + 1);
              else if (e.key === "ArrowUp") move(at - 1);
              else if (e.key === "PageDown") move(Math.min(flat.length - 1, at + 6));
              else if (e.key === "PageUp") move(Math.max(0, at - 6));
              else if (e.key === "Enter") active?.run();
              else if (e.key === "Escape") onClose();
              else if (e.key !== "Tab") return;
              // Tab stays here: the results are reached with the arrows.
              e.preventDefault();
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-base text-fg placeholder:text-faint md:h-12 md:text-sm"
          />
          <button onClick={onClose} className="-mr-2 h-11 px-2 text-sm hover:text-fg md:hidden">
            {tx("Cancelar")}
          </button>
        </div>
        <div ref={list} id="search-results" role="listbox" aria-label={tx("Resultados")} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {shown.map((g) =>
            g.items.length ? (
              <div key={g.name} role="group" aria-label={g.name} className="mb-1.5">
                <div aria-hidden className="px-2.5 pt-2 pb-1 text-xs text-faint">
                  {g.name}
                </div>
                {g.items.map((e) => (
                  <div
                    key={e.id}
                    id={domId(e)}
                    role="option"
                    aria-selected={e === active}
                    onMouseDown={(ev) => ev.preventDefault()}
                    onMouseMove={() => e !== active && setPicked(e.id)}
                    onClick={e.run}
                    className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 md:min-h-9 ${e === active ? "bg-active" : ""}`}
                  >
                    <span className="shrink-0 text-muted">
                      <e.icon size={17} />
                    </span>
                    <span className={`min-w-0 flex-1 truncate text-sm ${e.old ? "text-muted" : ""}`}>{e.title}</span>
                    {e.sub && <span className="max-w-[45%] shrink-0 truncate text-xs text-muted">{e.sub}</span>}
                  </div>
                ))}
              </div>
            ) : null,
          )}
          {!flat.length && <p className="px-3 py-8 text-center text-sm text-muted">{tx("Sin resultados")}</p>}
        </div>
      </div>
    </div>
  );
}

/** Everything that can be found, with its text ready to compare. */
function useEntries(onClose: () => void, openTask: (t: Item<"task">) => void) {
  const today = useToday();
  const dark = useDark();
  const theme = useTheme();
  const rail = useRail();
  const tasks = useItems("task");
  const projects = useItems("project");
  const habits = useItems("habit");
  const goals = useItems("goal");
  const learning = useItems("learn");
  const wins = useItems("win");
  const countdowns = useItems("countdown");
  const subs = useItems("sub");
  const wishes = useItems("wish");
  const content = useItems("content");
  const routines = useItems("routine");
  const workouts = useItems("workout");
  const { list: exercises } = useExercises();
  const training = !!useDraft();
  const portfolio = usePortfolio();
  // The same window the reminders already keep loaded.
  const events = useEvents(today, addDays(today, 14));

  return useMemo(() => {
    const out: Entry[] = [];
    const to = (path: string) => () => {
      go(path);
      onClose();
    };
    const theming = (t: "system" | "light" | "dark") => () => {
      setTheme(t);
      onClose();
    };
    const add = (group: string, icon: Entry["icon"], id: string, title: string, run: () => void, x: Pick<Entry, "sub" | "also" | "old"> = {}) =>
      out.push({ group, icon, id, title, run, ...x });

    add(tx("Acciones rápidas"), FitnessIcon, "a:workout", training ? tx("Continuar entreno") : tx("Empezar entreno"), to(training ? "/fitness/entreno" : "/fitness"), { also: "iniciar entrenar workout gym" });
    add(tx("Acciones rápidas"), dark ? SunIcon : MoonIcon, "a:theme", dark ? tx("Cambiar a modo claro") : tx("Cambiar a modo oscuro"), theming(dark ? "light" : "dark"), { also: "tema apariencia oscuro claro" });
    if (theme !== "system") add(tx("Acciones rápidas"), SettingsIcon, "a:system", tx("Usar el tema del sistema"), theming("system"), { also: "automatico apariencia" });
    if (wide.matches) {
      const run = () => {
        toggleSidebar();
        onClose();
      };
      add(tx("Acciones rápidas"), SidebarIcon, "a:sidebar", rail ? tx("Expandir barra lateral") : tx("Comprimir barra lateral"), run, { also: "menu lateral sidebar iconos" });
    }

    for (const s of NAV.flatMap((g) => g.items)) add(tx("Secciones"), s.icon, `s:${s.path}`, s.label, to(`/${s.path}`));
    add(tx("Secciones"), SettingsIcon, "s:ajustes", tx("Ajustes"), to("/ajustes"), { also: "configuracion notificaciones calendario contrasena respaldo tema color acento apariencia" });

    const project = new Map(projects.map((p) => [p.id, p.name]));
    for (const t of tasks) {
      const place = t.project && project.get(t.project);
      add(tx("Tareas"), TasksIcon, t.id, t.title, () => openTask(t), { sub: t.done ? tx("Hecha") : t.due ? relDate(t.due) : place, also: `${place ?? ""} ${t.notes ?? ""}`, old: !!t.done });
    }
    for (const p of projects) add(tx("Proyectos"), TasksIcon, `p:${p.id}`, p.name, to(`/tareas/${p.id}`), { sub: p.archived ? tx("Archivado") : undefined, old: p.archived });
    for (const h of habits) add(tx("Hábitos"), HabitsIcon, h.id, h.name, to(`/habitos/${h.id}`), { sub: h.archived ? tx("Archivado") : undefined, old: h.archived });
    for (const g of goals) add(tx("Metas"), GoalsIcon, g.id, g.name, to(`/metas/${g.id}`), { sub: g.done ? tx("Lograda") : g.due && shortDate(g.due), also: g.why, old: !!g.done });
    for (const l of learning) add(tx("Aprendizaje"), LearnIcon, l.id, l.title, to("/aprendizaje"), { sub: tr(l.type)[0].toUpperCase() + tr(l.type).slice(1), also: `${l.type} ${tr(l.type)} ${l.notes ?? ""}`, old: l.status === "done" });
    for (const e of events) add(tx("Calendario"), PlannerIcon, `e:${e.id}:${+e.start}`, e.title, to("/planner"), { sub: `${relDate(ymd(e.start))}${e.allDay ? "" : ` ${hhmm(e.start)}`}`, also: e.location ?? "" });
    for (const p of portfolio?.positions ?? []) {
      const kind = { crypto: "Crypto", stock: tx("Acción"), perp: tx("Perpetuo") }[p.kind];
      add(tx("Portafolio"), FinanceIcon, `f:${p.id}`, p.symbol, to("/finanzas"), { sub: p.status === "open" ? kind : tx("Cerrada"), also: kind, old: p.status !== "open" });
    }
    for (const r of routines) add(tx("Rutinas"), FitnessIcon, r.id, r.name, to(`/fitness/rutina/${r.id}`), { also: tx("rutina") });
    for (const w of workouts.toSorted((a, b) => b.day.localeCompare(a.day))) add(tx("Entrenos"), FitnessIcon, w.id, w.name, to(`/fitness/historial/${w.id}`), { sub: shortDate(w.day), also: w.note });
    for (const e of exercises) add(tx("Ejercicios"), FitnessIcon, `x:${e.id}`, e.name, to(`/fitness/ejercicio/${e.id}`), { sub: tr(e.muscle)[0].toUpperCase() + tr(e.muscle).slice(1), also: `${e.muscle} ${tr(e.muscle)} ${e.aliases.join(" ")}` });
    for (const c of countdowns) {
      const next = nextOf(c, today);
      add(tx("Cuentas regresivas"), CountdownIcon, c.id, c.title, to("/cuentas"), { sub: next ? inDays(daysBetween(today, next)) : tx("Ya pasó"), old: !next });
    }
    for (const s of subs) add(tx("Suscripciones"), SubsIcon, s.id, s.name, to("/suscripciones"), { sub: s.canceled ? tx("Cancelada") : relDate(chargeFrom(s, today)), also: s.notes, old: !!s.canceled });
    for (const w of wishes) add(tx("Lista de deseos"), WishesIcon, w.id, w.name, to("/deseos"), { sub: w.bought ? tx("Comprado") : undefined, also: w.notes, old: !!w.bought });
    for (const c of content) add(tx("Contenido"), ContentIcon, c.id, c.title || tx("Sin título"), to(`/contenido/${c.id}`), { sub: STAGES.find((s) => s.value === c.stage)?.label, also: c.notes, old: c.stage === "post" });
    for (const w of wins) add(tx("Logros"), WinsIcon, w.id, w.title, to("/logros"), { sub: shortDate(w.date), also: w.note });

    return out.map((entry) => ({ entry, group: entry.group, title: plain(entry.title), rest: plain(entry.also ?? "") }));
  }, [today, dark, theme, rail, training, tasks, projects, habits, goals, learning, wins, countdowns, subs, wishes, content, routines, workouts, exercises, portfolio, events, onClose, openTask]);
}
