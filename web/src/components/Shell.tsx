import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useLocked } from "@/lib/api";
import { daysBetween, yearProgress, ymd } from "@/lib/dates";
import { useNow } from "@/lib/now";
import { useReminders } from "@/lib/reminders";
import { useRoute } from "@/lib/route";
import { toggleSidebar, useRail, wide } from "@/lib/sidebar";
import { useSync } from "@/lib/store";
import { useMainBoard } from "@/lib/tasks";
import { setTheme, useDark } from "@/lib/theme";
import { Planner } from "@/views/Planner";
import { Content } from "@/views/Content";
import { Countdowns } from "@/views/Countdowns";
import { Finance } from "@/views/Finance";
import { Fitness } from "@/views/Fitness";
import { Goals } from "@/views/Goals";
import { Habits } from "@/views/Habits";
import { Home } from "@/views/Home";
import { Learning } from "@/views/Learning";
import { NewsPage } from "@/views/NewsPage";
import { Pixels } from "@/views/Pixels";
import { Settings } from "@/views/Settings";
import { Subs } from "@/views/Subs";
import { Tasks } from "@/views/Tasks";
import { Wins } from "@/views/Wins";
import { Wishes } from "@/views/Wishes";
import {
  ContentIcon,
  CountdownIcon,
  FinanceIcon,
  FitnessIcon,
  GoalsIcon,
  HabitsIcon,
  HomeIcon,
  LearnIcon,
  Monogram,
  MoonIcon,
  MoreIcon,
  NewsIcon,
  PixelsIcon,
  PlannerIcon,
  SearchIcon,
  SettingsIcon,
  SidebarIcon,
  SubsIcon,
  SunIcon,
  TasksIcon,
  WinsIcon,
  WishesIcon,
} from "./icons";
import { Link, Progress } from "./kit";
import { Login } from "./Login";
import { Search } from "./Search";
import { Toasts } from "./Toast";
import { tx } from "@/lib/i18n";

type Section = { path: string; label: string; icon: ComponentType<{ size?: number }>; view: ComponentType };

/** Every section of the app; the sidebar, the phone menu and the search all read this list. */
export const NAV: { group: string; items: Section[] }[] = [
  {
    group: tx("Hoy"),
    items: [
      { path: "", label: tx("Inicio"), icon: HomeIcon, view: Home },
      { path: "planner", label: "Planner", icon: PlannerIcon, view: Planner },
      { path: "tareas", label: tx("Tareas"), icon: TasksIcon, view: Tasks },
      { path: "habitos", label: tx("Hábitos"), icon: HabitsIcon, view: Habits },
    ],
  },
  {
    group: tx("Seguimiento"),
    items: [
      { path: "metas", label: tx("Metas"), icon: GoalsIcon, view: Goals },
      { path: "fitness", label: "Fitness", icon: FitnessIcon, view: Fitness },
      { path: "finanzas", label: tx("Finanzas"), icon: FinanceIcon, view: Finance },
      { path: "suscripciones", label: tx("Suscripciones"), icon: SubsIcon, view: Subs },
      { path: "deseos", label: tx("Lista de deseos"), icon: WishesIcon, view: Wishes },
      { path: "aprendizaje", label: tx("Aprendizaje"), icon: LearnIcon, view: Learning },
      { path: "contenido", label: tx("Contenido"), icon: ContentIcon, view: Content },
      { path: "news", label: "News", icon: NewsIcon, view: NewsPage },
    ],
  },
  {
    group: tx("Revisión"),
    items: [
      { path: "pixeles", label: tx("Año en píxeles"), icon: PixelsIcon, view: Pixels },
      { path: "logros", label: tx("Logros"), icon: WinsIcon, view: Wins },
      { path: "cuentas", label: tx("Cuentas regresivas"), icon: CountdownIcon, view: Countdowns },
    ],
  },
];
const SETTINGS: Section = { path: "ajustes", label: tx("Ajustes"), icon: SettingsIcon, view: Settings };
const ALL = [...NAV.flatMap((g) => g.items), SETTINGS];
const TABS = ["", "tareas", "habitos", "fitness"];

export function Shell() {
  const locked = useLocked();
  return locked ? <Login /> : <Main />;
}

