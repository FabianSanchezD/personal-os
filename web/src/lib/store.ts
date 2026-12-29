import { useMemo, useSyncExternalStore } from "react";
import { api, ApiError } from "./api";
import type { Item, Items, Kind } from "./os";

/**
 * Offline-first copy of every item. Reads come from memory; writes apply at once, wait in a queue
 * saved to IndexedDB and reach the server in one request that also brings back what other devices changed.
 */
type Data = Record<string, unknown>;
type Op = { k: string; i: string; d?: Data; n?: true; x?: true };
type Delta = { epoch: string; rev: number; items: { k: string; i: string; d: Data | null }[] };

const items = new Map<string, Map<string, Data>>();
const lists = new Map<string, unknown[]>();
const watchers = new Map<string, Set<() => void>>();
let queue: Op[] = [];
let rev = 0;
let epoch = "";
let ready = false;
let offline = false;

const of = (k: string) => items.get(k) ?? items.set(k, new Map()).get(k)!;

function notify(kinds: Iterable<string>) {
  for (const k of new Set(kinds)) {
    lists.delete(k);
    watchers.get(k)?.forEach((f) => f());
  }
}

function watch(k: string) {
  return (f: () => void) => {
    const set = watchers.get(k) ?? watchers.set(k, new Set()).get(k)!;
    set.add(f);
    return () => set.delete(f);
  };
}

function apply(op: Op) {
  const all = of(op.k);
  if (op.x) return void all.delete(op.i);
  const old = all.get(op.i);
  if (!old && !op.n) return;
  const next = { ...old };
  for (const [key, v] of Object.entries(op.d ?? {})) {
    if (v === null || v === undefined) delete next[key];
    else next[key] = v;
  }
  all.set(op.i, next);
}

// ---- disk ----

const disk = new Promise<IDBDatabase | null>((done) => {
  try {
    const r = indexedDB.open("os", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("items");
      r.result.createObjectStore("meta");
    };
    r.onsuccess = () => done(r.result);
    r.onerror = () => done(null);
  } catch {
    done(null);
  }
});

async function save(changed: { k: string; i: string }[], wipe = false) {
  const db = await disk;
  if (!db) return;
  const tx = db.transaction(["items", "meta"], "readwrite");
  const store = tx.objectStore("items");
  if (wipe) store.clear();
  for (const { k, i } of changed) {
    const d = items.get(k)?.get(i);
    if (d) store.put(d, [k, i]);
    else store.delete([k, i]);
  }
  const meta = tx.objectStore("meta");
  meta.put({ rev, epoch }, "sync");
  meta.put(queue, "queue");
}

async function restore() {
  const db = await disk;
  if (db) {
    const tx = db.transaction(["items", "meta"]);
    const read = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => ((r.onsuccess = () => ok(r.result)), (r.onerror = no)));
    try {
      const [keys, values, sync, saved] = await Promise.all([
        read(tx.objectStore("items").getAllKeys()),
        read(tx.objectStore("items").getAll()),
        read(tx.objectStore("meta").get("sync")),
        read(tx.objectStore("meta").get("queue")),
      ]);
      keys.forEach((key, n) => of((key as string[])[0]).set((key as string[])[1], values[n]));
      rev = sync?.rev ?? 0;
      epoch = sync?.epoch ?? "";
      queue = [...(saved ?? []), ...queue];
      queue.forEach(apply);
    } catch {}
  }
  if (items.size) ready = true;
  notify([...watchers.keys()]);
}

// ---- sync ----

function merge(delta: Delta, sent: number) {
  const wipe = delta.epoch !== epoch;
  if (wipe) items.clear();
  queue = queue.slice(sent);
  ({ rev, epoch } = delta);
  for (const { k, i, d } of delta.items) {
    if (d) of(k).set(i, d);
    else of(k).delete(i);
  }
  queue.forEach(apply);
  void save(delta.items, wipe);
  notify(wipe ? watchers.keys() : delta.items.map((x) => x.k));
}

let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Sends what is queued and brings what changed elsewhere. */
export function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  clearTimeout(timer);
  running = exchange().finally(() => {
    running = null;
    if (again) {
      again = false;
      void sync();
    }
  });
  return running;
}

