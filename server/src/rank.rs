use regex_lite::Regex;
use serde::Serialize;
use std::collections::HashMap;
use std::hash::{BuildHasher, BuildHasherDefault, DefaultHasher};
use std::sync::{LazyLock, Mutex};

macro_rules! re {
    ($name:ident, $pattern:expr) => {
        static $name: LazyLock<Regex> = LazyLock::new(|| Regex::new($pattern).unwrap());
    };
}

re!(CRYPTO, r"(?i)\b(bitcoin|btc|crypto\w*|ethereum|ether|stablecoins?|blockchain|solana|xrp|defi|token(s|ized|ization)?|coinbase|binance)\b");
re!(AI, r"\b(AI|A\.I\.|OpenAI|Anthropic|ChatGPT|Claude|Gemini|LLMs?|Nvidia|DeepSeek|xAI)\b|artificial intelligence|data cent(er|re)s?");
re!(MACRO, r"(?i)\b(fed|federal reserve|fomc|inflation|cpi|pce|ppi|interest rates?|rate (cut|hike)s?|mortgage rates?|jobs report|jobless|payrolls?|unemployment|gdp|recession|tariffs?|treasur(y|ies)|yields?|central banks?|ecb|bank of (england|japan)|oil|opec|trade (war|deal)|deficit|debt ceiling|shutdown|sanctions|dollar|stimulus|econom(y|ic|ies))\b");
re!(WORLD, r"(?i)\b(iran|israel|russia|ukraine|china|taiwan|north korea|gaza|hezbollah|nato|ceasefire|missiles?|nuclear|export (controls?|curbs?)|white house|supreme court|congress|senate|elections?)\b");

re!(RATES, r"(?i)\b(fomc|rate (cut|hike)s?|cuts? rates?|(raises?|holds?) rates?|cpi|pce|inflation|jobs report|payrolls|gdp|recession)\b");
re!(SHOCK, r"(?i)\b(tariffs?|sanctions|war|shutdown|default|bankrupt(cy)?|bailout|antitrust)\b");
re!(LEGAL, r"(?i)\b(hack(ed|ers?)?|exploit(ed)?|breach|sec|etfs?|lawsuit|sues?|ban(s|ned)?|regulat(ion|ors?))\b");
re!(MOVE, r"(?i)\b(crash(es)?|plunges?|plummets?|soars?|surges?|sell-?off|record high|all-time high|liquidat(ed|ions?))\b");
re!(DEAL, r"(?i)\b(launch(es)?|unveils?|releases?|acquires?|acquisition|merger|ipo|earnings|raises \$\S+)\b");

// Advice columns, stock-picking bait and year-end lists: published daily, rarely news.
re!(FIRST_PERSON, r"\b(I|I['’](m|ve|d|ll)|[Mm]y|me)\b");
re!(BAIT, r"(?i)price prediction|should (you|i)\b|better buy|here['’]s (how|why|what)|podcast|sponsored|best .* deals|where will .* be in|history says|quietly|if you(['’]d)? (invested|own)|smartest|no-brainer|retire(d|es|ment)?\b|social security|don['’]t worry");
re!(LISTICLE, r"(?i)\b\d+ (\w+ )?(stocks?|etfs?|reasons|things|ways|biggest)\b|\bthe year in\b|year in review|\b(woman|man|couple|kids?) who\b|build your plan");

/// General business feeds mix topics, so their stories are classified by headline.
pub fn classify(title: &str) -> &'static str {
    if CRYPTO.is_match(title) {
        "crypto"
    } else if AI.is_match(title) {
        "ai"
    } else if MACRO.is_match(title) || WORLD.is_match(title) {
        "macro"
    } else {
        "markets"
    }
}

fn impact(title: &str) -> usize {
    [&RATES, &SHOCK, &LEGAL, &MOVE, &WORLD, &DEAL].iter().filter(|r| r.is_match(title)).count()
}

fn is_noise(title: &str) -> bool {
    [&FIRST_PERSON, &BAIT, &LISTICLE].iter().any(|r| r.is_match(title))
}

/// (impact, is_noise) for a headline. Remembered because the regexes are the costly part of a
/// ranking and the same headlines come back on every request.
fn signals(title: &str) -> (usize, bool) {
    static SEEN: LazyLock<Mutex<HashMap<u64, (u8, bool)>>> = LazyLock::new(Default::default);
    let key = hash(title);
    let seen = || SEEN.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((i, n)) = seen().get(&key) {
        return (*i as usize, *n);
    }
    let v = (impact(title), is_noise(title));
    let mut map = seen();
    if map.len() >= 4000 {
        map.clear();
    }
    map.insert(key, (v.0 as u8, v.1));
    v
}

fn hash(s: &str) -> u64 {
    BuildHasherDefault::<DefaultHasher>::default().hash_one(s)
}

