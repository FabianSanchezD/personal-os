use crate::db::DATA_DIR;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use ureq::Agent;

pub const STABLES: [&str; 5] = ["USD", "USDT", "USDC", "FDUSD", "DAI"];
const UA: &str = "Mozilla/5.0 portfolio-tracker";
const PRICE_TTL_MS: i64 = 15_000;
const CHART_TTL_MS: i64 = 60_000;
const ICON_MISS_TTL_MS: i64 = 6 * 3_600_000;

pub static AGENT: LazyLock<Agent> = LazyLock::new(|| {
    // Deprecated for lacking post-quantum key exchange; the alternative is a second crypto library of 0.7 MB.
    // Fails only if it is already set.
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(12)))
        .http_status_as_error(false)
        .max_idle_connections(4)
        .max_idle_connections_per_host(1)
        .max_idle_age(Duration::from_secs(25))
        .build()
        .new_agent()
});

pub fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

/// Percent-encodes everything outside the unreserved set.
pub fn enc(s: &str) -> String {
    s.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

fn get_json(url: &str) -> Option<Value> {
    let mut res = AGENT.get(url).header("User-Agent", UA).call().ok()?;
    if !res.status().is_success() {
        return None;
    }
    serde_json::from_slice(&res.body_mut().with_config().limit(5_000_000).read_to_vec().ok()?).ok()
}

fn num(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_str()?.parse().ok())
}

/// Runs `f` over `items` on at most `width` threads, keeping order.
pub fn parallel<T: Sync, R: Send>(items: &[T], width: usize, f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let next = std::sync::atomic::AtomicUsize::new(0);
    let mut out: Vec<(usize, R)> = std::thread::scope(|s| {
        let workers: Vec<_> = (0..width.min(items.len()))
            .map(|_| {
                s.spawn(|| {
                    let mut mine = Vec::new();
                    loop {
                        let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let Some(item) = items.get(i) else { return mine };
                        mine.push((i, f(item)));
                    }
                })
            })
            .collect();
        workers.into_iter().flat_map(|w| w.join().unwrap_or_default()).collect()
    });
    out.sort_by_key(|(i, _)| *i);
    out.into_iter().map(|(_, r)| r).collect()
}

// ---- prices ----

static PRICES: LazyLock<Mutex<HashMap<String, (Option<f64>, i64)>>> = LazyLock::new(Default::default);

pub fn price_key(kind: &str, symbol: &str) -> String {
    format!("{}:{}", if kind == "stock" { "stock" } else { "crypto" }, symbol.to_uppercase())
}

fn crypto_price(sym: &str) -> Option<f64> {
    if STABLES.contains(&sym) {
        return Some(1.0);
    }
    let s = enc(sym);
    get_json(&format!("https://api.binance.com/api/v3/ticker/price?symbol={s}USDT"))
        .and_then(|j| num(&j["price"]))
        .or_else(|| get_json(&format!("https://api.coinbase.com/v2/prices/{s}-USD/spot")).and_then(|j| num(&j["data"]["amount"])))
        .or_else(|| {
            let j = get_json(&format!("https://api.kraken.com/0/public/Ticker?pair={s}USD"))?;
            num(&j["result"].as_object()?.values().next()?["c"][0])
        })
}

fn stock_price(sym: &str) -> Option<f64> {
    let j = get_json(&format!("https://query1.finance.yahoo.com/v8/finance/chart/{}?range=1d&interval=1d", enc(sym)))?;
    j["chart"]["result"][0]["meta"]["regularMarketPrice"].as_f64()
}

/// One Binance request for every symbol. Fails as a whole when any symbol isn't listed there.
fn binance_batch(symbols: &[&str]) -> Option<HashMap<String, f64>> {
    let list = symbols.iter().map(|s| format!("\"{s}USDT\"")).collect::<Vec<_>>().join(",");
    let j = get_json(&format!("https://api.binance.com/api/v3/ticker/price?symbols={}", enc(&format!("[{list}]"))))?;
    j.as_array()?
        .iter()
        .map(|t| Some((format!("crypto:{}", t["symbol"].as_str()?.strip_suffix("USDT")?), num(&t["price"])?)))
        .collect()
}

/// Prices in USD keyed "crypto:BTC" / "stock:AAPL" (None when unavailable).
pub fn get_prices(mut keys: Vec<String>) -> HashMap<String, Option<f64>> {
    keys.sort();
    keys.dedup();
    let now = now_ms();
    let stale: Vec<String> = {
        let c = PRICES.lock().unwrap_or_else(|e| e.into_inner());
        keys.iter().filter(|k| !c.get(*k).is_some_and(|(p, at)| p.is_some() && now - at < PRICE_TTL_MS)).cloned().collect()
    };
    if !stale.is_empty() {
        let coins: Vec<&str> = stale.iter().filter_map(|k| k.strip_prefix("crypto:")).filter(|s| !STABLES.contains(s)).collect();
        let batch = if coins.len() > 1 { binance_batch(&coins).unwrap_or_default() } else { HashMap::new() };
        let fresh = parallel(&stale, 4, |k| {
            batch.get(k).copied().or_else(|| match k.split_once(':') {
                Some(("stock", s)) => stock_price(s),
                Some((_, s)) => crypto_price(s),
                None => None,
            })
        });
        let mut c = PRICES.lock().unwrap_or_else(|e| e.into_inner());
        c.retain(|_, (_, at)| now - *at < 86_400_000);
        for (k, p) in stale.into_iter().zip(fresh) {
            // Keep a stale value rather than dropping to null on a transient failure.
            let p = p.or_else(|| c.get(&k).and_then(|(p, _)| *p));
            c.insert(k, (p, now));
        }
    }
    let c = PRICES.lock().unwrap_or_else(|e| e.into_inner());
    keys.into_iter().map(|k| { let p = c.get(&k).and_then(|(p, _)| *p); (k, p) }).collect()
}

