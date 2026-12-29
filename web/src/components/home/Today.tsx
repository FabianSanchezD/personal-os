import { useHabits } from "@/components/Garden";
import { Mark } from "@/components/habits/controls";
import { atStake, goalOf, useLate, valuesOf } from "@/components/habits/data";
import { Saver } from "@/components/habits/Saver";
import { EyeIcon, EyeOffIcon, FlameIcon } from "@/components/icons";
import { Card, Link } from "@/components/kit";
import { fmtSigned, fmtUsd, tone } from "@/components/ui";
import { netWorth, usePortfolio } from "@/lib/portfolio";
import { toggleMoney, useMoneyHidden } from "@/lib/privacy";
import { colorVar } from "@/lib/os";
import { upsert, useItem, useItems } from "@/lib/store";
import { pnlSummary } from "./data";
import { Sparkline } from "./parts";
import { tx } from "@/lib/i18n";

export function HabitsToday({ today }: { today: string }) {
  const logs = useItems("hlog");
  const list = useHabits().filter((x) => x.streak.dueToday || x.streak.doneToday);
  const done = list.filter((x) => x.streak.doneToday).length;
  const late = useLate();
  return (
    <Card
      title={tx("Hábitos de hoy")}
      action={
        <Link to="/habitos" className="-m-2 rounded-md tabular-nums p-2 hover:text-fg pointer-coarse:-my-3.5 pointer-coarse:py-3.5">
          {done} {tx("de")} {list.length}
        </Link>
      }
    >
      <Saver className="mb-3" />
      {!list.length && <p className="text-sm text-muted">{tx("Hoy no toca ningún hábito.")}</p>}
      <ul className="-my-1.5">
        {list.map(({ habit: h, streak: s }) => {
          const values = valuesOf(logs, h.id);
          const value = values.get(today) ?? 0;
          const danger = late && s.atRisk;
          return (
            <li key={h.id} className="flex min-h-11 items-center gap-1.5">
              <span className="-ml-2">
                <Mark h={h} values={values} today={today} />
              </span>
              <Link to={`/habitos/${h.id}`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
                <span className={`block truncate text-sm ${s.doneToday ? "text-muted" : ""}`}>{h.name}</span>
                {danger ? (
                  <span className="block text-xs text-down">{atStake(s.count)}</span>
                ) : (
                  goalOf(h) > 1 &&
                  !s.doneToday && (
                    <span className="block text-xs text-muted">
                      <span className="num">{value}</span> {tx("de")} <span className="num">{h.target}</span> {h.unit}
                    </span>
                  )
                )}
              </Link>
              {s.count > 0 && (
                <span className={`num flex shrink-0 items-center gap-1 text-xs ${danger ? "text-down" : s.doneToday ? "" : "text-muted"}`} style={{ color: s.doneToday ? colorVar(h.color) : undefined }} aria-label={tx("Racha de {0} días", s.count)}>
                  <FlameIcon size={14} />
                  {s.count}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function Money({ today }: { today: string }) {
  const data = usePortfolio();
  const hidden = useMoneyHidden();
  const eye = hidden ? tx("Mostrar montos") : tx("Ocultar montos");
  if (!data) return null;
  const worth = netWorth(data);
  const pnl = pnlSummary(data, today);
  const empty = !worth && !data.positions.length;
  return (
    <Card
      title={tx("Portafolio")}
      action={
        <Link to="/finanzas" className="-m-2 rounded-md p-2 hover:text-fg pointer-coarse:-my-3.5 pointer-coarse:py-3.5">
          {empty ? tx("Agregar posiciones") : tx("Finanzas")}
        </Link>
      }
    >
      {empty ? (
        <p className="text-sm text-muted">{tx("Tu patrimonio y tu PnL del día aparecen aquí cuando registres una posición o efectivo.")}</p>
      ) : (
        <>
          <div className="flex items-center gap-1">
            <span className="text-2xl font-medium tracking-tight tabular-nums">{fmtUsd(worth)}</span>
            <button onClick={toggleMoney} aria-label={eye} title={eye} className="flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg pointer-coarse:-my-1.5 pointer-coarse:h-11 pointer-coarse:w-11">
              {hidden ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
            </button>
          </div>
          <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {pnl.today !== null && (
              <div className="flex gap-1.5">
                <dt>{tx("Hoy")}</dt>
                <dd className={`num ${tone(pnl.today)}`}>{fmtSigned(pnl.today)}</dd>
              </div>
            )}
            <div className="flex gap-1.5">
              <dt>{tx("PnL total")}</dt>
              <dd className={`num ${tone(pnl.total)}`}>{fmtSigned(pnl.total)}</dd>
            </div>
          </dl>
          {pnl.points.length > 1 && (
            <div className="mt-3">
              <Sparkline values={pnl.points} label={tx("PnL de los últimos 30 días")} />
              <p className="mt-1 text-xs text-faint">{tx("PnL, últimos 30 días")}</p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

const MOODS = [tx("Difícil"), tx("Bajo"), "Normal", tx("Bueno"), tx("Excelente")];

export function Mood({ today }: { today: string }) {
  const mood = useItem("day", today)?.mood;
  return (
    <section aria-label={tx("Ánimo")} className="px-1">
      <h2 className="mb-2 text-sm font-medium">{tx("¿Cómo va el día?")}</h2>
      <div className="grid grid-cols-5 gap-1" role="group" aria-label={tx("Ánimo de hoy")}>
        {MOODS.map((label, i) => {
          const on = mood === i + 1;
          return (
            <button
              key={label}
              onClick={() => upsert("day", today, { mood: on ? null : i + 1 })}
              aria-pressed={on}
              className={`flex h-16 flex-col items-center justify-center gap-2 rounded-lg text-xs ${on ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
            >
              {/* The same dots as the artwork: the better the day, the fuller. */}
              <svg width="20" height="20" viewBox="0 0 20 20" fill={on ? "var(--accent)" : "currentColor"} aria-hidden>
                {ORDER.map((n, k) => (
                  <rect key={k} x={(k % 5) * 4} y={Math.floor(k / 5) * 4} width="3" height="3" opacity={n < (i + 1) * 5 ? 1 : 0.18} />
                ))}
              </svg>
              {label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
// Order in which the 25 dots fill, from the bottom up.
const ORDER = Array.from({ length: 25 }, (_, k) => (4 - Math.floor(k / 5)) * 5 + (k % 5));
