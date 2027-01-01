// Runs ./fabian-os with sample data in a temporary folder, which is deleted on exit. Your own data is never touched.
//   npm run build && npm run demo        PORT=5000 npm run demo uses another port
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const binary = fileURLToPath(new URL("../fabian-os", import.meta.url));
if (!existsSync(binary)) {
  console.error("There is no ./fabian-os yet. Run `npm run build` first.");
  process.exit(1);
}
const port = process.env.PORT || "48630";
const base = `http://localhost:${port}`;
const data = mkdtempSync(join(tmpdir(), "personal-os-demo-"));
const env = { ...process.env, PORT: port, PORTFOLIO_DATA_DIR: data };
// The demo has no password, so it must never run in cloud mode.
delete env.OS_HOST;
delete env.OS_PASSWORD;
// Nor show real posts.
delete env.ZERNIO_API_KEY;
const server = spawn(binary, { env, stdio: ["ignore", "ignore", "inherit"] });
server.on("exit", (code) => {
  rmSync(data, { recursive: true, force: true });
  process.exit(code ?? 0);
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill());

const two = (n) => String(n).padStart(2, "0");
/** The local day `n` days from today, as "YYYY-MM-DD". */
const day = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
/** Fixed "random" numbers from 0 to 1, so every demo looks the same. */
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const ops = [];
const add = (k, i, d) => ops.push({ k, i, d, n: true });
const created = `${day(-120)}T12:00:00.000Z`;

add("prefs", "prefs", { name: "Alex" });

const columns = [{ id: "todo", name: "To do" }, { id: "doing", name: "Doing" }, { id: "done", name: "Done" }];
// The ids of the board that is always there and its first column (web/src/lib/tasks.ts).
add("project", "all", { name: "All", color: "blue", order: 0, columns: [{ id: "today", name: "Today" }, ...columns] });
add("project", "launch", { name: "Side project", color: "blue", order: 1, columns });
add("project", "home", { name: "Home", color: "green", order: 2, columns });
[
  ["Write the launch post", "launch", "doing", 0, 1, "09:30"],
  ["Review the pricing page", "launch", "todo", 0, 2, "11:00"],
  ["Call the dentist", "home", "todo", 0, 3, "16:00"],
  ["Fix the signup form on phones", "launch", "todo", 1, 1],
  ["Plan the week", undefined, undefined, 2, 3, "18:00"],
  ["Buy a desk lamp", "home", "todo", 3, 4],
  ["Send the monthly report", "launch", "todo", 4, 2],
  ["Finish the onboarding guide", "all", "today", undefined, 1],
  ["Reply to the first users", "all", "today", undefined, 2],
  ["Book the train tickets", "all", "today", undefined, 3],
  ["Compare hosting prices", "all", "todo", undefined, 3],
  ["Back up the photos", "all", "todo", undefined, 4],
  ["Learn to make ramen", "all", "todo"],
  ["Redesign the settings page", "all", "doing", undefined, 2],
  ["Renew the passport", "all", "doing", 9, 1],
].forEach(([title, project, column, due, priority, time], n) => add("task", `task-${n}`, { title, project, column, due: due === undefined ? undefined : day(due), priority, time, order: n + 1, created }));

[
  ["read", "Read 20 pages", "blue", 0.92],
  ["train", "Train", "orange", 0.8],
  ["water", "Drink 2 L of water", "teal", 0.95],
  ["meditate", "Meditate", "green", 0.7],
].forEach(([id, name, color, chance], order) => {
  add("habit", id, { name, color, order, days: [0, 1, 2, 3, 4, 5, 6], target: 1, created: day(-120) });
  const years = {};
  for (let n = -120; n <= 0; n++) {
    // The last two weeks have no gaps, and today is half done.
    if (n === 0 ? order < 2 : n > -15 || random() < chance) (years[day(n).slice(0, 4)] ??= {})[day(n).slice(5)] = 1;
  }
  for (const [year, log] of Object.entries(years)) add("hlog", `${id}:${year}`, log);
});
for (let n = -120; n < 0; n++) add("day", day(n), { mood: 2 + Math.floor(random() * 4) });

add("goal", "run", { name: "Run 500 km", color: "orange", order: 1, unit: "km", start: 0, target: 500, source: "manual", log: { [day(-90)]: 90, [day(-45)]: 210, [day(-3)]: 340 }, created: day(-120), due: day(70) });
add("goal", "books", { name: "Read 24 books", color: "blue", order: 2, unit: "books", start: 0, target: 24, source: "manual", log: { [day(-80)]: 8, [day(-5)]: 17 }, created: day(-120), due: day(90) });
add("learn", "rust", { title: "The Rust Programming Language", type: "libro", status: "active", color: "orange", order: 1, current: 312, total: 560, unit: "pages", created: day(-60) });
add("countdown", "trip", { title: "Trip to Rome", date: day(48), color: "teal" });
add("win", "launch", { title: "Launched the first version", date: day(-20), color: "blue" });
add("sub", "music", { name: "Music", amount: 10.99, every: "monthly", date: day(6) });
add("sub", "cloud", { name: "Cloud storage", amount: 29.99, every: "yearly", date: day(40) });
[
  ["How to plan a week in ten minutes", "idea", { platform: "linkedin" }],
  ["Three tools I stopped using", "idea", { platform: "instagram" }],
  ["A day building in public", "idea", { platform: "instagram", notes: "Film it with the phone, no voice-over" }],
  ["Why I track my habits", "script", { platform: "linkedin", script: "## Hook\n\nI missed one day and **nothing happened**.\n\n## Scenes\n\n- [x] Show the year grid\n- [ ] Explain the streak saver\n\n> End with a question" }],
  ["My desk setup", "script"],
  ...[2, 6, 11, 17].map((ago, n) => [["What I learned from my first launch", "Morning routine, honestly", "Five books in one minute", "How I train at home"][n], "post", { platform: n % 2 ? "linkedin" : "instagram", postUrl: "https://example.com/post", posted: day(-ago) }]),
].forEach(([title, stage, more], n) => add("content", `content-${n}`, { title, stage, created, ...more }));
add("wish", "chair", { name: "Desk chair", order: 1, price: 420 });

const set = (kg, reps) => ({ kg, reps, done: true });
add("routine", "push", { name: "Push", order: 1, color: "orange", exercises: [{ ex: "press-banca", sets: 3, reps: "6-8", kg: 70, rest: 150 }, { ex: "press-inclinado-mancuernas", sets: 3, reps: "8-10", kg: 24, rest: 120 }] });
for (let week = 8; week >= 1; week--) {
  const on = day(-7 * week + 1);
  const kg = 70 - 2.5 * Math.ceil(week / 2);
  add("workout", `push-${week}`, { name: "Push", routine: "push", day: on, start: `${on}T18:00:00.000Z`, end: `${on}T18:55:00.000Z`, exercises: [{ ex: "press-banca", sets: [set(kg, 8), set(kg, 8), set(kg, 7)] }, { ex: "press-inclinado-mancuernas", sets: [set(24, 10), set(24, 9)] }] });
}

async function call(path, body) {
  const r = await fetch(base + path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

try {
  let up = false;
  for (let n = 0; n < 100 && !up; n++) {
    await new Promise((done) => setTimeout(done, 50));
    up = server.exitCode === null && (await call("/api/session").then(() => true, () => false));
  }
  if (!up) throw new Error("The server did not start");
  await call("/api/os", { since: 0, ops });
  const { portfolios } = await call("/api/state");
  const portfolioId = portfolios[0].id;
  await call("/api/action", { type: "setCash", id: portfolioId, cash: 1750 });
  for (const p of [
    { kind: "crypto", symbol: "BTC", qty: 0.05, entry: 61000 },
    { kind: "crypto", symbol: "ETH", qty: 0.7, entry: 2650 },
    { kind: "stock", symbol: "AAPL", qty: 6, entry: 188 },
    { kind: "stock", symbol: "VOO", qty: 4, entry: 470 },
  ]) await call("/api/action", { type: "addPosition", portfolioId, ...p });
  console.log(`Personal OS demo at ${base} (Ctrl+C stops it and deletes its data)`);
} catch (e) {
  console.error(e.message);
  server.kill();
}
