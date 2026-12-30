use crate::db::{db, iso, now_iso, uid};
use crate::history;
use crate::net::{get_prices, price_key};
use chrono::{Duration, Utc};
use rusqlite::{params, params_from_iter, Connection, OptionalExtension, Row};
use serde::Serialize;
use serde_json::{json, Value};

/// Maintenance margin rate used for the liquidation estimate.
const MAINT_MARGIN: f64 = 0.005;
/// Snapshots stay hourly this far back; older days are sent as their last reading.
const HOURLY_DAYS: i64 = 30;

#[derive(Serialize)]
pub struct Profile {
    id: String,
    name: String,
    created_at: String,
}

#[derive(Serialize)]
pub struct Portfolio {
    id: String,
    profile_id: String,
    name: String,
    cash: f64,
    created_at: String,
}

#[derive(Serialize, Clone)]
pub struct Position {
    id: String,
    portfolio_id: String,
    kind: String,
    symbol: String,
    quote: String,
    side: String,
    qty: f64,
    entry: f64,
    leverage: f64,
    status: String,
    opened_at: String,
    closed_at: Option<String>,
    note: Option<String>,
}

const POSITION: &str =
    "SELECT id, portfolio_id, kind, symbol, quote, side, qty, entry, leverage, status, opened_at, closed_at, note FROM positions";

impl Position {
    fn read(r: &Row) -> rusqlite::Result<Self> {
        Ok(Self {
            id: r.get(0)?, portfolio_id: r.get(1)?, kind: r.get(2)?, symbol: r.get(3)?, quote: r.get(4)?, side: r.get(5)?,
            qty: r.get(6)?, entry: r.get(7)?, leverage: r.get(8)?, status: r.get(9)?, opened_at: r.get(10)?,
            closed_at: r.get(11)?, note: r.get(12)?,
        })
    }

    /// Coin-margined perp: qty is USD notional and PnL settles in the base coin.
    fn inverse(&self) -> bool {
        self.kind == "perp" && self.symbol.eq_ignore_ascii_case(&self.quote)
    }

    /// PnL of `qty` units closed at `price`, in the settlement currency.
    fn pnl(&self, price: f64, qty: f64) -> f64 {
        let dir = if self.side == "long" { 1.0 } else { -1.0 };
        if self.inverse() { dir * qty * (1.0 / self.entry - 1.0 / price) } else { dir * qty * (price - self.entry) }
    }

    /// Entry after adding to the position. Inverse contracts need the harmonic average,
    /// which keeps the coin-denominated PnL exact.
    fn average_entry(&self, qty: f64, price: f64) -> f64 {
        let total = self.qty + qty;
        if self.inverse() {
            total / (self.qty / self.entry + qty / price)
        } else {
            (self.qty * self.entry + qty * price) / total
        }
    }

    fn to_usd(&self, amount: f64, price: f64) -> f64 {
        if self.inverse() { amount * price } else { amount }
    }

    fn margin(&self) -> f64 {
        let lev = if self.kind == "perp" { self.leverage.max(1.0) } else { 1.0 };
        if self.inverse() { self.qty / self.entry / lev } else { self.qty * self.entry / lev }
    }

    fn liquidation(&self) -> Option<f64> {
        if self.kind != "perp" {
            return None;
        }
        let lev = self.leverage.max(1.0);
        let sign = if self.side == "long" { 1.0 } else { -1.0 };
        let shift = sign * (1.0 / lev - MAINT_MARGIN);
        if self.inverse() {
            Some(self.entry / (1.0 + shift)).filter(|_| 1.0 + shift > 0.0)
        } else {
            Some(self.entry * (1.0 - shift)).filter(|l| *l > 0.0)
        }
    }

    fn currency(&self) -> String {
        if self.kind == "perp" { self.quote.to_uppercase() } else { "USD".into() }
    }

    fn view(self, price: Option<f64>) -> View {
        let mark = price.unwrap_or(self.entry);
        let pnl = self.pnl(mark, self.qty);
        let margin = self.margin();
        let pnl_usd = self.to_usd(pnl, mark);
        let cost_usd = self.to_usd(margin, mark);
        View {
            price,
            inverse: self.inverse(),
            pnl_native: pnl,
            pnl_currency: self.currency(),
            pnl_usd,
            cost_usd,
            value_usd: (cost_usd + pnl_usd).max(0.0),
            roe: if margin > 0.0 { pnl / margin } else { 0.0 },
            margin_native: margin,
            liq_price: self.liquidation(),
            position: self,
        }
    }
}

#[derive(Serialize)]
pub struct View {
    #[serde(flatten)]
    position: Position,
    price: Option<f64>,
    inverse: bool,
    pnl_native: f64,
    pnl_currency: String,
    pnl_usd: f64,
    cost_usd: f64,
    value_usd: f64,
    roe: f64,
    margin_native: f64,
    liq_price: Option<f64>,
}

