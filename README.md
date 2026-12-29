# Personal OS

Personal system: tasks, a planner with Google Calendar, habits with streaks, goals, fitness, learning, subscriptions, a wishlist, achievements, countdowns, portfolio and news. A Mac app and a phone app on top of the same server.

| Piece | What it is |
|---|---|
| Server | A single Rust binary with SQLite and the web app inside. Under 10 MB of RAM. On Railway, with a volume at `/data`. |
| Mac | `/Applications/Personal OS.app`, Swift with WKWebView, 3 MB. Native notifications. |
| Phone | The same web app, installed: open it in Safari, Share > Add to Home Screen. Push notifications. |

## Daily use

- The Mac app uses the server set in its **Server...** menu: the cloud, or "This Mac" to run everything locally (with a separate database).
- Initial cloud password: `security find-generic-password -s fabian-os -a fabian -w | pbcopy` copies it. Change it in Settings; if you do, update the Keychain too so `scripts/os.sh` keeps working.
- Passkeys: Settings > Account adds one (it asks for the password), and the login screen then takes the device's fingerprint, face or PIN. Create and use them in a browser or on the phone; the Mac app only lists and deletes them. They belong to the `OS_HOST` domain, so changing it makes them useless. Changing the password keeps them, and restoring a backup keeps the server's own.
- It works offline: changes are saved on the device and sent when the connection returns.
- Backup: Settings > Download backup, or `scripts/os.sh backup backup.db`. Restore it in Settings.

## Changing the code

```bash
npm run build            # creates ./fabian-os (needs Node and Rust)
npm run check && npm test
sh desktop/build.sh      # builds desktop/build/Personal OS.app
ditto "desktop/build/Personal OS.app" "/Applications/Personal OS.app"
railway up --service fabian-os   # deploys the server and the web app
```

Server variables: `OS_HOST` (public domain; turns the login on), `OS_PASSWORD` (initial), `PORT`, `PORTFOLIO_DATA_DIR`. Without `OS_HOST` it only listens on this computer, on port 48620.

## Streaks

Missing one scheduled day ends the streak (`web/src/lib/streak.ts`). Each month there is one streak saver: it covers one missed day for every habit and can be used up to three days later. It is stored as the item `saver` with the month as its id.

## Google Calendar

Read-only, using each calendar's secret iCal address (Settings). It is stored on the server and never shown. Google can take a while to reflect recent changes.

The iCal format doesn't include event colors. Choose one by opening an event in the Planner; it applies to all its repetitions. Otherwise the calendar's color is used.

## Portfolio

- **Profiles** (e.g. Fabian Sanchez) with **sub-portfolios** (Personal, Oppia, Fondo de Emergencia). Create, rename and delete them from the sidebar.
- **Position types**
  - Spot crypto and stocks: quantity x price, PnL in USD.
  - Linear perpetual (BTC/USDT, BTC/USDC): size in the base currency, PnL in the stablecoin.
  - Inverse / coin-margined perpetual (BTC/BTC): size in USD contracts, PnL in BTC (`size x (1/entry - 1/price)`), also shown in USD.
  - Margin = notional / leverage. Liquidation price estimated with a 0.5% maintenance margin (approximate, every exchange differs).
- **Stored PnL** in SQLite (`portfolio.db`):
  - Closing a position (fully or partially) records the realized PnL, including fees, in `pnl_events`. Deleting a position doesn't delete its realized PnL.
  - Every hour the server is running, even with no browser open, it saves a snapshot per sub-portfolio (value, open and realized PnL) for the history chart.
- **Hiding amounts**: the eye next to the net worth hides balances, quantities and PnL across the app, and that browser remembers it. Subscriptions have their own eye. Prices, percentages and any forms you open stay visible.
- **Prices**: Binance, with Coinbase and Kraken as fallbacks for crypto; Yahoo Finance for stocks. Refreshed every 20 s.
- **News**: the server checks RSS feeds every 15 min (`server/src/news.rs`) and keeps 30 days in SQLite. The ranking (`server/src/rank.rs`) adds up the outlet, market-moving words, how many outlets cover the story and whether it touches an asset you hold; it drops with age.
- **Icons**: downloaded once to the data folder. When no logo is available, the ticker's letters are shown.
- **Chart per asset**: click a row. Binance or Coinbase for crypto, Yahoo Finance for stocks.
