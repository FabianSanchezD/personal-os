import type { Position, PositionView } from "./types";

/** Maintenance margin rate used for the liquidation estimate. */
export const MAINT_MARGIN = 0.005;

export const STABLES = new Set(["USD", "USDT", "USDC", "FDUSD", "DAI"]);

export function isInverse(p: Pick<Position, "kind" | "symbol" | "quote">) {
  return p.kind === "perp" && p.symbol.toUpperCase() === p.quote.toUpperCase();
}

/** PnL of `qty` units closed at `price`, in the position's settlement currency. */
export function pnlNative(p: Position, price: number, qty = p.qty) {
  const dir = p.side === "long" ? 1 : -1;
  if (isInverse(p)) {
    // Coin-margined: qty is USD notional, PnL settles in the base coin.
    return dir * qty * (1 / p.entry - 1 / price);
  }
  return dir * qty * (price - p.entry);
}

/**
 * Entry price after adding `addQty` at `addPrice` to an open position.
 * Linear: quantity-weighted average. Inverse (qty = USD notional): harmonic average,
 * which keeps the coin-denominated PnL exact.
 */
export function averageEntry(p: Position, addQty: number, addPrice: number) {
  const total = p.qty + addQty;
  if (isInverse(p)) return total / (p.qty / p.entry + addQty / addPrice);
  return (p.qty * p.entry + addQty * addPrice) / total;
}

/** Convert an amount in the settlement currency to USD. */
export function toUsd(p: Position, amount: number, price: number) {
  return isInverse(p) ? amount * price : amount;
}

export function marginNative(p: Position, qty = p.qty) {
  const lev = p.kind === "perp" ? Math.max(p.leverage, 1) : 1;
  if (isInverse(p)) return qty / p.entry / lev;
  return (qty * p.entry) / lev;
}

export function liquidationPrice(p: Position) {
  if (p.kind !== "perp") return null;
  const lev = Math.max(p.leverage, 1);
  const long = p.side === "long";
  if (isInverse(p)) {
    const denom = long ? 1 + 1 / lev - MAINT_MARGIN : 1 - 1 / lev + MAINT_MARGIN;
    return denom > 0 ? p.entry / denom : null;
  }
  const liq = long
    ? p.entry * (1 - 1 / lev + MAINT_MARGIN)
    : p.entry * (1 + 1 / lev - MAINT_MARGIN);
  return liq > 0 ? liq : null;
}

export function settlementCurrency(p: Pick<Position, "kind" | "symbol" | "quote">) {
  if (p.kind === "perp") return p.quote.toUpperCase();
  return "USD";
}

export function viewPosition(p: Position, price: number | null): PositionView {
  const inverse = isInverse(p);
  const mark = price ?? p.entry;
  const pnl = pnlNative(p, mark);
  const margin = marginNative(p);
  const pnlUsd = toUsd(p, pnl, mark);
  const costUsd = toUsd(p, margin, mark);
  return {
    ...p,
    price,
    inverse,
    pnl_native: pnl,
    pnl_currency: settlementCurrency(p),
    pnl_usd: pnlUsd,
    cost_usd: costUsd,
    value_usd: Math.max(costUsd + pnlUsd, 0),
    roe: margin > 0 ? pnl / margin : 0,
    margin_native: margin,
    liq_price: liquidationPrice(p),
  };
}