fn weight(source: &str) -> f64 {
    match source {
        "Fed" => 4.0,
        "WSJ" | "CNBC" => 3.0,
        "ECB" | "The Block" | "OpenAI" => 2.5,
        "BBC" | "Cointelegraph" | "The Verge" | "TechCrunch" | "Ars Technica" | "MIT Tech Review" => 2.0,
        "MarketWatch" | "Decrypt" => 1.5,
        "Yahoo" => 0.5,
        _ => 1.0,
    }
}

/// Names a headline would use instead of the ticker.
fn aliases(symbol: &str) -> &'static [&'static str] {
    match symbol {
        "BTC" => &["bitcoin"], "ETH" => &["ethereum", "ether"], "SOL" => &["solana"], "XRP" => &["ripple"],
        "LINK" => &["chainlink"], "XLM" => &["stellar lumens", "stellar network"], "TAO" => &["bittensor"],
        "HYPE" => &["hyperliquid"], "DOGE" => &["dogecoin"], "ADA" => &["cardano"], "AVAX" => &["avalanche"],
        "BNB" => &["binance coin"], "SUI" => &["sui network"], "LTC" => &["litecoin"], "DOT" => &["polkadot"],
        "MSFT" => &["microsoft"], "AAPL" => &["apple"], "NVDA" => &["nvidia"], "GOOGL" | "GOOG" => &["alphabet", "google"],
        "AMZN" => &["amazon"], "META" => &["meta platforms", "facebook"], "TSLA" => &["tesla"], "SOFI" => &["sofi"],
        "AMD" => &["amd"], "COIN" => &["coinbase"], "MSTR" => &["microstrategy"], "PLTR" => &["palantir"],
        "HOOD" => &["robinhood"], "NFLX" => &["netflix"], "QQQ" => &["nasdaq"], "VOO" | "SPY" => &["s&p 500"],
        _ => &[],
    }
}

/// Whether `word` appears in `text` without a letter or digit on either side.
fn has_word(text: &str, word: &str) -> bool {
    let edge = |c: Option<char>| !c.is_some_and(|c| c.is_ascii_alphanumeric());
    text.match_indices(word).any(|(i, w)| edge(text[..i].chars().next_back()) && edge(text[i + w.len()..].chars().next()))
}

fn mentions(symbol: &str, title: &str, lower: &str, feed_symbol: Option<&str>) -> bool {
    let names = aliases(symbol);
    // Tickers are case-sensitive so LINK or SOL don't match everyday words. Without a known
    // company name, trust the ticker feed the story came from.
    (symbol.len() > 1 && has_word(title, symbol))
        || names.iter().any(|n| has_word(lower, n))
        || (names.is_empty() && feed_symbol == Some(symbol))
}

const STOP: &str = " the a an and or of to in on for with as at by from is are be its it this that after over into amid says say said will how why what new more than has have was were not but up out about could may his her their you your ";

/// Sorted hashes of the meaningful words in a headline.
fn words(title: &str) -> Vec<u64> {
    let clean = title.to_lowercase().replace("’s", "'s");
    let mut out: Vec<u64> = clean
        .split(|c: char| !(c.is_ascii_lowercase() || c.is_ascii_digit() || "$%.'".contains(c)))
        .flat_map(|w| w.strip_suffix("'s").unwrap_or(w).split('\''))
        .map(|w| w.trim_matches('.'))
        .filter(|w| w.len() > 1 && !STOP.contains(&format!(" {w} ")))
        .map(hash)
        .collect();
    out.sort_unstable();
    out.dedup();
    out
}

fn same_story(a: &[u64], b: &[u64]) -> bool {
    let shared = a.iter().filter(|w| b.binary_search(w).is_ok()).count();
    shared >= 4 && shared as f64 / a.len().min(b.len()) as f64 >= 0.55
}

pub struct Row {
    pub id: String,
    pub url: String,
    pub title: String,
    pub summary: String,
    pub source: String,
    pub category: String,
    pub feed_symbol: Option<String>,
    pub published_at: String,
    pub read: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub url: String,
    pub title: String,
    pub summary: String,
    pub source: String,
    pub sources: Vec<String>,
    pub category: String,
    pub symbols: Vec<String>,
    pub published_at: String,
    pub read: bool,
    pub score: f64,
}

