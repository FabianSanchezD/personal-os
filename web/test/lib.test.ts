import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, daysBetween, startOfWeek, weekday } from "../src/lib/dates";
import { fmtChange, routineProgress } from "../src/lib/fitness";
import { inStage, parseContent, placeAt, platformOf } from "../src/lib/content";
import type { Habit, Item } from "../src/lib/os";
import { continueLine, parseMarkdown, plainText, toggleLines, toggleMark, titleFrom, type Edit } from "../src/lib/markdown";
import { unlinked } from "../src/lib/posts";
import { parseQuick } from "../src/lib/quickadd";
import { listReminders } from "../src/lib/reminders";
import { nextDue, repeatText } from "../src/lib/repeat";
import { dayScore, rescueOf, streakOf } from "../src/lib/streak";
import { chargeFrom, inTrial, perMonth } from "../src/lib/subs";
import { parseWish } from "../src/lib/wishes";
import { seriesOf, toLocal } from "../src/lib/calendar";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const habit = (h: Partial<Habit> = {}): Item<"habit"> => ({ id: "h", name: "Leer", color: "indigo", order: 1, days: ALL, target: 1, created: "2026-01-01", ...h });
/** "1101" from 2026-01-01: one character per day. */
const logs = (s: string, value = 1) => [
  { id: "h:2026", ...Object.fromEntries([...s].flatMap((c, i) => (c === "1" ? [[addDays("2026-01-01", i).slice(5), value]] : []))) } as unknown as Item<"hlog">,
];
const run = (s: string, h = habit()) => streakOf(h, logs(s), [], addDays("2026-01-01", s.length - 1));

test("dates", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(daysBetween("2026-03-01", "2026-04-01"), 31);
  assert.equal(weekday("2026-12-28"), 0);
  assert.equal(startOfWeek("2027-01-01"), "2026-12-28");
});

test("a missed day ends the streak, and today is still pending", () => {
  assert.equal(run("1111").count, 4);
  assert.deepEqual([run("1110").count, run("1110").atRisk], [3, true]);
  assert.deepEqual([run("11100").count, run("11100").best, run("11100").atRisk], [0, 3, false]);
  assert.equal(run("11101").count, 1);
});

test("the saver of the month covers one missed day, for every habit", () => {
  const saver = (day: string) => ({ id: day.slice(0, 7), day });
  const count = (s: string, savers: ReturnType<typeof saver>[]) => streakOf(habit(), logs(s), savers, addDays("2026-01-01", s.length - 1)).count;
  assert.equal(count("11101", [saver("2026-01-04")]), 4);
  assert.equal(count("111001", [saver("2026-01-04")]), 1, "a second miss still breaks it");
  const rescue = (s: string, savers: ReturnType<typeof saver>[] = []) => rescueOf([habit(), habit({ id: "x", archived: true })], logs(s), savers, addDays("2026-01-01", s.length - 1));
  assert.deepEqual(rescue("11100"), { day: "2026-01-04", habits: [{ id: "h", name: "Leer", count: 3 }] });
  assert.deepEqual(rescue("111011")?.habits[0].count, 5);
  assert.equal(rescue("11101111"), null, "too late");
  assert.equal(rescue("1110"), null, "nothing lost yet");
  assert.equal(rescue("111000"), null, "two misses in a row can't be saved");
  assert.equal(rescue("11100", [saver("2026-01-02")]), null, "already spent this month");
  assert.equal(rescue("11100", [{ id: "2025-12", day: "2025-12-20" }])?.day, "2026-01-04");
});

test("only scheduled days can be missed", () => {
  // Jan 1st 2026 is a Thursday; scheduled Thursdays only.
  const h = habit({ days: [3] });
  assert.equal(run("1000000" + "1000000" + "0", h).count, 2);
  assert.equal(run("1000000" + "0000000" + "0", h).count, 0);
});

test("target, milestones and day score", () => {
  const h = habit({ target: 8 });
  assert.equal(streakOf(h, logs("111", 7), [], "2026-01-03").count, 0);
  assert.deepEqual(run("1111111").reached.map((r) => r.days), [3, 7]);
  assert.equal(run("1111111").reached[1].date, "2026-01-07");
  assert.equal(dayScore([habit()], logs("10"), "2026-01-02"), 0);
  assert.equal(dayScore([habit()], logs("10"), "2025-12-31"), null);
});

test("streaks cross the year", () => {
  const l = [{ id: "h:2025", "12-31": 1 }, { id: "h:2026", "01-01": 1 }] as unknown as Item<"hlog">[];
  assert.equal(streakOf(habit({ created: "2025-12-31" }), l, [], "2026-01-01").count, 2);
});

