use crate::db::{db, iso};
use crate::net::{enc, now_ms, parallel, AGENT};
use crate::rank::{classify, rank, Item, Row};
use crate::rss::{parse_date, parse_feed};
use chrono::{Duration, Utc};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Mutex;

const POLL_MS: i64 = 15 * 60_000;
const MIN_REFRESH_MS: i64 = 60_000;
const KEEP_DAYS: i64 = 30;
const FRONT_DAYS: i64 = 4;
const MAX_FEED_BYTES: u64 = 4_000_000;

struct Feed {
    url: String,
    source: &'static str,
    /// None for general business feeds, whose stories are classified one by one.
    category: Option<&'static str>,
    symbol: Option<String>,
}

const FEEDS: [(&str, &str, Option<&str>); 15] = [
    ("https://www.federalreserve.gov/feeds/press_all.xml", "Fed", Some("macro")),
    ("https://www.ecb.europa.eu/rss/press.html", "ECB", Some("macro")),
    ("https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258", "CNBC", Some("macro")),
    ("https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114", "CNBC", None),
    ("https://feeds.content.dowjones.io/public/rss/RSSMarketsMain", "WSJ", None),
    ("https://feeds.content.dowjones.io/public/rss/mw_topstories", "MarketWatch", None),
    ("https://feeds.bbci.co.uk/news/business/rss.xml", "BBC", None),
    ("https://www.theblock.co/rss.xml", "The Block", Some("crypto")),
    ("https://cointelegraph.com/rss", "Cointelegraph", Some("crypto")),
    ("https://decrypt.co/feed", "Decrypt", Some("crypto")),
    ("https://techcrunch.com/category/artificial-intelligence/feed/", "TechCrunch", Some("ai")),
    ("https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", "The Verge", Some("ai")),
    ("https://openai.com/news/rss.xml", "OpenAI", Some("ai")),
    ("https://arstechnica.com/ai/feed/", "Ars Technica", Some("ai")),
    ("https://www.technologyreview.com/topic/artificial-intelligence/feed", "MIT Tech Review", Some("ai")),
];

fn held(filter: &str) -> rusqlite::Result<Vec<String>> {
    let c = db();
    let mut q = c.prepare(&format!("SELECT DISTINCT symbol FROM positions WHERE status = 'open' {filter}"))?;
    let rows = q.query_map([], |r| r.get(0))?.collect();
    rows
}

fn active_feeds() -> rusqlite::Result<Vec<Feed>> {
    let fixed = FEEDS.iter().map(|(url, source, category)| Feed { url: url.to_string(), source, category: *category, symbol: None });
    let stocks = held("AND kind = 'stock'")?.into_iter().map(|s| Feed {
        url: format!("https://feeds.finance.yahoo.com/rss/2.0/headline?s={}&region=US&lang=en-US", enc(&s)),
        source: "Yahoo",
        category: None,
        symbol: Some(s),
    });
    Ok(fixed.chain(stocks).collect())
}

/// The same story keeps its id when only tracking parameters change.
fn story_id(url: &str) -> String {
    let base = url.split('#').next().unwrap_or(url);
    let tracking = |p: &&str| {
        let k = p.split('=').next().unwrap_or("").to_ascii_lowercase();
        k.starts_with("utm_") || k.starts_with("at_") || ["mod", "src", "tsrc", ".tsrc"].contains(&k.as_str())
    };
    let clean = match base.split_once('?') {
        Some((path, query)) => {
            let kept: Vec<&str> = query.split('&').filter(|p| !tracking(p)).collect();
            if kept.is_empty() { path.to_string() } else { format!("{path}?{}", kept.join("&")) }
        }
        None => base.to_string(),
    };
    sha1_smol::Sha1::from(clean).digest().to_string()[..16].to_string()
}

