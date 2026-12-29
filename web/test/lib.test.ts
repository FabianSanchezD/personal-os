import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, daysBetween, startOfWeek, weekday } from "../src/lib/dates";
import type { Habit, Item } from "../src/lib/os";
import { listReminders } from "../src/lib/reminders";
import { nextDue, repeatText } from "../src/lib/repeat";
import { dayScore, streakOf } from "../src/lib/streak";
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
  const list = listReminders({ notify: { morning: "", habits: false } }, [], [habit({ created: addDays(iso(), -5) })], recent([-3, -2, -1]), [], Date.now());
  const titles = list.map((r) => [Math.round((r.at - Date.now()) / day), r.title]);
  // Done until yesterday: if today and tomorrow are missed, tomorrow warns once and the day after is the last chance.
  assert.deepEqual(titles.map((t) => t[1]), ["Don't miss twice", "Today, or the streak breaks"]);
  assert.ok(list.every((r) => r.at > Date.now()));
});

test("an event and its repetitions share a color id the server accepts", () => {
  const id = (s: string) => seriesOf({ id: s });
  assert.equal(id("1abc@google.com_2026-12-28T12:30"), "1abc");
  assert.equal(id("1abc@google.com_2026-12-29"), "1abc");
  assert.equal(id("1abc_R20261222T143000@google.com_2026-12-29T08:30"), "1abc");
  assert.match(id(`${"x".repeat(200)}{é}@outlook.com_2026-12-29T08:30`), /^[A-Za-z0-9:_-]{1,80}$/);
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
