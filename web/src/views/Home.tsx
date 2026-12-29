import type { ComponentType } from "react";
import { Garden } from "@/components/Garden";
import { Agenda } from "@/components/home/Agenda";
import { inDays, upcoming } from "@/components/home/data";
import { Focus } from "@/components/home/Focus";
import { CountdownsNext, GoalsNext, Months } from "@/components/home/Overview";
import { HabitsToday, Money, Mood } from "@/components/home/Today";
import { CountdownIcon, GoalsIcon, HabitsIcon, PlannerIcon } from "@/components/icons";
import { Link } from "@/components/kit";
import { useCalendars } from "@/lib/calendar";
import { daysBetween } from "@/lib/dates";
import { locale, tx } from "@/lib/i18n";
import { useNow, useToday } from "@/lib/now";
import { useItem, useItems, useSync } from "@/lib/store";

export function Home() {
  const today = useToday();
  const loading = useSync() === "loading";
  const habits = useItems("habit").some((h) => !h.archived);
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Garden className="h-[150px] md:h-[220px]" />
      <Greeting today={today} />
      <div className="mt-5 grid gap-6 md:mt-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-8">
        <div className="space-y-6">
          <Focus today={today} />
          <Agenda today={today} />
        </div>
        <div className="space-y-6">
          {habits && <HabitsToday today={today} />}
          {!loading && <FirstSteps />}
          <Money today={today} />
          <Mood today={today} />
        </div>
      </div>
      <div className="mt-8 space-y-8 empty:hidden">
        <Months today={today} />
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
          <GoalsNext today={today} />
          <CountdownsNext today={today} />
        </div>
      </div>
    </div>
  );
}

function Greeting({ today }: { today: string }) {
  const now = new Date(useNow());
  const name = useItem("prefs", "prefs")?.name ?? "Fabian";
  const next = upcoming(useItems("countdown"), today)[0];
  const hour = now.getHours();
  const hello = hour >= 5 && hour < 12 ? tx("Buenos días") : hour >= 12 && hour < 19 ? tx("Buenas tardes") : tx("Buenas noches");
  const date = now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const left = daysBetween(today, `${today.slice(0, 4)}-12-31`);
  return (
    <header className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-1 md:mt-6">
      <div>
        <h1 className="text-2xl font-medium tracking-tight">
          {hello}, {name}
        </h1>
        <p className="mt-1 text-sm text-muted">{date[0].toUpperCase() + date.slice(1)}</p>
      </div>
      <p className="text-xs text-muted">
        {left === 0 ? tx("Último día del año") : tx("{0} del año", left === 1 ? tx("Queda 1 día") : tx("Quedan {0} días", left))}
        {next && `. ${next.title}, ${inDays(next.left)}`}
      </p>
    </header>
  );
}

/** What a new account can do first. Each step leaves once it is done, and all of them once the app is in use. */
function FirstSteps() {
  const habits = useItems("habit").length;
  const goals = useItems("goal").length;
  const countdowns = useItems("countdown").length;
  const calendars = useCalendars();
  if (habits && (goals || calendars?.length)) return null;
  const steps: [boolean, string, string, string, ComponentType<{ size?: number }>][] = [
    [!habits, "/habitos", tx("Crea tu primer hábito"), tx("Será una planta del jardín y crecerá con tu racha."), HabitsIcon],
    [!calendars?.length, "/ajustes", tx("Conecta Google Calendar"), tx("Tus eventos aparecerán junto a tus tareas."), PlannerIcon],
    [!goals, "/metas", tx("Define una meta"), tx("Con fecha, para ver si vas a tiempo."), GoalsIcon],
    [!countdowns, "/cuentas", tx("Agrega una fecha importante"), tx("Un viaje, un lanzamiento, un cumpleaños."), CountdownIcon],
  ];
  return (
    <section aria-label={tx("Primeros pasos")}>
      <h2 className="mb-2 text-sm font-medium">{tx("Primeros pasos")}</h2>
      <ul className="divide-y divide-line border-y border-line">
        {steps.map(
          ([show, to, title, why, Icon]) =>
            show && (
              <li key={to}>
                <Link to={to} className="flex items-center gap-3.5 py-3 hover:bg-hover">
                  <span className="text-muted">
                    <Icon size={20} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm">{title}</span>
                    <span className="block text-xs text-muted">{why}</span>
                  </span>
                </Link>
              </li>
            ),
        )}
      </ul>
    </section>
  );
}
