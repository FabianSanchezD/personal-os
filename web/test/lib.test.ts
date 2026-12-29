import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, daysBetween, startOfWeek, weekday } from "../src/lib/dates";
import type { Habit, Item } from "../src/lib/os";
import { parseQuick } from "../src/lib/quickadd";
import { listReminders } from "../src/lib/reminders";
import { nextDue, repeatText } from "../src/lib/repeat";
import { dayScore, streakOf } from "../src/lib/streak";
import { chargeFrom, inTrial, perMonth } from "../src/lib/subs";
import { parseWish } from "../src/lib/wishes";
import { seriesOf, toLocal } from "../src/lib/calendar";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const habit = (h: Partial<Habit> = {}): Item<"habit"> => ({ id: "h", name: "Leer", color: "indigo", order: 1, days: ALL, target: 1, created: "2026-01-01", ...h });
/** "1101" from 2026-01-01: one character per day. */
const logs = (s: string, value = 1) => [
  { id: "h:2026", ...Object.fromEntries([...s].flatMap((c, i) => (c === "1" ? [[addDays("2026-01-01", i).slice(5), value]] : []))) } as unknown as Item<"hlog">,
];
const run = (s: string, h = habit()) => streakOf(h, logs(s), addDays("2026-01-01", s.length - 1));

test("dates", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(daysBetween("2026-03-01", "2026-04-01"), 31);
  assert.equal(weekday("2026-12-28"), 0);
  assert.equal(startOfWeek("2027-01-01"), "2026-12-28");
});

test("a streak survives one and two misses and ends on the third", () => {
  assert.equal(run("1111").count, 4);
  assert.equal(run("1110").count, 3, "today still pending");
  assert.equal(run("11101").count, 4);
  assert.equal(run("111001").count, 4);
  assert.equal(run("1110001").count, 1);
  assert.deepEqual([run("11100").misses, run("11100").atRisk], [1, false]);
  assert.deepEqual([run("111000").misses, run("111000").atRisk], [2, true]);
  assert.deepEqual([run("1110000").count, run("1110000").atRisk, run("1110000").best], [0, false, 3]);
});

test("only scheduled days can be missed", () => {
  // Jan 1st 2026 is a Thursday; scheduled Thursdays only.
  const h = habit({ days: [3] });
  assert.equal(run("1000000" + "1000000" + "0", h).count, 2);
  assert.equal(run("1000000" + "0000000" + "0000000" + "0", h).count, 1);
});

test("target, milestones and day score", () => {
  const h = habit({ target: 8 });
  assert.equal(streakOf(h, logs("111", 7), "2026-01-03").count, 0);
  assert.deepEqual(run("1111111").reached.map((r) => r.days), [3, 7]);
  assert.equal(run("1111111").reached[1].date, "2026-01-07");
  assert.equal(dayScore([habit()], logs("10"), "2026-01-02"), 0);
  assert.equal(dayScore([habit()], logs("10"), "2025-12-31"), null);
});

test("streaks cross the year", () => {
  const l = [{ id: "h:2025", "12-31": 1 }, { id: "h:2026", "01-01": 1 }] as unknown as Item<"hlog">[];
  assert.equal(streakOf(habit({ created: "2025-12-31" }), l, "2026-01-01").count, 2);
});

test("calendar times convert from their zone, also around daylight saving", () => {
  assert.equal(toLocal("2026-07-01T09:00", "America/New_York").toISOString(), "2026-07-01T13:00:00.000Z");
  assert.equal(toLocal("2026-12-01T09:00", "America/New_York").toISOString(), "2026-12-01T14:00:00.000Z");
  assert.equal(toLocal("2026-03-08T03:30", "America/New_York").toISOString(), "2026-03-08T07:30:00.000Z");
  assert.equal(toLocal("2026-05-01T10:00", "UTC").toISOString(), "2026-05-01T10:00:00.000Z");
});

test("reminders warn about the second and third miss", () => {
  const day = 86_400_000;
  const list = listReminders({ notify: { morning: "", habits: false } }, [], [habit({ created: addDays(iso(), -5) })], recent([-3, -2, -1]), [], [], Date.now());
  const titles = list.map((r) => [Math.round((r.at - Date.now()) / day), r.title]);
  // Done until yesterday: if today and tomorrow are missed, tomorrow warns once and the day after is the last chance.
  assert.deepEqual(titles.map((t) => t[1]), ["Don't miss twice", "Today, or the streak breaks"]);
  assert.ok(list.every((r) => r.at > Date.now()));
});

test("subscriptions charge on their day, also after a short month", () => {
  const end = { date: "2027-01-31", every: "monthly" } as const;
  assert.equal(chargeFrom(end, "2026-12-28"), "2027-01-31");
  assert.equal(chargeFrom(end, "2027-02-01"), "2027-02-28");
  assert.equal(chargeFrom(end, "2027-03-01"), "2027-03-31");
  assert.equal(chargeFrom({ date: "2027-01-01", every: "weekly" }, "2027-01-02"), "2027-01-08");
  assert.equal(chargeFrom({ date: "2026-01-19", every: "yearly" }, "2026-01-20"), "2027-01-19");
  assert.equal(perMonth({ amount: 120, every: "yearly" }), 10);
  assert.equal(perMonth({ amount: 30, every: "3m" }), 10);
});

