export type Kind = "crypto" | "stock" | "perp";
export type Side = "long" | "short";

export interface Profile {
  id: string;
  name: string;
  created_at: string;
}

export interface Portfolio {
  id: string;
  profile_id: string;
  name: string;
  /** Available (uninvested) cash in USD. */
  cash: number;
  created_at: string;
}

export interface Position {
  id: string;
  portfolio_id: string;
  kind: Kind;
  /** Base asset: BTC, ETH, AAPL... */
  symbol: string;
  /** Quote / settlement asset: USD, USDT, USDC, or the base itself for coin-margined perps (BTC/BTC). */
  quote: string;
  side: Side;
  /**
   * Spot / stock: units held.
   * Linear perp (BTC/USDT): size in base units.
   * Inverse perp (BTC/BTC): notional in USD (contracts).
   */
  qty: number;
  entry: number;
  leverage: number;
  status: "open" | "closed";
  opened_at: string;
  closed_at: string | null;
  note: string | null;
}

export interface PnlEvent {
  id: string;
  position_id: string;
  portfolio_id: string;
  ts: string;
  qty: number;
  exit_price: number;
  pnl_native: number;
  pnl_currency: string;
  pnl_usd: number;
  fees_usd: number;
  symbol: string;
  kind: Kind;
  quote: string;
  side: Side;
  leverage: number;
  entry: number;
}

export interface Snapshot {
  portfolio_id: string;
  bucket: string;
  value_usd: number;
  unrealized_usd: number;
  realized_usd: number;
}

/** One day of the net worth history. `day` is in UTC; the local date comes from `at`, its last reading. */
export interface NetWorthDay {
  day: string;
  at: string;
  cash: number;
  value_usd: number;
}

/** A position as it was on a day of the history. */
export type HeldAsset = Pick<Position, "kind" | "symbol" | "quote" | "side" | "leverage" | "qty"> & { price: number; value_usd: number };

export interface PositionView extends Position {
  price: number | null;
  inverse: boolean;
  pnl_native: number;
  pnl_currency: string;
  pnl_usd: number;
  value_usd: number;
  cost_usd: number;
  roe: number;
  margin_native: number;
  liq_price: number | null;
}

export interface StateResponse {
  profiles: Profile[];
  profileId: string;
  portfolios: Portfolio[];
  positions: PositionView[];
  events: PnlEvent[];
  snapshots: Snapshot[];
  pricesAt: string;
  missingPrices: string[];
}

export type NewsCategory = "macro" | "crypto" | "ai" | "markets";

export interface NewsItem {
  id: string;
  url: string;
  title: string;
  summary: string;
  source: string;
  /** Every outlet carrying the story, lead first. */
  sources: string[];
  category: NewsCategory;
  /** Held assets the headline mentions. */
  symbols: string[];
  publishedAt: string;
  read: boolean;
  score: number;
}

export interface NewsResponse {
  items: NewsItem[];
  updatedAt: string | null;
  feedsOk: number;
  feedsTotal: number;
  failing: string[];
}

export type ChartRange = "1D" | "1S" | "1M" | "3M" | "1A";

export interface ChartPoint {
  t: number;
  v: number;
}
