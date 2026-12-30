# Reference

Details of how each part works. To install it, see [How to start](../HOW-TO-START.md).

## Accounts, devices and backups

- The Mac app uses the server set in its **Server...** menu: one online, or "This Mac" to run everything locally with a separate database.
- **Passkeys**: Settings > Account adds one (it asks for the password), and the login screen then takes the device's fingerprint, face or PIN. Create and use them in a browser or on the phone; the Mac app only lists and deletes them. They belong to the `OS_HOST` domain, so changing it makes them useless. Changing the password keeps them, and restoring a backup keeps the server's own.
- **Offline**: changes are saved on the device and sent when the connection returns.
- **Backup**: Settings > Download backup, or `scripts/os.sh backup backup.db`. Restore it in Settings.

## From the terminal

`scripts/os.sh` reads and writes tasks, habits, routines and the rest. It uses the server of the Mac app, or `http://localhost:48620`.

```bash
scripts/os.sh list habit
OS_URL=https://os.example.com scripts/os.sh backup backup.db
```

For a server online it needs the password. On a Mac, save it in the Keychain, which asks you for it:

```bash
security add-generic-password -s personal-os -a "$USER" -w
```

Elsewhere, set `OS_PASSWORD`. If you change the password in Settings, change it there too.

## Streaks

Missing one scheduled day ends the streak (`web/src/lib/streak.ts`). Each month there is one streak saver: it covers one missed day for every habit and can be used up to three days later. It is stored as the item `saver` with the month as its id.

## Google Calendar

Read-only, using each calendar's secret iCal address (Settings). It is stored on the server and never shown. Google can take a while to reflect recent changes.

The iCal format doesn't include event colors. Choose one by opening an event in the Planner; it applies to all its repetitions. Otherwise the calendar's color is used.

## Portfolio

- **Profiles** (e.g. you, or your family) with **sub-portfolios** (e.g. Long term, Emergency fund). Create, rename and delete them from the sidebar.
- **Position types**
  - Spot crypto and stocks: quantity x price, PnL in USD.
  - Linear perpetual (BTC/USDT, BTC/USDC): size in the base currency, PnL in the stablecoin.
  - Inverse / coin-margined perpetual (BTC/BTC): size in USD contracts, PnL in BTC (`size x (1/entry - 1/price)`), also shown in USD.
  - Margin = notional / leverage. Liquidation price estimated with a 0.5% maintenance margin (approximate, every exchange differs).
- **Stored PnL** in SQLite (`portfolio.db`):
  - Closing a position (fully or partially) records the realized PnL, including fees, in `pnl_events`. Deleting a position doesn't delete its realized PnL.
  - Every hour the server is running, even with no browser open, it saves a snapshot per sub-portfolio (value, open and realized PnL) for the history chart.
- **Net worth history**: the link under the net worth lists one entry per day, and each day opens to show the assets and cash you had. The server saves it (`net_worth_days`) along with the hourly snapshot and keeps the last reading of the day. Nothing is saved while a position has no price, and it follows the selected sub-portfolio.
- **Hiding amounts**: the eye next to the net worth hides balances, quantities and PnL across the app, and that browser remembers it. Subscriptions have their own eye. Prices, percentages and any forms you open stay visible.
- **Prices**: Binance, with Coinbase and Kraken as fallbacks for crypto; Yahoo Finance for stocks. Refreshed every 20 s.
- **News**: the server checks RSS feeds every 15 min (`server/src/news.rs`) and keeps 30 days in SQLite. The ranking (`server/src/rank.rs`) adds up the outlet, market-moving words, how many outlets cover the story and whether it touches an asset you hold; it drops with age.
- **Icons**: downloaded once to the data folder. When no logo is available, the ticker's letters are shown.
- **Chart per asset**: click a row. Binance or Coinbase for crypto, Yahoo Finance for stocks.
