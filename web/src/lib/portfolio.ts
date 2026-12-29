import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import type { StateResponse } from "./types";

/** Portfolio data shared by the Finanzas view and the dashboard. Refreshes only while something shows it. */
const REFRESH_MS = 20_000;
const PROFILE_KEY = "pt:profile";
let data: StateResponse | null = null;
let users = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let loadedAt = 0;
let profile: string | null = null;
try {
  profile = localStorage.getItem(PROFILE_KEY);
} catch {}
const listeners = new Set<() => void>();

/** Reloads; with an id it also switches to that profile, with null to the first one. */
export async function loadPortfolio(id: string | null = profile) {
  const j = await api<StateResponse>(`/api/state${id ? `?profile=${id}` : ""}`);
  profile = j.profileId;
  try {
    localStorage.setItem(PROFILE_KEY, j.profileId);
  } catch {}
  data = j;
  loadedAt = Date.now();
  listeners.forEach((l) => l());
}

const tick = () => {
  if (document.visibilityState === "visible" && Date.now() - loadedAt > REFRESH_MS - 1000) loadPortfolio().catch(() => {});
};

/** `enabled: false` reads what is already loaded without fetching or refreshing. */
export function usePortfolio(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    tick();
    if (users++ === 0) {
      timer = setInterval(tick, REFRESH_MS);
      document.addEventListener("visibilitychange", tick);
    }
    return () => {
      if (--users === 0) {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", tick);
      }
    };
  }, [enabled]);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => data,
  );
}

/** Net worth of the whole profile: open positions plus cash. */
export const netWorth = (d: StateResponse) =>
  d.portfolios.reduce((s, p) => s + (p.cash ?? 0), 0) + d.positions.reduce((s, p) => s + (p.status === "open" ? p.value_usd : 0), 0);

export async function portfolioAction(body: Record<string, unknown>) {
  const r = await api<{ id?: string }>("/api/action", body);
  await loadPortfolio();
  return r;
}