fn poll_feed(feed: &Feed) -> rusqlite::Result<()> {
    let prev: Option<(Option<String>, Option<String>)> = db()
        .query_row("SELECT etag, last_modified FROM news_feeds WHERE url = ?", [&feed.url], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let (etag, modified) = prev.unwrap_or_default();
    let now = Utc::now();
    let save = |etag: Option<&str>, modified: Option<&str>, ok: bool, error: Option<&str>| {
        db().execute(
            "INSERT INTO news_feeds (url, source, etag, last_modified, ok_at, error) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(url) DO UPDATE SET etag = excluded.etag, last_modified = excluded.last_modified,
               ok_at = COALESCE(excluded.ok_at, ok_at), error = excluded.error",
            params![feed.url, feed.source, etag, modified, ok.then(|| iso(now)), error],
        )
    };

    match fetch(feed, etag.as_deref(), modified.as_deref()) {
        Ok(None) => save(etag.as_deref(), modified.as_deref(), true, None)?,
        Err(e) => save(etag.as_deref(), modified.as_deref(), false, Some(&e))?,
        Ok(Some((items, new_etag, new_modified))) => {
            {
                let mut c = db();
                let tx = c.transaction()?;
                {
                    let mut insert = tx.prepare(
                        "INSERT INTO news (id, url, title, summary, source, category, feed_symbol, published_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                         ON CONFLICT(id) DO UPDATE SET title = excluded.title, summary = excluded.summary, category = excluded.category",
                    )?;
                    for it in items.iter().filter(|i| i.published > now - Duration::days(KEEP_DAYS)) {
                        let category = feed.category.unwrap_or_else(|| classify(&it.title));
                        // A feed with a wrong clock must not pin its story to the top.
                        let at = iso(it.published.min(now));
                        insert.execute(params![story_id(&it.url), it.url, it.title, it.summary, feed.source, category, feed.symbol, at])?;
                    }
                }
                tx.commit()?;
            }
            save(new_etag.as_deref(), new_modified.as_deref(), true, None)?
        }
    };
    Ok(())
}

type Fetched = (Vec<crate::rss::FeedItem>, Option<String>, Option<String>);

/// None when the feed hasn't changed since the last poll.
fn fetch(feed: &Feed, etag: Option<&str>, modified: Option<&str>) -> Result<Option<Fetched>, String> {
    let mut req = AGENT.get(&feed.url).header("User-Agent", "Mozilla/5.0 (Macintosh) NewsReader/1.0");
    if let Some(v) = etag {
        req = req.header("If-None-Match", v);
    }
    if let Some(v) = modified {
        req = req.header("If-Modified-Since", v);
    }
    let mut res = req.call().map_err(|e| e.to_string())?;
    if res.status().as_u16() == 304 {
        return Ok(None);
    }
    if !res.status().is_success() {
        return Err(format!("HTTP {}", res.status().as_u16()));
    }
    let header = |n: &str| res.headers().get(n).and_then(|v| v.to_str().ok()).map(String::from);
    let validators = (header("etag"), header("last-modified"));
    let body = res.body_mut().with_config().limit(MAX_FEED_BYTES).read_to_vec().map_err(|e| e.to_string())?;
    let items = parse_feed(&String::from_utf8_lossy(&body), 60);
    if items.is_empty() {
        return Err("feed sin noticias legibles".into());
    }
    Ok(Some((items, validators.0, validators.1)))
}

static LAST_RUN: AtomicI64 = AtomicI64::new(0);
static RUNNING: Mutex<()> = Mutex::new(());

/// Polls every feed when the last run is older than `max_age_ms`. Callers arriving mid-run wait for it.
fn refresh(max_age_ms: i64) -> rusqlite::Result<()> {
    let _one_at_a_time = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
    if LAST_RUN.load(Ordering::Relaxed) == 0 {
        // After a restart, continue from the stored poll time instead of downloading again.
        let last: Option<String> = db().query_row("SELECT MAX(ok_at) FROM news_feeds", [], |r| r.get(0))?;
        LAST_RUN.store(last.and_then(|s| parse_date(&s)).map_or(1, |d| d.timestamp_millis()), Ordering::Relaxed);
    }
    if now_ms() - LAST_RUN.load(Ordering::Relaxed) < max_age_ms.max(MIN_REFRESH_MS) {
        return Ok(());
    }
    for r in parallel(&active_feeds()?, 4, poll_feed) {
        r?;
    }
    db().execute("DELETE FROM news WHERE published_at < ?", [iso(Utc::now() - Duration::days(KEEP_DAYS))])?;
    LAST_RUN.store(now_ms(), Ordering::Relaxed);
    Ok(())
}

pub fn refresh_if_due() -> rusqlite::Result<()> {
    refresh(POLL_MS)
}

pub fn refresh_now() -> rusqlite::Result<()> {
    refresh(0)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct News {
    items: Vec<Item>,
    updated_at: Option<String>,
    feeds_ok: usize,
    feeds_total: usize,
    failing: Vec<String>,
}

pub fn read(query: &str) -> rusqlite::Result<News> {
    let days = if query.is_empty() { FRONT_DAYS } else { KEEP_DAYS };
    let since = iso(Utc::now() - Duration::days(days));
    let like = format!("%{}%", query.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"));
    let urls: Vec<String> = active_feeds()?.into_iter().map(|f| f.url).collect();
    let symbols = held("")?;

    let (rows, feeds) = {
        let c = db();
        let mut q = c.prepare(
            r"SELECT id, url, title, summary, source, category, feed_symbol, published_at, read_at IS NOT NULL FROM news
              WHERE published_at >= ?1 AND (title LIKE ?2 ESCAPE '\' OR summary LIKE ?2 ESCAPE '\' OR source LIKE ?2 ESCAPE '\')
              ORDER BY published_at DESC LIMIT 800",
        )?;
        let rows = q
            .query_map([&since, &like], |r| {
                Ok(Row {
                    id: r.get(0)?, url: r.get(1)?, title: r.get(2)?, summary: r.get(3)?, source: r.get(4)?,
                    category: r.get(5)?, feed_symbol: r.get(6)?, published_at: r.get(7)?, read: r.get(8)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut q = c.prepare("SELECT url, source, ok_at, error FROM news_feeds")?;
        let feeds = q
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
            .collect::<rusqlite::Result<Vec<(String, String, Option<String>, Option<String>)>>>()?;
        (rows, feeds)
    };

    let feeds: Vec<_> = feeds.into_iter().filter(|f| urls.contains(&f.0)).collect();
    let mut failing: Vec<String> = feeds.iter().filter(|f| f.3.is_some()).map(|f| f.1.clone()).collect();
    let feeds_ok = feeds.len() - failing.len();
    failing.dedup();
    let mut items = rank(rows, &symbols, now_ms());
    items.truncate(300);
    Ok(News { items, updated_at: feeds.into_iter().filter_map(|f| f.2).max(), feeds_ok, feeds_total: urls.len(), failing })
}

pub fn mark_read(id: &str) -> rusqlite::Result<()> {
    db().execute("UPDATE news SET read_at = COALESCE(read_at, ?) WHERE id = ?", [&crate::db::now_iso(), id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::story_id;

    #[test]
    fn tracking_parameters_do_not_change_the_id() {
        assert_eq!(story_id("https://a.test/x?utm_source=rss&mod=y#top"), story_id("https://a.test/x"));
        assert_ne!(story_id("https://a.test/x?id=1&utm_source=rss"), story_id("https://a.test/x?id=2"));
    }
}
