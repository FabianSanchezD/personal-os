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
    /// Its address stops working after some days, so the web app asks for it through /api/cover.
    #[serde(skip)]
    cover: Option<String>,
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
    let media = &v["mediaItems"][0];
    let cover = [&v["thumbnailUrl"], &media["thumbnail"], &media["url"]].into_iter().find_map(|c| c.as_str().filter(|c| !c.is_empty()));
    Some(Post {
        id: text("id"),
        platform: text("platform"),
        title,
        url,
        published_at: v["publishedAt"].as_str()?.into(),
        cover: cover.map(Into::into),
    })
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

/// Instagram gives the same post as /p/x, /reel/x or /user/reel/x. Stricter than postKey in web/src/lib/posts.ts: a wrong cover would stay saved.
fn key(url: &str) -> String {
    let Ok(uri) = url.parse::<ureq::http::Uri>() else { return url.into() };
    let host = uri.host().unwrap_or("").to_ascii_lowercase();
    let host = host.strip_prefix("www.").unwrap_or(&host);
    let path = uri.path().trim_end_matches('/');
    match host {
        "instagram.com" => format!("{host}/{}", path.rsplit('/').next().unwrap_or("")),
        "youtube.com" => format!("{host}{path}{}", uri.query().unwrap_or("").split('&').find_map(|p| p.strip_prefix("v=")).unwrap_or("")),
        _ if host.ends_with("linkedin.com") => format!("{host}{path}"),
        // Others, like Facebook, can have the post in the parameters.
        _ => format!("{host}{path}?{}", uri.query().unwrap_or("")),
    }
}

/// The picture of one of the latest posts.
pub fn cover(url: &str) -> Option<String> {
    let wanted = key(url);
    read().items.into_iter().find(|p| key(&p.url) == wanted)?.cover
}

#[cfg(test)]
mod tests {
    use super::{key, post};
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

    #[test]
    fn the_same_post_has_many_links() {
        assert_eq!(key("https://www.instagram.com/reel/AAA/"), key("https://instagram.com/p/AAA?igsh=1"));
        assert_eq!(key("https://www.linkedin.com/posts/a-1/?utm_source=share"), key("https://www.linkedin.com/posts/a-1"));
        assert_ne!(key("https://notinstagram.com/p/AAA"), key("https://instagram.com/p/AAA"));
        assert_ne!(key("https://facebook.com/permalink.php?story_fbid=1"), key("https://facebook.com/permalink.php?story_fbid=2"));
        assert_ne!(key("https://youtube.com/watch?v=a"), key("https://youtube.com/watch?v=b"));
    }
}
