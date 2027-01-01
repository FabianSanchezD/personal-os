//! The latest posts of the user's social accounts, through Zernio. The key stays on the server.
use crate::net::{now_ms, AGENT};
use serde::Serialize;
use serde_json::Value;
use std::sync::Mutex;

const FRESH_MS: i64 = 10 * 60_000;
const RETRY_MS: i64 = 60_000;
const MAX_BYTES: u64 = 5_000_000;
/// Stories are skipped, so a page can have few posts.
const MAX_PAGES: usize = 3;
const ENOUGH: usize = 30;
const MAX_TITLE: usize = 140;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Post {
    id: String,
    platform: String,
    /// First line of the caption.
    title: String,
    url: String,
    published_at: String,
}

#[derive(Serialize, Clone, Default)]
pub struct Posts {
    connected: bool,
    items: Vec<Post>,
    /// The last request failed; `items` are the ones from before.
    failed: bool,
}

fn post(v: &Value) -> Option<Post> {
    let text = |k: &str| v[k].as_str().unwrap_or("").to_string();
    let url = text("platformPostUrl");
    if v["mediaProductType"] == "STORY" || !url.starts_with("https://") {
        return None;
    }
    let line = v["content"].as_str().unwrap_or("").lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("");
    let title = match line.char_indices().nth(MAX_TITLE) {
        Some((cut, _)) => format!("{}…", line[..cut].trim_end()),
        None => line.into(),
    };
    Some(Post { id: text("id"), platform: text("platform"), title, url, published_at: v["publishedAt"].as_str()?.into() })
}

fn fetch(key: &str) -> Result<Vec<Post>, String> {
    let mut out = Vec::new();
    let mut cursor = String::new();
    for _ in 0..MAX_PAGES {
        let mut url = "https://api.zernio.com/v2/external-posts?limit=50".to_string();
        if !cursor.is_empty() {
            url += &format!("&cursor={}", crate::net::enc(&cursor));
        }
        let mut res = AGENT.get(&url).header("Authorization", format!("Bearer {key}")).call().map_err(|e| e.to_string())?;
        if !res.status().is_success() {
            return Err(format!("HTTP {}", res.status().as_u16()));
        }
        let body = res.body_mut().with_config().limit(MAX_BYTES).read_to_vec().map_err(|e| e.to_string())?;
        let page: Value = serde_json::from_slice(&body).map_err(|e| e.to_string())?;
        out.extend(page["data"].as_array().ok_or("unexpected answer")?.iter().filter_map(post));
        cursor = page["pagination"]["nextCursor"].as_str().unwrap_or("").into();
        if cursor.is_empty() || out.len() >= ENOUGH {
            break;
        }
    }
    out.truncate(ENOUGH);
    Ok(out)
}

static LAST: Mutex<Option<(Posts, i64)>> = Mutex::new(None);

pub fn read() -> Posts {
    let Some(key) = std::env::var("ZERNIO_API_KEY").ok().map(|k| k.trim().to_string()).filter(|k| !k.is_empty()) else {
        return Posts::default();
    };
    // Held during the request, so several devices at once make only one.
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((posts, at)) = &*last {
        if (0..if posts.failed { RETRY_MS } else { FRESH_MS }).contains(&(now_ms() - at)) {
            return posts.clone();
        }
    }
    let posts = match fetch(&key) {
        Ok(items) => Posts { connected: true, items, failed: false },
        Err(e) => {
            eprintln!("[posts] {e}");
            Posts { connected: true, items: last.take().map(|(p, _)| p.items).unwrap_or_default(), failed: true }
        }
    };
    *last = Some((posts.clone(), now_ms()));
    posts
}

#[cfg(test)]
mod tests {
    use super::post;
    use serde_json::json;

    #[test]
    fn stories_and_unsafe_links_are_skipped() {
        let v = |url: &str, kind: &str, content: &str| {
            post(&json!({ "id": "1", "platform": "instagram", "platformPostUrl": url, "mediaProductType": kind, "content": content, "publishedAt": "2026-12-30T00:19:10.000Z" }))
        };
        assert_eq!(v("https://a.test/reel/x", "REELS", "\n  Hola ñandú \nmás").unwrap().title, "Hola ñandú");
        assert_eq!(v("https://a.test/reel/x", "REELS", &"é".repeat(200)).unwrap().title.chars().count(), 141);
        assert!(v("https://a.test/stories/x", "STORY", "").is_none());
        assert!(v("javascript:alert(1)", "REELS", "x").is_none());
    }
}
