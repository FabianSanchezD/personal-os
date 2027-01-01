// MCP server that lets Claude Desktop read and write the Content section. It has no dependencies: every call goes
// through scripts/os.sh, so it uses the same server and password as the Mac app. Setup: HOW-TO-START.md
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const OS = fileURLToPath(new URL("os.sh", import.meta.url));
// Claude Desktop starts with a short PATH that usually doesn't include node, and os.sh needs it.
const env = { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH ?? "/usr/bin:/bin"}` };
const STAGES = ["idea", "script", "post"];
const PLATFORMS = ["instagram", "linkedin"];

const os = (...args) =>
  new Promise((ok, no) =>
    execFile("sh", [OS, ...args], { env, maxBuffer: 64 * 1024 * 1024, timeout: 60_000 }, (e, out, err) => (e ? no(new Error(err.trim() || "Personal OS did not answer")) : ok(out))),
  );

async function all() {
  const out = await os("list", "content");
  return out.split("\n").filter(Boolean).map((line) => {
    const at = line.indexOf(" ");
    return { id: line.slice(0, at), ...JSON.parse(line.slice(at + 1)) };
  });
}

async function find(id) {
  const item = (await all()).find((c) => c.id === id);
  if (!item) throw new Error(`There is no content with the id ${id}. Use list_content to see the ids.`);
  return item;
}

const text = (description) => ({ type: "string", description });
const stage = { type: "string", enum: STAGES, description: "idea, script (being written) or post (published)" };

const TOOLS = [
  {
    name: "list_content",
    description: "Lists the user's content in Personal OS: ideas, scripts and published posts. Doesn't include the text of the scripts.",
    inputSchema: { type: "object", properties: { stage } },
    annotations: { readOnlyHint: true },
    run: async (a) =>
      (await all())
        .filter((c) => !a.stage || c.stage === a.stage)
        .sort((x, y) => (y.posted ?? y.created ?? "").localeCompare(x.posted ?? x.created ?? ""))
        .map(({ script, ...c }) => ({ ...c, hasScript: !!script })),
  },
  {
    name: "get_content",
    description: "Reads one piece of content with its whole script.",
    inputSchema: { type: "object", properties: { id: text("Id from list_content") }, required: ["id"] },
    annotations: { readOnlyHint: true },
    run: (a) => find(a.id),
  },
  {
    name: "save_content",
    description:
      "Saves an idea, a script or a post in Personal OS. With an id it changes only the fields given, and an idea that gets a script moves to script; without one it creates a new piece. Before creating a script, look for its idea with list_content and update that one instead.",
    inputSchema: {
      type: "object",
      properties: {
        id: text("Id of the piece to change; leave it out to create one"),
        title: text("Needed for a new piece"),
        stage,
        platform: { type: "string", enum: PLATFORMS, description: "Tag with the social network it is meant for" },
        script: text("The whole script, in Markdown. It replaces the one that was there."),
        notes: text("Short notes"),
        url: text("http(s) link the idea is based on"),
        postUrl: text("http(s) link of the published post"),
        posted: text("Day it was published, YYYY-MM-DD"),
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
    run: save,
  },
];

/** Date accepts "2026-02-31" and moves it to March, so it has to come back the same. */
function isDay(s) {
  const d = new Date(`${s}T00:00:00Z`);
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

async function save({ id, ...a }) {
  const d = {};
  for (const key of ["title", "stage", "platform", "script", "notes", "url", "postUrl", "posted"]) {
    if (a[key] === undefined) continue;
    if (typeof a[key] !== "string") throw new Error(`${key} must be text`);
    // In Markdown the spaces at the start of the script count.
    d[key] = (key === "script" && a[key].trim() ? a[key] : a[key].trim()) || null;
  }
  if (d.title === null || (!id && !d.title)) throw new Error("The title can't be empty");
  if ("stage" in d && !STAGES.includes(d.stage)) throw new Error(`stage must be one of: ${STAGES.join(", ")}`);
  if (d.platform && !PLATFORMS.includes(d.platform)) throw new Error(`platform must be one of: ${PLATFORMS.join(", ")}`);
  for (const key of ["url", "postUrl"]) if (d[key] && !/^https?:\/\//i.test(d[key])) throw new Error(`${key} must start with http:// or https://`);
  if (d.posted && !isDay(d.posted)) throw new Error("posted must be a real day, YYYY-MM-DD");
  const old = id ? await find(id) : null;
  if (!old) {
    d.stage ??= d.script ? "script" : "idea";
    d.created = new Date().toISOString();
  } else {
    // An idea that gets its script is no longer only an idea.
    if (d.script && old.stage === "idea") d.stage ??= "script";
    if (d.stage && d.stage !== old.stage) {
      d.moved = new Date().toISOString();
      d.order = null; // its place was in the other column
    }
  }
  if (d.stage === "post" && !d.posted && !old?.posted) d.posted = new Date().toLocaleDateString("sv");
  const key = id ?? randomBytes(8).toString("hex");
  await os("put", "content", key, JSON.stringify(d));
  return { saved: key };
}

async function answer({ method, params }) {
  if (method === "initialize") {
    return { protocolVersion: params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "personal-os", version: "1.0.0" } };
  }
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: TOOLS.map(({ run, ...t }) => t) };
  if (method === "tools/call") {
    const tool = TOOLS.find((t) => t.name === params?.name);
    if (!tool) throw Object.assign(new Error("Unknown tool"), { code: -32602 });
    try {
      return { content: [{ type: "text", text: JSON.stringify(await tool.run(params.arguments ?? {}), null, 2) }] };
    } catch (e) {
      return { content: [{ type: "text", text: e.message }], isError: true };
    }
  }
  throw Object.assign(new Error("Method not found"), { code: -32601 });
}

const send = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
createInterface({ input: process.stdin }).on("line", async (line) => {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return send({ id: null, error: { code: -32700, message: "Parse error" } });
  }
  // Notifications have no id and get no answer.
  if (m?.id === undefined || !m.method) return;
  try {
    send({ id: m.id, result: await answer(m) });
  } catch (e) {
    send({ id: m.id, error: { code: e.code ?? -32603, message: e.message } });
  }
});
