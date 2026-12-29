import { useEffect, useState, type ComponentType } from "react";
import { useLocked } from "@/lib/api";
import { daysBetween, yearProgress, ymd } from "@/lib/dates";
import { useNow } from "@/lib/now";
import { useReminders } from "@/lib/reminders";
import { useRoute } from "@/lib/route";
import { useSync } from "@/lib/store";
import { useMainBoard } from "@/lib/tasks";
import { setTheme, useDark } from "@/lib/theme";
import { Planner } from "@/views/Planner";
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
  useReminders();
  useMainBoard();

  useEffect(() => {
    document.title = section.path ? `${section.label} · Personal OS` : "Personal OS";
  }, [section]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching((v) => !v);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="mac-inset hidden w-56 shrink-0 flex-col border-r border-line md:flex">
        <Brand />
        <nav aria-label={tx("Principal")} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 py-3">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="mb-1 px-2.5 text-xs text-faint">{g.group}</div>
              {g.items.map((s) => (
                <NavItem key={s.path} s={s} active={s === section} />
              ))}
            </div>
          ))}
        </nav>
        <div className="space-y-3 px-2.5 pb-4">
          <NavItem s={SETTINGS} active={section === SETTINGS} />
          <YearBar />
        </div>
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="top-bar drag pt-safe absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-4 md:px-6">
          {/* Equal sides keep the search in the center. */}
          <div className="grid h-13 flex-1 grid-cols-[2.25rem_minmax(0,1fr)_2.25rem] items-center gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,28rem)_minmax(0,1fr)]">
            <SyncState />
            <button
              onClick={() => setSearching(true)}
              className="glass col-start-2 flex h-9 w-full items-center gap-2 rounded-full px-3.5 text-sm text-muted hover:text-fg"
            >
              <SearchIcon size={16} />
              {tx("Buscar")}
              <kbd className="num ml-auto text-xs max-md:hidden">⌘K</kbd>
            </button>
            <ThemeButton />
          </div>
        </header>

        <main id="main" className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-(--bar) px-4 pt-[calc(var(--bar)+1.25rem)] pb-28 md:px-6 md:pb-10">
          <View key={section.path} />
        </main>
      </div>

      {menu && (
        <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setMenuAt(null)}>
          <nav
            aria-label={tx("Más secciones")}
            className="absolute inset-x-0 bottom-0 grid grid-cols-3 gap-1 rounded-t-2xl border-t border-line-strong bg-surface p-3 pb-[calc(4.75rem+env(safe-area-inset-bottom))]"
          >
            {ALL.filter((s) => !TABS.includes(s.path)).map((s) => (
              <Link
                key={s.path}
                to={`/${s.path}`}
                className={`flex flex-col items-center gap-1.5 rounded-xl px-1 py-3 text-center text-xs ${s === section ? "bg-active text-fg" : "text-muted"}`}
              >
                <s.icon size={22} />
                {s.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
      <nav aria-label={tx("Principal")} className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface md:hidden">
        <div className="flex h-15">
          {TABS.map((path) => {
            const s = ALL.find((x) => x.path === path)!;
            return (
              <Link
                key={path}
                to={`/${path}`}
                aria-current={s === section && !menu ? "page" : undefined}
                className={`flex flex-1 flex-col items-center justify-center gap-1 text-[11px] ${s === section && !menu ? "text-fg" : "text-faint"}`}
              >
                <s.icon size={22} />
                {s.label}
              </Link>
            );
          })}
          <button
            onClick={() => setMenuAt(menu ? null : at)}
            aria-expanded={menu}
            className={`flex flex-1 flex-col items-center justify-center gap-1 text-[11px] ${menu || !TABS.includes(section.path) ? "text-fg" : "text-faint"}`}
          >
            <MoreIcon size={22} />
            {tx("Más")}
          </button>
        </div>
      </nav>

      <Toasts />
      {searching && <Search onClose={() => setSearching(false)} />}
    </div>
  );
}

function Brand() {
  return (
    <div className="drag flex h-13 shrink-0 items-center gap-2.5 px-4">
      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#4a3fe6] text-white">
        <Monogram size={20} />
      </span>
      <span className="truncate text-[15px] font-semibold tracking-tight">Personal OS</span>
    </div>
  );
}

function NavItem({ s, active }: { s: Section; active: boolean }) {
  return (
    <Link
      to={`/${s.path}`}
      aria-current={active ? "page" : undefined}
      className={`flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm ${active ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
    >
      <s.icon size={17} />
      {s.label}
    </Link>
  );
}

/** The year so far. Hovering shows the days left; a click keeps them there. */
function YearBar() {
  const now = new Date(useNow());
  const [over, setOver] = useState(false);
  const [pinned, setPinned] = useState(false);
  const p = yearProgress(now);
  const year = now.getFullYear();
  const total = daysBetween(`${year}-01-01`, `${year + 1}-01-01`);
  const left = daysBetween(ymd(now), `${year}-12-31`);
  return (
    <button
      type="button"
      aria-pressed={pinned}
      onClick={() => setPinned(!pinned)}
      onPointerEnter={() => setOver(true)}
      onPointerLeave={() => setOver(false)}
      className="group block w-full rounded-lg px-2.5 py-1.5"
    >
      <span className="mb-1.5 flex justify-between text-xs whitespace-nowrap text-faint group-hover:text-fg">
        {over || pinned ? (
          <span className="tabular-nums">{left === 0 ? tx("Último día del año") : left === 1 ? tx("Queda 1 día de {0}", total) : tx("Quedan {0} días de {1}", left, total)}</span>
        ) : (
          <span className="num">{year}</span>
        )}
        <span className="num">{(p * 100).toFixed(1)}%</span>
      </span>
      <Progress value={p} />
    </button>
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
      className="glass col-start-3 flex h-9 w-9 justify-self-end shrink-0 items-center justify-center rounded-full text-muted hover:text-fg"
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