function Main() {
  const [at = ""] = useRoute();
  const [searching, setSearching] = useState(false);
  // The phone menu belongs to the section it was opened in, so navigating closes it.
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const menu = menuAt === at;
  const section = ALL.find((s) => s.path === at) ?? ALL[0];
  const View = section.view;
  const rail = useRail();
  useReminders();
  useMainBoard();

  useEffect(() => {
    document.title = section.path ? `${section.label} · Personal OS` : "Personal OS";
  }, [section]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        setSearching((v) => !v);
      } else if (key === "b" && !e.shiftKey && !e.altKey && !e.repeat && wide.matches) {
        // In a field, Ctrl+B belongs to the text: on a Mac it moves the cursor back.
        if (!e.metaKey && (e.target as Element).closest?.("input, textarea")) return;
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <div className="flex h-dvh overflow-hidden">
      {/* The Mac app's window buttons take about 70px of the top left corner, so its rail is wider. */}
      <aside id="sidebar" className={`mac-inset hidden shrink-0 flex-col border-r border-line md:flex ${rail ? "w-16 in-[.mac-app]:w-19" : "w-56"}`}>
        <Brand rail={rail} />
        <nav aria-label={tx("Principal")} className={`min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 py-3 ${rail ? "[scrollbar-width:none]" : ""}`}>
          {NAV.map((g, i) => (
            <div key={g.group} role="group" aria-label={g.group}>
              {/* Same height in both states, so no icon moves up or down. */}
              <div aria-hidden className="mb-1 flex h-4 items-center text-xs whitespace-nowrap text-faint">
                {!rail ? <span className="px-2.5">{g.group}</span> : i > 0 && <span className="mx-auto w-5 border-t border-line-strong" />}
              </div>
              {g.items.map((s) => (
                <NavItem key={s.path} s={s} active={s === section} rail={rail} />
              ))}
            </div>
          ))}
        </nav>
        <div className="space-y-3 px-2.5 pb-4">
          <div className={rail ? "space-y-1" : "flex items-center gap-1"}>
            <div className="min-w-0 flex-1">
              <NavItem s={SETTINGS} active={section === SETTINGS} rail={rail} />
            </div>
            <SidebarButton rail={rail} />
          </div>
          <YearBar rail={rail} />
        </div>
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="top-bar drag pt-safe absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-4 md:px-6">
          {/* Equal sides keep the search in the center; on the phone it takes all the width. */}
          <div className="grid h-13 flex-1 grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,28rem)_minmax(0,1fr)]">
            <SyncState />
            <button
              onClick={() => setSearching(true)}
              className="glass flex h-9 w-full items-center gap-2 rounded-full md:col-start-2 px-3.5 text-sm text-muted hover:text-fg"
            >
              <SearchIcon size={16} />
              {tx("Buscar")}
              <kbd className="num ml-auto text-xs max-md:hidden">⌘K</kbd>
            </button>
            <ThemeButton />
          </div>
        </header>

        <main id="main" className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-(--bar) scroll-pb-(--tabs) px-4 pt-[calc(var(--bar)+1.25rem)] pb-[calc(var(--tabs)+1.5rem)] md:px-6 md:pb-10">
          <View key={section.path} />
        </main>
      </div>

      {menu && (
        <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setMenuAt(null)}>
          <div className="absolute inset-x-3 bottom-[calc(var(--tabs)+0.5rem)]">
            <nav aria-label={tx("Más secciones")} className="glass grid grid-cols-3 gap-1 rounded-3xl p-2 [--frost:20px] [--tint:72%]">
              {ALL.filter((s) => !TABS.includes(s.path)).map((s) => (
                <Link
                  key={s.path}
                  to={`/${s.path}`}
                  aria-current={s === section ? "page" : undefined}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl px-1 py-3 text-center text-xs ${s === section ? "bg-active text-fg" : "text-muted"}`}
                >
                  <s.icon size={22} />
                  {s.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}
      <TabBar section={section} menu={menu} onMenu={(open) => setMenuAt(open ? at : null)} />

      <Toasts />
      {searching && <Search onClose={() => setSearching(false)} />}
    </div>
  );
}

/** The phone's navigation: a pill of glass that floats over the page. */
function TabBar({ section, menu, onMenu }: { section: Section; menu: boolean; onMenu: (open: boolean) => void }) {
  const at = TABS.indexOf(section.path);
  const current = menu || at < 0 ? TABS.length : at;
  const item = (on: boolean) =>
    `relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium ${on ? "text-fg" : "text-muted"}`;
  return (
    // The strip around the pill lets touches through to the page.
    <nav id="tabs" aria-label={tx("Principal")} className="pointer-events-none fixed inset-x-0 bottom-0 z-40 h-(--tabs) px-3 md:hidden">
      <div className="glass pointer-events-auto mx-auto h-15.5 max-w-md rounded-full p-1 [--frost:14px] [--tint:58%]">
        <div className="relative flex h-full">
          <span aria-hidden className="lens absolute inset-y-0 left-0 w-1/5 rounded-full" style={{ transform: `translateX(${current * 100}%)` }} />
          {TABS.map((path, i) => {
            const s = ALL.find((x) => x.path === path)!;
            return (
              <Link key={path} to={`/${path}`} onClick={() => onMenu(false)} aria-current={i === current ? "page" : undefined} className={item(i === current)}>
                <s.icon size={23} />
                {s.label}
              </Link>
            );
          })}
          <button onClick={() => onMenu(!menu)} aria-expanded={menu} className={item(current === TABS.length)}>
            <MoreIcon size={23} />
            {tx("Más")}
          </button>
        </div>
      </div>
    </nav>
  );
}

function Brand({ rail }: { rail: boolean }) {
  return (
    <div className={`drag flex h-13 shrink-0 items-center gap-2.5 ${rail ? "justify-center" : "px-4"}`}>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-logo text-on-logo">
        <Monogram size={20} />
      </span>
      <span className={rail ? "sr-only" : "truncate text-[15px] font-semibold tracking-tight"}>Personal OS</span>
    </div>
  );
}

/**
 * The label of a control of the rail, beside it on hover and on keyboard focus. It is fixed to the window so the
 * scrolling nav doesn't clip it. The control carries its own accessible name; this is only what is seen.
 */
function Tip({ text, on, children }: { text: ReactNode; on: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const open = on && (hover || focus);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current!.getBoundingClientRect();
      const t = tip.current!;
      t.style.left = `${r.right + 10}px`;
      t.style.top = `${Math.max(4, Math.min(innerHeight - t.offsetHeight - 4, r.top + (r.height - t.offsetHeight) / 2))}px`;
    };
    const dismiss = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setHover(false);
      setFocus(false);
    };
    place();
    // Capture, to follow the nav when it scrolls to the focused item.
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    window.addEventListener("keydown", dismiss);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("keydown", dismiss);
    };
  }, [open, text]);

  return (
    <div
      ref={box}
      onPointerEnter={(e) => e.pointerType !== "touch" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={(e) => setFocus(e.target.matches(":focus-visible"))}
      onBlur={() => setFocus(false)}
    >
      {children}
      {open && (
        <div
          ref={tip}
          aria-hidden
          className="pointer-events-none fixed z-50 rounded-md border border-line-strong bg-surface-2 px-2 py-1 text-xs whitespace-nowrap text-fg shadow-[0_4px_12px_-4px_var(--glass-shadow)]"
        >
          {text}
        </div>
      )}
    </div>
  );
}

function NavItem({ s, active, rail }: { s: Section; active: boolean; rail: boolean }) {
  return (
    <Tip text={s.label} on={rail}>
      <Link
        to={`/${s.path}`}
        aria-current={active ? "page" : undefined}
        aria-label={rail ? s.label : undefined}
        className={`flex h-8 items-center gap-2.5 rounded-lg text-sm whitespace-nowrap ${rail ? "justify-center" : "px-2.5"} ${active ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
      >
        <s.icon size={17} />
        {!rail && s.label}
      </Link>
    </Tip>
  );
}

function SidebarButton({ rail }: { rail: boolean }) {
  const label = rail ? tx("Expandir barra lateral") : tx("Comprimir barra lateral");
  return (
    <Tip
      on={rail}
      text={
        <>
          {label} <kbd className="num ml-1 text-faint">⌘B</kbd>
        </>
      }
    >
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label={label}
        aria-expanded={!rail}
        aria-controls="sidebar"
        aria-keyshortcuts="Meta+B Control+B"
        title={rail ? undefined : `${label} (⌘B)`}
        className={`flex h-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg ${rail ? "w-full" : "w-8"}`}
      >
        <SidebarIcon size={17} />
      </button>
    </Tip>
  );
}

/** The year so far. Hovering shows the days left; a click keeps them there. On the rail both are in its tooltip. */
function YearBar({ rail }: { rail: boolean }) {
  const now = new Date(useNow());
  const [over, setOver] = useState(false);
  const [pinned, setPinned] = useState(false);
  const p = yearProgress(now);
  const year = now.getFullYear();
  const total = daysBetween(`${year}-01-01`, `${year + 1}-01-01`);
  const left = daysBetween(ymd(now), `${year}-12-31`);
  const pct = `${(p * 100).toFixed(1)}%`;
  const remaining = left === 0 ? tx("Último día del año") : left === 1 ? tx("Queda 1 día de {0}", total) : tx("Quedan {0} días de {1}", left, total);
  return (
    <Tip text={`${year}: ${remaining}`} on={rail}>
      <button
        type="button"
        aria-label={rail ? `${year}, ${pct}. ${remaining}` : undefined}
        aria-pressed={rail ? undefined : pinned}
        onClick={() => !rail && setPinned(!pinned)}
        onPointerEnter={() => setOver(true)}
        onPointerLeave={() => setOver(false)}
        className={`group block w-full rounded-lg py-1.5 ${rail ? "" : "px-2.5"}`}
      >
        <span className={`mb-1.5 flex text-faint group-hover:text-fg ${rail ? "justify-center text-[11px]" : "justify-between text-xs whitespace-nowrap"}`}>
          {!rail && (over || pinned ? <span className="tabular-nums">{remaining}</span> : <span className="num">{year}</span>)}
          <span className="num">{pct}</span>
        </span>
        <Progress value={p} />
      </button>
    </Tip>
  );
}

function SyncState() {
  const s = useSync();
  if (s !== "offline") return null;
  return <span className="truncate text-xs text-muted max-md:absolute max-md:inset-x-0 max-md:top-full max-md:text-center">{tx("Sin conexión. Se guarda aquí.")}</span>;
}

function ThemeButton() {
  const dark = useDark();
  const label = dark ? tx("Modo claro") : tx("Modo oscuro");
  return (
    <button
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={label}
      title={label}
      className="glass flex h-9 w-9 justify-self-end md:col-start-3 shrink-0 items-center justify-center rounded-full text-muted hover:text-fg"
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