impl View {
    /// What the net worth history keeps of an open position.
    fn asset(&self) -> Value {
        let p = &self.position;
        json!({
            "kind": p.kind, "symbol": p.symbol, "quote": p.quote, "side": p.side, "leverage": p.leverage,
            "qty": p.qty, "price": self.price, "value_usd": self.value_usd,
        })
    }
}

#[derive(Serialize)]
pub struct Event {
    id: String,
    position_id: String,
    portfolio_id: String,
    ts: String,
    qty: f64,
    exit_price: f64,
    pnl_native: f64,
    pnl_currency: String,
    pnl_usd: f64,
    fees_usd: f64,
    symbol: String,
    kind: String,
    quote: String,
    side: String,
    leverage: f64,
    entry: f64,
}

#[derive(Serialize)]
pub struct Snapshot {
    portfolio_id: String,
    bucket: String,
    value_usd: f64,
    unrealized_usd: f64,
    realized_usd: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    profiles: Vec<Profile>,
    profile_id: String,
    portfolios: Vec<Portfolio>,
    positions: Vec<View>,
    events: Vec<Event>,
    snapshots: Vec<Snapshot>,
    prices_at: String,
    missing_prices: Vec<String>,
}

fn all<T>(c: &Connection, sql: &str, args: &[String], f: fn(&Row) -> rusqlite::Result<T>) -> rusqlite::Result<Vec<T>> {
    c.prepare(sql)?.query_map(params_from_iter(args), f)?.collect()
}

pub fn profile_ids() -> rusqlite::Result<Vec<String>> {
    all(&db(), "SELECT id FROM profiles", &[], |r| r.get(0))
}

/// Everything the dashboard needs for one profile. Also records the current hour's snapshot and the day's net worth.
pub fn build(requested: &str) -> rusqlite::Result<State> {
    let c = db();
    let profiles = all(&c, "SELECT id, name, created_at FROM profiles ORDER BY created_at", &[], |r| {
        Ok(Profile { id: r.get(0)?, name: r.get(1)?, created_at: r.get(2)? })
    })?;
    let profile_id =
        profiles.iter().find(|p| p.id == requested).or(profiles.first()).map(|p| p.id.clone()).unwrap_or_default();
    let mine = "(SELECT id FROM portfolios WHERE profile_id = ?1)";
    let arg = [profile_id.clone()];
    let portfolios = all(
        &c,
        "SELECT id, profile_id, name, cash, created_at FROM portfolios WHERE profile_id = ?1 ORDER BY created_at, rowid",
        &arg,
        |r| Ok(Portfolio { id: r.get(0)?, profile_id: r.get(1)?, name: r.get(2)?, cash: r.get(3)?, created_at: r.get(4)? }),
    )?;
    let positions = all(&c, &format!("{POSITION} WHERE portfolio_id IN {mine} ORDER BY opened_at DESC"), &arg, Position::read)?;
    let events = all(
        &c,
        &format!(
            "SELECT id, position_id, portfolio_id, ts, qty, exit_price, pnl_native, pnl_currency, pnl_usd, fees_usd,
               symbol, kind, quote, side, leverage, entry FROM pnl_events WHERE portfolio_id IN {mine} ORDER BY ts DESC"
        ),
        &arg,
        |r| {
            Ok(Event {
                id: r.get(0)?, position_id: r.get(1)?, portfolio_id: r.get(2)?, ts: r.get(3)?, qty: r.get(4)?,
                exit_price: r.get(5)?, pnl_native: r.get(6)?, pnl_currency: r.get(7)?, pnl_usd: r.get(8)?,
                fees_usd: r.get(9)?, symbol: r.get(10)?, kind: r.get(11)?, quote: r.get(12)?, side: r.get(13)?,
                leverage: r.get(14)?, entry: r.get(15)?,
            })
        },
    )?;
    drop(c);

    let prices = get_prices(positions.iter().filter(|p| p.status == "open").map(|p| price_key(&p.kind, &p.symbol)).collect());
    let mut missing: Vec<String> = Vec::new();
    let positions: Vec<View> = positions
        .into_iter()
        .map(|p| {
            if p.status != "open" {
                return p.view(None);
            }
            let price = prices.get(&price_key(&p.kind, &p.symbol)).copied().flatten();
            if price.is_none() && !missing.contains(&p.symbol) {
                missing.push(p.symbol.clone());
            }
            p.view(price)
        })
        .collect();

    let c = db();
    let now = now_iso();
    let bucket = &now[..13];
    for pf in &portfolios {
        let open: Vec<&View> =
            positions.iter().filter(|v| v.position.portfolio_id == pf.id && v.position.status == "open").collect();
        // A day needs every price of the profile, or its total would be missing a sub-portfolio.
        if missing.is_empty() {
            let assets = open.iter().map(|v| v.asset()).collect();
            history::record(&c, &pf.id, &now, pf.cash, open.iter().map(|v| v.value_usd).sum(), &assets)?;
        }
        if open.iter().any(|v| v.price.is_none()) {
            continue; // don't record a snapshot with stale data
        }
        let realized: f64 = events.iter().filter(|e| e.portfolio_id == pf.id).map(|e| e.pnl_usd - e.fees_usd).sum();
        // The portfolio may have been deleted while prices were loading.
        c.execute(
            "INSERT INTO snapshots (portfolio_id, bucket, value_usd, unrealized_usd, realized_usd)
             SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM portfolios WHERE id = ?1)
             ON CONFLICT(portfolio_id, bucket) DO UPDATE SET value_usd = excluded.value_usd,
               unrealized_usd = excluded.unrealized_usd, realized_usd = excluded.realized_usd",
            params![
                pf.id,
                bucket,
                open.iter().map(|v| v.value_usd).sum::<f64>(),
                open.iter().map(|v| v.pnl_usd).sum::<f64>(),
                realized
            ],
        )?;
    }

    let days_ago = |d: i64| iso(Utc::now() - Duration::days(d))[..13].to_string();
    let snapshots = all(
        &c,
        &format!(
            "SELECT portfolio_id, bucket, value_usd, unrealized_usd, realized_usd FROM snapshots
             WHERE portfolio_id IN {mine} AND bucket >= ?2
             UNION ALL
             SELECT portfolio_id, MAX(bucket), value_usd, unrealized_usd, realized_usd FROM snapshots
             WHERE portfolio_id IN {mine} AND bucket >= ?3 AND bucket < ?2
             GROUP BY portfolio_id, substr(bucket, 1, 10)
             ORDER BY 2"
        ),
        &[profile_id.clone(), days_ago(HOURLY_DAYS), days_ago(365)],
        |r| {
            Ok(Snapshot {
                portfolio_id: r.get(0)?, bucket: r.get(1)?, value_usd: r.get(2)?, unrealized_usd: r.get(3)?, realized_usd: r.get(4)?,
            })
        },
    )?;

    Ok(State { profiles, profile_id, portfolios, positions, events, snapshots, prices_at: now_iso(), missing_prices: missing })
}