/// Orders stories by importance: outlet, market-moving terms, how many outlets carry the story and
/// whether it touches a held asset, all fading with age. Repeats collapse into one entry.
pub fn rank(rows: Vec<Row>, held: &[String], now_ms: i64) -> Vec<Item> {
    let mut groups: Vec<(Vec<Row>, Vec<u64>)> = Vec::new();
    for row in rows {
        let w = words(&row.title);
        match groups.iter_mut().find(|(_, g)| same_story(g, &w)) {
            Some((g, _)) => g.push(row),
            None => groups.push((vec![row], w)),
        }
    }

    let mut items: Vec<Item> = groups
        .into_iter()
        .map(|(mut group, _)| {
            let mut lead = 0;
            for (i, r) in group.iter().enumerate() {
                if weight(&r.source) > weight(&group[lead].source) {
                    lead = i;
                }
            }
            let mut sources = vec![group[lead].source.clone()];
            let mut symbols: Vec<String> = Vec::new();
            for r in &group {
                if !sources.contains(&r.source) {
                    sources.push(r.source.clone());
                }
                let lower = r.title.to_lowercase();
                for s in held {
                    if !symbols.contains(s) && mentions(s, &r.title, &lower, r.feed_symbol.as_deref()) {
                        symbols.push(s.clone());
                    }
                }
            }
            // ISO timestamps sort as text.
            let newest = group.iter().map(|r| r.published_at.clone()).max().unwrap_or_default();
            let read = group.iter().any(|r| r.read);
            let r = group.swap_remove(lead);

            let at = crate::rss::parse_date(&newest).map_or(now_ms, |d| d.timestamp_millis());
            let age_h = ((now_ms - at) as f64 / 3_600_000.0).max(0.0);
            let (impact, noise) = signals(&r.title);
            let base = weight(&r.source)
                + (impact as f64 * 2.0).min(4.0)
                + ((sources.len() - 1) as f64 * 2.5).min(7.5)
                + if symbols.is_empty() { 0.0 } else { 2.0 }
                - if r.category == "markets" { 1.5 } else { 0.0 }
                - if noise { 6.0 } else { 0.0 };
            Item {
                id: r.id,
                url: r.url,
                title: r.title,
                summary: r.summary,
                source: r.source,
                sources,
                category: r.category,
                symbols,
                published_at: newest,
                read,
                score: base.max(0.1) * (-age_h / 30.0).exp(),
            }
        })
        .collect();

    // Each further story from one outlet counts a bit less, so a busy feed can't fill the top.
    items.sort_by(|a, b| b.score.total_cmp(&a.score));
    let mut seen: HashMap<String, i32> = HashMap::new();
    for it in &mut items {
        let n = seen.entry(it.source.clone()).or_default();
        it.score *= 0.85f64.powi(*n);
        *n += 1;
    }
    items.sort_by(|a, b| b.score.total_cmp(&a.score));
    items
}

#[cfg(test)]
mod tests {
    use super::*;

    fn now() -> i64 {
        crate::rss::parse_date("2026-12-27T12:00:00Z").unwrap().timestamp_millis()
    }

    fn row(title: &str, source: &str, category: &str, at: &str) -> Row {
        Row {
            id: title.into(), url: "https://x.test".into(), title: title.into(), summary: String::new(),
            source: source.into(), category: category.into(), feed_symbol: None, published_at: at.into(), read: false,
        }
    }
    const FRESH: &str = "2026-12-27T11:00:00.000Z";

    #[test]
    fn classifies_general_headlines() {
        assert_eq!(classify("Fed signals rate cut in January"), "macro");
        assert_eq!(classify("Bitcoin slides as Fed holds"), "crypto");
        assert_eq!(classify("Nvidia unveils new chip"), "ai");
        assert_eq!(classify("He said the aid was late"), "markets");
    }

    #[test]
    fn matches_held_assets_by_name_or_uppercase_ticker_only() {
        let m = |t: &str, f: Option<&str>| {
            ["LINK", "SOL", "BTC", "ZZZ"].into_iter().filter(|s| mentions(s, t, &t.to_lowercase(), f)).collect::<Vec<_>>()
        };
        assert!(m("Regulators link banks to sol fraud", None).is_empty());
        assert_eq!(m("Chainlink and SOL rally with Bitcoin", None), ["LINK", "SOL", "BTC"]);
        assert_eq!(m("Shares jump after earnings", Some("ZZZ")), ["ZZZ"]);
    }

    #[test]
    fn merges_the_same_story_and_ranks_it_first() {
        let out = rank(
            vec![
                row("Fed cuts interest rates by quarter point", "CNBC", "macro", FRESH),
                row("Federal Reserve cuts interest rates by a quarter point", "WSJ", "macro", FRESH),
                row("Retailers report quiet holiday week", "CNBC", "markets", FRESH),
                row("Should you buy these 3 stocks now?", "Yahoo", "markets", FRESH),
            ],
            &[],
            now(),
        );
        assert_eq!(out.len(), 3);
        assert_eq!(out[0].sources, ["CNBC", "WSJ"]);
        assert!(out[2].title.starts_with("Should you buy"));
    }

    #[test]
    fn advice_columns_sink_and_old_news_fades() {
        let out = rank(
            vec![
                row("I've saved $2 million. Can I survive a recession?", "WSJ", "macro", FRESH),
                row("Bank merger approved", "BBC", "macro", FRESH),
                row("Old inflation story", "BBC", "macro", "2026-12-23T12:00:00.000Z"),
            ],
            &[],
            now(),
        );
        assert_eq!(out[0].title, "Bank merger approved");
    }
}
