import { tr, tx } from "./i18n";
import { useSyncExternalStore } from "react";

/** Set when the server asks for the password; the app then shows the login screen. */
let locked = false;
const listeners = new Set<() => void>();

export function setLocked(v: boolean) {
  if (v === locked) return;
  locked = v;
  listeners.forEach((l) => l());
}

export const useLocked = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => locked,
  );

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 = never reached the server. */
    public status: number,
  ) {
    super(message);
  }
}

/** JSON request. With a body it is a POST. Throws ApiError. */
export async function api<T>(path: string, body?: unknown, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, {
      cache: "no-store",
      ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      ...init,
    });
  } catch {
    throw new ApiError(tx("Sin conexión"), 0);
  }
  const j = await r.json().catch(() => null);
  if (r.status === 401 && j?.login) setLocked(true);
  if (!r.ok || j === null) throw new ApiError(j?.error ? tr(j.error) : tx("Error del servidor"), r.status);
  return j as T;
}