test("calendar times convert from their zone, also around daylight saving", () => {
  assert.equal(toLocal("2026-07-01T09:00", "America/New_York").toISOString(), "2026-07-01T13:00:00.000Z");
  assert.equal(toLocal("2026-12-01T09:00", "America/New_York").toISOString(), "2026-12-01T14:00:00.000Z");
  assert.equal(toLocal("2026-03-08T03:30", "America/New_York").toISOString(), "2026-03-08T07:30:00.000Z");
  assert.equal(toLocal("2026-05-01T10:00", "UTC").toISOString(), "2026-05-01T10:00:00.000Z");
});

test("reminders warn on the day a streak would break and offer the saver on the next", () => {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const list = (savers: Item<"saver">[]) =>
    listReminders({ notify: { morning: "", habits: false } }, [], [habit({ created: addDays(iso(), -5) })], recent([-3, -2, -1]), savers, [], [], midnight).map((r) => r.title);
  assert.deepEqual(list([]), ["Today, or the streak breaks", "You lost a streak"]);
  assert.deepEqual(list([{ id: iso().slice(0, 7), day: addDays(iso(), -9) }]), ["Today, or the streak breaks"]);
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
  const list = (x: object) => listReminders({ notify: { morning: "" } }, [], [], [], [], [], [{ ...sub, ...x }], Date.now()).map((r) => r.body);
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

test("a routine's progress is the average of its exercises since the start", () => {
  const type = (ex: string) => (ex === "leg-raise" ? "body" : "weight");
  const base = (kg: number | undefined, reps: number) => ({ day: "2026-12-29", sets: [{ kg: 200, reps: 5, warmup: true }, { kg, reps }] });
  const plan = (withBase: boolean): Item<"routine"> => ({
    id: "r",
    name: "Legs",
    order: 1,
    exercises: [
      { ex: "squat", sets: 1, reps: "10", ...(withBase ? { base: base(60, 10) } : {}) },
      { ex: "leg-raise", sets: 1, reps: "20", ...(withBase ? { base: base(undefined, 20) } : {}) },
    ],
  });
  const did = (day: string, kg: number, reps?: number, routine = "r"): Item<"workout"> => ({
    id: day + routine,
    name: "Legs",
    routine,
    day,
    start: `${day}T15:00:00.000Z`,
    end: `${day}T16:00:00.000Z`,
    exercises: [{ ex: "squat", sets: [{ kg, reps: 10 }] }, ...(reps ? [{ ex: "leg-raise", sets: [{ reps }] }] : [])],
  });
  const near = (list: { v: number }[], want: number[]) => assert.deepEqual(list.map((p) => Math.round(p.v * 10) / 10), want);

  assert.equal(routineProgress(plan(true), [], type).change, undefined);
  // Out of order, from before the start and from another routine. The second one skips the leg raises.
  const list = [did("2027-01-12", 72), did("2027-01-05", 66, 22), did("2026-12-01", 100, 90), did("2027-01-13", 200, 90, "other")];
  const p = routineProgress(plan(true), list, type);
  near(p.points, [0, 10, 15]);
  assert.equal(fmtChange(p.change!), "+15%");
  assert.deepEqual(p.exercises[0].first, { kg: 60, reps: 10 });

  // Without starting numbers the first workout is the start.
  assert.equal(routineProgress(plan(false), [did("2027-01-05", 60, 20)], type).change, undefined);
  near(routineProgress(plan(false), [did("2027-01-12", 54, 20), did("2027-01-05", 60, 20)], type).points, [0, -5]);
  assert.equal(fmtChange(-0.01), "0%");
});

test("a content idea splits its link from the title", () => {
  assert.deepEqual(parseContent("How to keep up https://a.test/x?y=1 with AI"), { title: "How to keep up with AI", url: "https://a.test/x?y=1" });
  assert.deepEqual(parseContent("https://www.a.test/x"), { title: "a.test", url: "https://www.a.test/x" });
  assert.deepEqual(parseContent("From $0 to $100"), { title: "From $0 to $100", url: undefined });
  assert.equal(parseContent("  ").title, "");
});

test("the last piece published is first, even if its idea is older", () => {
  const post = { title: "x", stage: "post" as const, posted: "2026-12-31" };
  const list = [
    { ...post, id: "new-idea", created: "2026-12-30T10:00:00Z", moved: "2026-12-31T09:00:00Z" },
    { ...post, id: "old-idea", created: "2026-01-01T10:00:00Z", moved: "2026-12-31T18:00:00Z" },
    { ...post, id: "yesterday", posted: "2026-12-30", created: "2026-12-31T20:00:00Z" },
  ];
  assert.deepEqual(inStage(list, "post").map((c) => c.id), ["old-idea", "new-idea", "yesterday"]);
});

test("a piece shows its tag, and a post without one the site it is on", () => {
  const post = { title: "x", stage: "post" as const, created: "", postUrl: "https://mx.linkedin.com/posts/x" };
  assert.equal(platformOf(post)?.value, "linkedin");
  assert.equal(platformOf({ ...post, platform: "instagram" })?.value, "instagram");
  assert.equal(platformOf({ ...post, postUrl: "https://notlinkedin.com/x" }), undefined);
  // The link of an idea is only a reference.
  assert.equal(platformOf({ title: "x", stage: "idea", created: "", url: "https://www.instagram.com/p/x" }), undefined);
});

test("a post that a piece links to isn't shown twice", () => {
  const post = (id: string, url: string) => ({ id, url, platform: "instagram", title: "", publishedAt: "2026-12-30T12:00:00Z" });
  const posts = [post("a", "https://www.instagram.com/reel/AAA/"), post("b", "https://www.instagram.com/reel/BBB/")];
  const piece = { title: "x", stage: "post" as const, created: "", postUrl: "https://instagram.com/p/AAA?igsh=1" };
  assert.deepEqual(unlinked(posts, [piece]).map((p) => p.id), ["b"]);
  assert.deepEqual(unlinked(posts, [{ ...piece, stage: "script" }]).map((p) => p.id), ["a", "b"]);
});

test("a dragged piece stays where it was dropped, and new ones go on top", () => {
  const idea = (id: string, created: string, order?: number) => ({ id, title: id, stage: "idea" as const, created, order });
  const list = [idea("a", "2026-12-30T10:00:03Z"), idea("b", "2026-12-30T10:00:02Z"), idea("c", "2026-12-30T10:00:01Z")];
  const ids = (l: typeof list) => inStage(l, "idea").map((c) => c.id).join("");
  const drop = (l: typeof list, id: string, index: number) => {
    const orders = new Map(placeAt(inStage(l, "idea").filter((c) => c.id !== id), index, id).map((x) => [x.id, x.order]));
    return l.map((c) => ({ ...c, order: orders.get(c.id) ?? c.order }));
  };
  assert.equal(ids(list), "abc");
  assert.equal(ids(drop(list, "c", 0)), "cab");
  assert.equal(ids(drop(list, "a", 1)), "bac");
  assert.equal(ids(drop(list, "a", 2)), "bca");
  let l = list;
  // Enough times to run out of room between two places.
  for (let n = 0; n < 200; n++) {
    const last = ids(l)[2];
    l = drop(l, last, 1);
    assert.equal(ids(l)[1], last);
  }
  assert.equal(ids([...l, idea("z", "2026-12-31T10:00:00Z")])[0], "z");
});

test("markdown blocks", () => {
  assert.deepEqual(parseMarkdown("# Hi\none\ntwo\n\n- a\n  - [x] b\n2. c\n> q\n---\n```\n# x\n```"), [
    { type: "heading", level: 1, text: "Hi" },
    { type: "text", text: "one\ntwo" },
    { type: "list", items: [{ text: "a", depth: 0 }, { text: "b", depth: 1, done: true }, { text: "c", depth: 0, number: 2 }] },
    { type: "quote", text: "q" },
    { type: "rule" },
    { type: "code", text: "# x" },
  ]);
  assert.equal(plainText("## Hook\n\nI **missed** one *day*, [see](https://a.test) snake_case_name"), "Hook I missed one day, see snake_case_name");
  assert.equal(titleFrom("a".repeat(79) + "🤖🤖"), "a".repeat(79) + "🤖");
});

test("the markdown toolbar", () => {
  const run = (v: string, e: Edit | null) => (e ? v.slice(0, e.from) + e.text + v.slice(e.to) : v);
  assert.equal(run("a word", toggleMark("a word", 2, 6, "**")), "a **word**");
  assert.equal(run("a **word**", toggleMark("a **word**", 4, 8, "**")), "a word");
  assert.equal(run("a **word**", toggleMark("a **word**", 4, 8, "*")), "a ***word***");
  assert.equal(run("a ***word***", toggleMark("a ***word***", 5, 9, "*")), "a **word**");
  assert.equal(run("a\n- b", toggleLines("a\n- b", 0, 5, "1. ")), "1. a\n2. b");
  assert.equal(run("- a\n- b", toggleLines("- a\n- b", 0, 7, "- ")), "a\nb");
  assert.equal(run("a\nb", toggleLines("a\nb", 0, 2, "- ")), "- a\nb");
  assert.equal(run("\na", toggleLines("\na", 0, 1, "- ")), "- \na");
  assert.equal(run("- a", continueLine("- a", 3)), "- a\n- ");
  assert.equal(run("9. a", continueLine("9. a", 4)), "9. a\n10. ");
  assert.equal(run("- a\n- ", continueLine("- a\n- ", 6)), "- a\n");
  assert.equal(continueLine("plain", 5), null);
});
