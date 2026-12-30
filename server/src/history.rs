//! Net worth history: what each sub-portfolio held on each day, with its cash and prices.
use rusqlite::{params, Connection};
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize)]
pub struct Day {
    /// UTC day, the key to ask for its assets.
    day: String,
    /// When it was last saved, so the web app can show the local date.
    at: String,
    cash: f64,
    value_usd: f64,
}

/// Saves the day of `at`, replacing what an earlier reading of the same day left.
pub fn record(c: &Connection, portfolio_id: &str, at: &str, cash: f64, value_usd: f64, assets: &Value) -> rusqlite::Result<()> {
    // The portfolio may have been deleted while prices were loading.
    c.execute(
        "INSERT INTO net_worth_days (portfolio_id, day, at, cash, value_usd, assets)
         SELECT ?1, substr(?2, 1, 10), ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM portfolios WHERE id = ?1)
         ON CONFLICT(portfolio_id, day) DO UPDATE SET at = excluded.at, cash = excluded.cash,
           value_usd = excluded.value_usd, assets = excluded.assets",
        params![portfolio_id, at, cash, value_usd, assets.to_string()],
    )?;
    Ok(())
}

/// An empty `portfolio` means every sub-portfolio of the profile.
const SCOPE: &str = "portfolio_id IN (SELECT id FROM portfolios WHERE profile_id = ?1 AND (?2 = '' OR id = ?2))";

/// Totals of every saved day, newest first.
pub fn days(c: &Connection, profile: &str, portfolio: &str) -> rusqlite::Result<Vec<Day>> {
    c.prepare(&format!(
        "SELECT day, MAX(at), SUM(cash), SUM(value_usd) FROM net_worth_days WHERE {SCOPE} GROUP BY day ORDER BY day DESC"
    ))?
    .query_map([profile, portfolio], |r| Ok(Day { day: r.get(0)?, at: r.get(1)?, cash: r.get(2)?, value_usd: r.get(3)? }))?
    .collect()
}

/// The positions that were open on one day.
pub fn assets(c: &Connection, profile: &str, portfolio: &str, day: &str) -> rusqlite::Result<Vec<Value>> {
    let saved: Vec<String> = c
        .prepare(&format!("SELECT assets FROM net_worth_days WHERE {SCOPE} AND day = ?3"))?
        .query_map([profile, portfolio, day], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(saved.iter().flat_map(|s| serde_json::from_str::<Vec<Value>>(s).unwrap_or_default()).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn keeps_the_last_reading_of_each_day() {
        let c = crate::db::open().unwrap();
        c.execute_batch(
            "INSERT INTO profiles VALUES ('me', 'Me', ''), ('other', 'Other', '');
             INSERT INTO portfolios (id, profile_id, name, created_at) VALUES ('a', 'me', 'A', ''), ('b', 'me', 'B', ''), ('c', 'other', 'C', '');",
        )
        .unwrap();
        let save = |id, at, cash, value, symbol| record(&c, id, at, cash, value, &json!([{ "symbol": symbol }])).unwrap();
        save("a", "2026-01-01T10:00:00.000Z", 5.0, 100.0, "BTC");
        save("a", "2026-01-01T22:00:00.000Z", 6.0, 110.0, "ETH");
        save("b", "2026-01-01T22:00:00.000Z", 1.0, 20.0, "VOO");
        save("a", "2026-01-02T09:00:00.000Z", 6.0, 120.0, "SOL");
        save("c", "2026-01-02T09:00:00.000Z", 9.0, 999.0, "XRP");
        save("gone", "2026-01-02T09:00:00.000Z", 9.0, 999.0, "XRP");

        let read = |portfolio| -> Vec<_> {
            days(&c, "me", portfolio).unwrap().into_iter().map(|d| (d.day, d.at[11..13].to_string(), d.cash, d.value_usd)).collect()
        };
        let row = |day: &str, hour: &str, cash, value| (day.to_string(), hour.to_string(), cash, value);
        assert_eq!(read(""), [row("2026-01-02", "09", 6.0, 120.0), row("2026-01-01", "22", 7.0, 130.0)]);
        assert_eq!(read("b"), [row("2026-01-01", "22", 1.0, 20.0)]);
        assert_eq!(read("c"), []);

        let mut held = assets(&c, "me", "", "2026-01-01").unwrap();
        held.sort_by_key(|v| v["symbol"].to_string());
        assert_eq!(held, [json!({ "symbol": "ETH" }), json!({ "symbol": "VOO" })]);
    }
}
