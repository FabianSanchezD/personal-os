import { useSyncExternalStore } from "react";

/** A remembered on/off choice of this device. */
function stored(key: string, initial: () => boolean) {
  const listeners = new Set<() => void>();
  const save = () => {
    try {
      localStorage.setItem(key, on ? "1" : "0");
    } catch {}
  };
  let on = false;
  try {
    const saved = localStorage.getItem(key);
    on = saved === null ? initial() : saved === "1";
    if (saved === null) save();
  } catch {}
  const get = () => on;
  return {
    get,
    toggle() {
      on = !on;
      save();
      listeners.forEach((l) => l());
    },
    /** Re-renders the caller, and so everything below it, when it changes. */
    use: () =>
      useSyncExternalStore((l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      }, get),
  };
}

const money = stored("pt:hide-money", () => false);
// The first time it copies the portfolio's choice, so amounts that were hidden don't show up by surprise.
const subs = stored("pt:hide-subs", money.get);

/** Whether amounts are masked. The money formatters in ui.tsx read this on every render. */
export const moneyHidden = money.get;
export const toggleMoney = money.toggle;
export const useMoneyHidden = money.use;

/** Subscriptions have their own switch, apart from the portfolio's. */
export const subsHidden = subs.get;
export const toggleSubs = subs.toggle;
export const useSubsHidden = subs.use;