pub enum Fail {
    Bad(&'static str),
    Db(rusqlite::Error),
}

impl From<rusqlite::Error> for Fail {
    fn from(e: rusqlite::Error) -> Self {
        Fail::Db(e)
    }
}

fn check(ok: bool, msg: &'static str) -> Result<(), Fail> {
    if ok { Ok(()) } else { Err(Fail::Bad(msg)) }
}

/// Applies one user action to the database.
pub fn act(a: &Value) -> Result<Value, Fail> {
    let s = |k: &str| a[k].as_str().unwrap_or("");
    let positive = |k: &str, msg| a[k].as_f64().filter(|n| *n > 0.0).ok_or(Fail::Bad(msg));
    let name = |k: &str, msg| Some(s(k).trim()).filter(|n| (1..=80).contains(&n.chars().count())).ok_or(Fail::Bad(msg));
    let or_now = |k: &str| if s(k).is_empty() { now_iso() } else { s(k).to_string() };
    let id = s("id");
    let mut c = db();

    let open_position = |c: &Connection| -> Result<Position, Fail> {
        c.query_row(&format!("{POSITION} WHERE id = ?"), [id], Position::read)
            .optional()?
            .filter(|p| p.status == "open")
            .ok_or(Fail::Bad("Posición no encontrada"))
    };
    let done = Ok(json!({ "ok": true }));

    match s("type") {
        "createProfile" => {
            let n = name("name", "Nombre inválido")?;
            let id = uid();
            let tx = c.transaction()?;
            tx.execute("INSERT INTO profiles (id, name, created_at) VALUES (?, ?, ?)", [&id, n, &now_iso()])?;
            tx.execute(
                "INSERT INTO portfolios (id, profile_id, name, created_at) VALUES (?, ?, 'Personal', ?)",
                [&uid(), &id, &now_iso()],
            )?;
            tx.commit()?;
            return Ok(json!({ "id": id }));
        }
        "renameProfile" => {
            c.execute("UPDATE profiles SET name = ? WHERE id = ?", [name("name", "Nombre inválido")?, id])?;
        }
        "deleteProfile" => {
            let n: i64 = c.query_row("SELECT COUNT(*) FROM profiles", [], |r| r.get(0))?;
            check(n > 1, "Debe existir al menos un perfil")?;
            c.execute("DELETE FROM profiles WHERE id = ?", [id])?;
        }
        "createPortfolio" => {
            let n = name("name", "Nombre inválido")?;
            let id = uid();
            c.execute(
                "INSERT INTO portfolios (id, profile_id, name, created_at) VALUES (?, ?, ?, ?)",
                [&id, s("profileId"), n, &now_iso()],
            )?;
            return Ok(json!({ "id": id }));
        }
        "renamePortfolio" => {
            c.execute("UPDATE portfolios SET name = ? WHERE id = ?", [name("name", "Nombre inválido")?, id])?;
        }
        "setCash" => {
            let cash = a["cash"].as_f64().filter(|n| *n >= 0.0).ok_or(Fail::Bad("Monto inválido"))?;
            c.execute("UPDATE portfolios SET cash = ? WHERE id = ?", params![cash, id])?;
        }
        "addCash" => {
            // Incremented in SQL so it adds to the stored balance, not to what the client last saw.
            let amount = positive("amount", "Monto inválido")?;
            c.execute("UPDATE portfolios SET cash = ROUND(cash + ?, 2) WHERE id = ?", params![amount, id])?;
        }
        "deletePortfolio" => {
            c.execute("DELETE FROM portfolios WHERE id = ?", [id])?;
        }

        "addPosition" => {
            let kind = s("kind");
            check(["crypto", "stock", "perp"].contains(&kind), "Tipo inválido")?;
            let symbol = name("symbol", "Símbolo requerido")?.to_uppercase();
            let qty = positive("qty", "Cantidad inválida")?;
            let entry = positive("entry", "Precio de entrada inválido")?;
            let perp = kind == "perp";
            let quote = match s("quote").trim() {
                _ if !perp => "USD".into(),
                "" => "USDT".into(),
                q => q.to_uppercase(),
            };
            let side = if perp && s("side") == "short" { "short" } else { "long" };
            let leverage = if perp { a["leverage"].as_f64().unwrap_or(1.0).clamp(1.0, 200.0) } else { 1.0 };
            let id = uid();
            c.execute(
                "INSERT INTO positions (id, portfolio_id, kind, symbol, quote, side, qty, entry, leverage, status, opened_at, note)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)",
                params![id, s("portfolioId"), kind, symbol, quote, side, qty, entry, leverage, or_now("openedAt"), a["note"].as_str()],
            )?;
            return Ok(json!({ "id": id }));
        }

        "increasePosition" => {
            let p = open_position(&c)?;
            let qty = positive("qty", "Cantidad inválida")?;
            let price = positive("price", "Precio inválido")?;
            // Realized pnl_events keep their own entry, so history is untouched.
            c.execute(
                "UPDATE positions SET qty = ?, entry = ? WHERE id = ?",
                params![p.qty + qty, p.average_entry(qty, price), id],
            )?;
        }

        "closePosition" => {
            let p = open_position(&c)?;
            let price = positive("price", "Precio de salida inválido")?;
            let qty = positive("qty", "Cantidad a cerrar inválida")?;
            check(qty <= p.qty * (1.0 + 1e-9), "Cantidad a cerrar inválida")?;
            let qty = qty.min(p.qty);
            let pnl = p.pnl(price, qty);
            let fees = a["fees"].as_f64().unwrap_or(0.0).max(0.0);
            let ts = or_now("closedAt");
            let tx = c.transaction()?;
            tx.execute(
                "INSERT INTO pnl_events (id, position_id, portfolio_id, ts, qty, exit_price, pnl_native, pnl_currency, pnl_usd,
                   fees_usd, symbol, kind, quote, side, leverage, entry)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                params![
                    uid(), p.id, p.portfolio_id, ts, qty, price, pnl, p.currency(), p.to_usd(pnl, price), fees, p.symbol,
                    p.kind, p.quote, p.side, p.leverage, p.entry
                ],
            )?;
            let remaining = p.qty - qty;
            if remaining <= p.qty * 1e-9 {
                tx.execute("UPDATE positions SET status = 'closed', closed_at = ? WHERE id = ?", [&ts, &p.id])?;
            } else {
                tx.execute("UPDATE positions SET qty = ? WHERE id = ?", params![remaining, p.id])?;
            }
            tx.commit()?;
            return Ok(json!({ "ok": true, "pnl": pnl, "inverse": p.inverse() }));
        }

        // Realized PnL events are kept on purpose: deleting a position never erases booked PnL.
        "deletePosition" => {
            c.execute("DELETE FROM positions WHERE id = ?", [id])?;
        }
        "deleteEvent" => {
            c.execute("DELETE FROM pnl_events WHERE id = ?", [id])?;
        }
        _ => return Err(Fail::Bad("Acción desconocida")),
    }
    done
}
