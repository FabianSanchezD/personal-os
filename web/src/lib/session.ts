import { api } from "./api";

/** Whether the server is the one in the cloud (login, push) or the one inside this Mac. */
export const session = api<{ cloud: boolean; ok: boolean }>("/api/session").catch(() => ({ cloud: location.protocol === "https:", ok: true }));