// ---- charts ----

#[derive(Serialize, Clone)]
pub struct Point {
    t: i64,
    v: f64,
}

static CHARTS: LazyLock<Mutex<HashMap<String, (i64, Vec<Point>)>>> = LazyLock::new(Default::default);

/// Binance interval and count, Coinbase granularity, hours covered, Yahoo range and interval.
type Spec = (&'static str, u32, u32, i64, &'static str, &'static str);

fn spec(range: &str) -> Option<Spec> {
    Some(match range {
        "1D" => ("5m", 288, 300, 24, "1d", "5m"),
        "1S" => ("1h", 168, 3600, 168, "5d", "30m"),
        "1M" => ("4h", 180, 21600, 720, "1mo", "1d"),
        "3M" => ("12h", 180, 86400, 2160, "3mo", "1d"),
        "1A" => ("1d", 365, 86400, 8760, "1y", "1d"),
        _ => return None,
    })
}

fn crypto_chart(sym: &str, s: Spec) -> Option<Vec<Point>> {
    let now = now_ms();
    let binance = get_json(&format!("https://api.binance.com/api/v3/klines?symbol={}USDT&interval={}&limit={}", enc(sym), s.0, s.1));
    if let Some(rows) = binance.as_ref().and_then(Value::as_array).filter(|r| !r.is_empty()) {
        // The last candle is still open, so its close time lies in the future.
        return rows.iter().map(|r| Some(Point { t: r[6].as_i64()?.min(now), v: num(&r[4])? })).collect();
    }
    // Coinbase returns [time, low, high, open, close, volume], newest first.
    let j = get_json(&format!("https://api.exchange.coinbase.com/products/{}-USD/candles?granularity={}", enc(sym), s.2))?;
    let from = now - s.3 * 3_600_000;
    let mut out: Vec<Point> = j.as_array()?.iter().filter_map(|r| Some(Point { t: r[0].as_i64()? * 1000, v: num(&r[4])? })).collect();
    out.retain(|p| p.t >= from);
    out.reverse();
    Some(out)
}

fn stock_chart(sym: &str, s: Spec) -> Option<Vec<Point>> {
    let j = get_json(&format!("https://query1.finance.yahoo.com/v8/finance/chart/{}?range={}&interval={}", enc(sym), s.4, s.5))?;
    let r = &j["chart"]["result"][0];
    let close = &r["indicators"]["quote"][0]["close"];
    let times = r["timestamp"].as_array()?;
    Some(times.iter().enumerate().filter_map(|(i, t)| Some(Point { t: t.as_i64()? * 1000, v: close[i].as_f64()? })).collect())
}

/// None for an unknown range; an empty list when no provider has data.
pub fn get_chart(kind: &str, symbol: &str, range: &str) -> Option<Vec<Point>> {
    let s = spec(range)?;
    let key = format!("{}:{range}", price_key(kind, symbol));
    let now = now_ms();
    let cached = CHARTS.lock().unwrap_or_else(|e| e.into_inner()).get(&key).cloned();
    if let Some((at, points)) = &cached {
        if now - at < CHART_TTL_MS {
            return Some(points.clone());
        }
    }
    let Some(points) = (if kind == "stock" { stock_chart(symbol, s) } else { crypto_chart(symbol, s) }) else {
        return Some(cached.map_or_else(Vec::new, |(_, p)| p));
    };
    let mut c = CHARTS.lock().unwrap_or_else(|e| e.into_inner());
    c.retain(|_, (at, _)| now - *at < 10 * CHART_TTL_MS);
    c.insert(key, (now, points.clone()));
    Some(points)
}

// ---- icons ----

static MISSES: LazyLock<Mutex<HashMap<String, i64>>> = LazyLock::new(Default::default);

/// Asset logos, downloaded once and then served from data/icons.
pub fn get_icon(kind: &str, symbol: &str) -> Option<Vec<u8>> {
    let symbol = symbol.to_uppercase();
    let ok = (1..=12).contains(&symbol.len())
        && symbol.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        && symbol.as_bytes()[0].is_ascii_alphanumeric();
    if !ok {
        return None;
    }
    let stock = kind == "stock";
    let name = format!("{}-{symbol}.png", if stock { "stock" } else { "crypto" });
    let dir = DATA_DIR.join("icons");
    if let Ok(b) = std::fs::read(dir.join(&name)) {
        return Some(b);
    }
    let mut misses = MISSES.lock().unwrap_or_else(|e| e.into_inner());
    misses.retain(|_, at| now_ms() - *at < ICON_MISS_TTL_MS);
    if misses.contains_key(&name) {
        return None;
    }
    drop(misses);
    let url = if stock {
        format!("https://financialmodelingprep.com/image-stock/{symbol}.png")
    } else {
        format!("https://assets.coincap.io/assets/icons/{}@2x.png", symbol.to_lowercase())
    };
    let body = AGENT
        .get(&url)
        .call()
        .ok()
        .filter(|r| r.status().is_success())
        .and_then(|mut r| r.body_mut().with_config().limit(500_000).read_to_vec().ok())
        .filter(|b| b.starts_with(b"\x89PNG"));
    match &body {
        Some(b) => {
            std::fs::create_dir_all(&dir).ok();
            std::fs::write(dir.join(&name), b).ok();
        }
        None => {
            MISSES.lock().unwrap_or_else(|e| e.into_inner()).insert(name, now_ms());
        }
    }
    body
}