test("a subscription warns before its charge, unless it is canceled", () => {
  const sub = { id: "s", name: "iCloud+", amount: 2.99, every: "yearly", date: addDays(iso(), 5) } as const;
  const list = (x: object) => listReminders({ notify: { morning: "" } }, [], [], [], [], [{ ...sub, ...x }], Date.now()).map((r) => r.body);
  assert.equal(list({}).length, 1);
  assert.match(list({})[0], /^Charged on .* · \$2\.99$/);
  assert.match(list({ trial: true })[0], /^Free trial ends on /);
  assert.deepEqual(list({ canceled: iso() }), []);
  assert.equal(inTrial({ ...sub, trial: true }, sub.date), false);
});

test("a wish reads its link and price from the text", () => {
  const url = "https://www.uniqlo.com/us/en/products/E465185-000/00?colorDisplayCode=39&sizeDisplayCode=003";
  assert.deepEqual(parseWish(`More AIRism shirts ${url} $19.90`), { name: "More AIRism shirts", url, price: 19.9 });
  assert.deepEqual(parseWish("Macbook Pro (2,499$)"), { name: "Macbook Pro", url: undefined, price: 2499 });
  assert.deepEqual(parseWish("iPhone 17"), { name: "iPhone 17", url: undefined, price: undefined });
  assert.equal(parseWish(url).name, "uniqlo.com");
  assert.equal(parseWish("  ").name, "");
});

test("an event and its repetitions share a color id the server accepts", () => {
  const id = (s: string) => seriesOf({ id: s });
  assert.equal(id("1abc@google.com_2026-12-28T12:30"), "1abc");
  assert.equal(id("1abc@google.com_2026-12-29"), "1abc");
  assert.equal(id("1abc_R20261222T143000@google.com_2026-12-29T08:30"), "1abc");
  assert.match(id(`${"x".repeat(200)}{é}@outlook.com_2026-12-29T08:30`), /^[A-Za-z0-9:_-]{1,80}$/);
});

test("quick add reads dates, priority and repetition in English and Spanish", () => {
  // Monday, December 28th 2026.
  const q = (s: string) => {
    const { title, due, time, priority, repeat } = parseQuick(s, "2026-12-28", []);
    return [title, due, time, priority, repeat];
  };
  const cases: [string, string, string?, string?, number?, string?][] = [
    ["Call mom next thursday p1", "Call mom", "2026-12-31", , 1],
    ["Call mom next tursday", "Call mom", "2026-12-31"],
    ["Pay rent tomorrow at 5pm p2", "Pay rent", "2026-12-29", "17:00", 2],
    ["Gym every monday, wed and fri", "Gym", "2026-12-28", , , "days:0,2,4"],
    ["Outreach every weekday at 6 p1", "Outreach", "2026-12-28", "18:00", 1, "weekdays"],
    ["Backup every 2 weeks", "Backup", "2026-12-28", , , "2w"],
    ["Water plants every other day", "Water plants", "2026-12-28", , , "2d"],
    ["Review weekly", "Review", "2026-12-28", , , "weekly"],
    ["Review weekly p3", "Review", "2026-12-28", , 3, "weekly"],
    ["Weekly report friday", "Weekly report", "2027-01-01"],
    ["IVA every 14th", "IVA", "2027-01-14", , , "monthly"],
    ["IVA every month on the 14th", "IVA", "2027-01-14", , , "monthly"],
    ["Taxes every year on March 15", "Taxes", "2027-03-15", , , "yearly"],
    ["Trip Sep 8, 2027", "Trip", "2027-09-08"],
    ["Dentist in 3 days", "Dentist", "2026-12-31"],
    ["Plan next week p4", "Plan", "2027-01-04", , 4],
    ["Review today's notes", "Review today's notes"],
    ["Buy sun cream", "Buy sun cream"],
    ["Pagar la renta el próximo jueves p1", "Pagar la renta", "2026-12-31", , 1],
    ["Gym cada lunes y miércoles a las 5", "Gym", "2026-12-28", "17:00", , "days:0,2"],
    ["Regar cada 3 días", "Regar", "2026-12-28", , , "3d"],
    ["IVA cada mes el 14", "IVA", "2027-01-14", , , "monthly"],
    ["Cumpleaños cada año el 4 de enero", "Cumpleaños", "2027-01-04", , , "yearly"],
    ["RIDIVI 4 enero", "RIDIVI", "2027-01-04"],
    ["Llamar pasado mañana", "Llamar", "2026-12-30"],
  ];
  for (const [text, ...want] of cases) assert.deepEqual(q(text), [...want, ...Array(5 - want.length)], text);
});

test("repetitions move to the right day", () => {
  assert.equal(nextDue("2026-12-28", "days:0,2,4"), "2026-12-30");
  assert.equal(nextDue("2027-01-01", "days:0,2,4"), "2027-01-04");
  assert.equal(nextDue("2026-12-28", "days:0"), "2027-01-04");
  assert.equal(nextDue("2027-01-01", "weekdays"), "2027-01-04");
  assert.equal(nextDue("2026-12-28", "2w"), "2027-01-11");
  assert.equal(nextDue("2027-01-31", "monthly"), "2027-02-28");
  assert.equal(nextDue("2028-02-29", "yearly"), "2029-02-28");
  assert.deepEqual([repeatText("days:0,2"), repeatText("3m")], ["Every Mon, Wed", "Every 3 months"]);
});

const iso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
function recent(offsets: number[]) {
  const years = new Map<string, Record<string, unknown>>();
  for (const n of offsets) {
    const d = addDays(iso(), n);
    const id = `h:${d.slice(0, 4)}`;
    years.set(id, { ...years.get(id), id, [d.slice(5)]: 1 });
  }
  return [...years.values()] as unknown as Item<"hlog">[];
}