async function exchange() {
  try {
    let size = 200;
    do {
      const ops = queue.slice(0, size);
      try {
        const delta = ops.length ? await api<Delta>("/api/os", { since: rev, ops }) : await api<Delta>(`/api/os?since=${rev}`);
        // Another database (a new server): the ops are in, but everything has to be read again.
        const known = !epoch || delta.epoch === epoch;
        merge(known || rev === 0 ? delta : await api<Delta>("/api/os?since=0"), ops.length);
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 400 || !ops.length) throw e;
        // One bad change must not block the rest: find it by sending them one by one.
        if (ops.length > 1) size = 1;
        else {
          console.error("Cambio rechazado", ops[0], e.message);
          queue = queue.slice(1);
        }
      }
    } while (queue.length);
    offline = false;
  } catch (e) {
    offline = !(e instanceof ApiError && e.status === 401);
    if (queue.length && offline) timer = setTimeout(sync, 30_000);
  }
  ready = true;
  notify(["*"]);
}

function change(ops: Op[]) {
  ops.forEach(apply);
  queue.push(...ops);
  void save(ops);
  notify([...ops.map((o) => o.k), "*"]);
  clearTimeout(timer);
  timer = setTimeout(sync, 300);
}

export function startSync() {
  void restore().then(sync);
  const wake = () => document.visibilityState === "visible" && void sync();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" || queue.length) void sync();
  });
  window.addEventListener("focus", wake);
  window.addEventListener("online", wake);
  setInterval(wake, 5 * 60_000);
}

// ---- API for the views ----

/** Short random id. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join("");

export function create<K extends Kind>(kind: K, data: Items[K], id = newId()) {
  change([{ k: kind, i: id, d: data as Data, n: true }]);
  return id;
}

/** Changes some fields. `null` or `undefined` clears one. */
export function patch<K extends Kind>(kind: K, id: string, d: { [F in keyof Items[K]]?: Items[K][F] | null }) {
  change([{ k: kind, i: id, d: clean(d as Data) }]);
}

/** Like patch, but creates the item if it isn't there (logs, days, prefs). */
export function upsert<K extends Kind>(kind: K, id: string, d: { [F in keyof Items[K]]?: Items[K][F] | null }) {
  change([{ k: kind, i: id, d: clean(d as Data), n: true }]);
}

/** Several changes that belong together, sent as one transaction. */
export function patchMany<K extends Kind>(kind: K, list: { id: string; d: { [F in keyof Items[K]]?: Items[K][F] | null } }[]) {
  if (list.length) change(list.map(({ id, d }) => ({ k: kind, i: id, d: clean(d as Data) })));
}

/** Deletes and returns a function that brings the item back. */
export function remove(kind: Kind, id: string) {
  const old = items.get(kind)?.get(id);
  change([{ k: kind, i: id, x: true }]);
  return () => old && change([{ k: kind, i: id, d: old, n: true }]);
}

// JSON drops undefined, so send the null the server expects.
const clean = (d: Data) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v ?? null]));

export function getItems<K extends Kind>(kind: K): Item<K>[] {
  let list = lists.get(kind);
  if (!list) {
    list = [...of(kind)].map(([id, d]) => ({ ...d, id }));
    if (list.some((x) => typeof (x as { order?: number }).order === "number")) {
      (list as { order: number }[]).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    lists.set(kind, list);
  }
  return list as Item<K>[];
}

/** All items of a kind, sorted by `order` when they have one. The array only changes when the data does. */
export function useItems<K extends Kind>(kind: K): Item<K>[] {
  const sub = useMemo(() => watch(kind), [kind]);
  return useSyncExternalStore(sub, () => getItems(kind));
}

/** One item or undefined. */
export function useItem<K extends Kind>(kind: K, id: string | undefined): Item<K> | undefined {
  const list = useItems(kind);
  return useMemo(() => list.find((x) => x.id === id), [list, id]);
}

/** Next `order` value to append at the end of a list. */
export const nextOrder = (list: { order: number }[]) => Math.max(0, ...list.map((x) => x.order)) + 1;

const watchSync = watch("*");
/** "loading" until there is data to show, "offline" while the server can't be reached, "pending" with unsent changes. */
export const useSync = () =>
  useSyncExternalStore(watchSync, () => (!ready ? "loading" : offline ? "offline" : queue.length ? "pending" : "ok"));

/** Forgets everything saved in this browser. For logging out; what wasn't sent is lost. */
export async function wipe() {
  clearTimeout(timer);
  queue = [];
  const db = await disk;
  if (!db) return;
  const tx = db.transaction(["items", "meta"], "readwrite");
  tx.objectStore("items").clear();
  tx.objectStore("meta").clear();
  await new Promise((done) => (tx.oncomplete = tx.onerror = done));
}
