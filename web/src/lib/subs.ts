import { addDays } from "./dates";
import type { Sub } from "./os";
import { addMonths, everyOf } from "./repeat";

const period = (s: Pick<Sub, "every">) => everyOf(s.every) ?? ([1, "m"] as const);

/** First charge on or after a day. Counted from the original date, so one on the 31st comes back to it after a short month. */
export function chargeFrom(s: Pick<Sub, "date" | "every">, from: string) {
  const [n, unit] = period(s);
  for (let k = 0; ; k++) {
    const d = unit === "w" || unit === "d" ? addDays(s.date, n * k * (unit === "w" ? 7 : 1)) : addMonths(s.date, n * k * (unit === "y" ? 12 : 1));
    if (d >= from) return d;
  }
}

/** Still free: the first charge hasn't come. */
export const inTrial = (s: Sub, today: string) => !!s.trial && s.date > today;

/** What it costs in an average month. */
export function perMonth(s: Pick<Sub, "amount" | "every">) {
  const [n, unit] = period(s);
  return (s.amount * { d: 365 / 12, w: 52 / 12, m: 1, y: 1 / 12 }[unit]) / n;
}
