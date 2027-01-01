//! The picture of a link: the one a site gives for previews, downloaded once and then served from data/covers.
use crate::db::DATA_DIR;
use crate::net::now_ms;
use crate::{posts, rss};
use std::collections::HashMap;
use std::io::Read;
use std::net::IpAddr;
use std::sync::{LazyLock, Mutex};
use std::time::Duration;
use ureq::config::{Config, IpFamily};
use ureq::http::Uri;
use ureq::unversioned::resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver};
use ureq::unversioned::transport::{DefaultConnector, NextTimeout};
use ureq::{Agent, ResponseExt};

const MAX_URL: usize = 2000;
const MAX_IMAGE: u64 = 4_000_000;
/// YouTube has its picture after 800 KB of scripts.
const MAX_PAGE: usize = 2_000_000;
const CHUNK: usize = 64 * 1024;
/// A tag cut between two chunks is still found.
const OVERLAP: usize = 4 * 1024;
const MISS_TTL_MS: i64 = 3_600_000;
/// What iMessage sends for its previews: X only gives the picture to readers it knows, by their exact name.
const UA: &str = "facebookexternalhit/1.1 Facebot Twitterbot/1.0";

/// The links come from anywhere, so they can't reach this computer or its network, not even after a redirect.
#[derive(Debug)]
struct PublicOnly(DefaultResolver);

impl Resolver for PublicOnly {
    fn resolve(&self, uri: &Uri, config: &Config, timeout: NextTimeout) -> Result<ResolvedSocketAddrs, ureq::Error> {
        let found = self.0.resolve(uri, config, timeout)?;
        if found.iter().all(|a| is_public(a.ip())) { Ok(found) } else { Err(ureq::Error::HostNotFound) }
    }
}

fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let [a, b, c, _] = v4.octets();
            !(v4.is_private() || v4.is_loopback() || v4.is_link_local() || v4.is_multicast() || v4.is_documentation())
                && !(a == 0 || a >= 240 || (a == 100 && b & 0xc0 == 64) || (a == 198 && b & 0xfe == 18) || (a, b, c) == (192, 0, 0))
        }
        // Every device at home can have a global IPv6 address, so those tell nothing.
        IpAddr::V6(_) => false,
    }
}

static WEB: LazyLock<Agent> = LazyLock::new(|| {
    LazyLock::force(&crate::net::AGENT); // sets the crypto library
    let config = Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(12)))
        .http_status_as_error(false)
        .ip_family(IpFamily::Ipv4Only)
        .proxy(None) // a proxy would resolve the names itself
        .max_idle_connections(0)
        .build();
    Agent::with_parts(config, DefaultConnector::default(), PublicOnly(DefaultResolver::default()))
});

/// Only pictures without code inside: an SVG could carry some.
fn mime(b: &[u8]) -> Option<&'static str> {
    match b {
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        _ => None,
    }
}

static TAG: LazyLock<regex_lite::Regex> = LazyLock::new(|| regex_lite::Regex::new(r"(?i)<meta\s[^>]*>").unwrap());
static ATTR: LazyLock<regex_lite::Regex> =
    LazyLock::new(|| regex_lite::Regex::new(r#"(?i)\s(property|name|content)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))"#).unwrap());

/// The address in the preview tags of a page.
fn picture(html: &str) -> Option<String> {
    TAG.find_iter(html).find_map(|tag| {
        let (mut name, mut content) = (String::new(), None);
        for a in ATTR.captures_iter(tag.as_str()) {
            let value = a.get(2).or(a.get(3)).or(a.get(4)).map_or("", |m| m.as_str());
            if a[1].eq_ignore_ascii_case("content") {
                content = Some(rss::decode(value.trim()));
            } else {
                name = value.to_ascii_lowercase();
            }
        }
        let known = matches!(name.as_str(), "og:image" | "og:image:url" | "og:image:secure_url" | "twitter:image" | "twitter:image:src");
        content.filter(|c| known && !c.is_empty())
    })
}

/// `link` as it is written in the page at `page`.
fn absolute(link: &str, page: &Uri) -> Option<String> {
    let (scheme, host) = (page.scheme_str()?, page.authority()?);
    Some(if link.starts_with("https://") || link.starts_with("http://") {
        link.into()
    } else if link.starts_with("//") {
        format!("{scheme}:{link}")
    } else if link.starts_with('/') {
        format!("{scheme}://{host}{link}")
    } else {
        let folder = page.path().rsplit_once('/').map_or("", |(f, _)| f);
        format!("{scheme}://{host}{folder}/{link}")
    })
}

enum Found {
    Image(Vec<u8>),
    Link(String),
}

fn get(url: &str) -> Option<Found> {
    let mut res = WEB.get(url).header("User-Agent", UA).call().ok().filter(|r| r.status().is_success())?;
    let page = res.get_uri().clone();
    let mut body = res.body_mut().as_reader();
    let mut buf = Vec::new();
    let mut from = 0;
    loop {
        let n = body.by_ref().take(CHUNK as u64).read_to_end(&mut buf).ok()?;
        if mime(&buf).is_some() {
            body.take(MAX_IMAGE + 1 - buf.len() as u64).read_to_end(&mut buf).ok()?;
            return (buf.len() as u64 <= MAX_IMAGE).then_some(Found::Image(buf));
        }
        if let Some(link) = picture(&String::from_utf8_lossy(&buf[from..])) {
            return absolute(&link, &page).map(Found::Link);
        }
        if n < CHUNK || buf.len() >= MAX_PAGE {
            return None;
        }
        from = buf.len().saturating_sub(OVERLAP);
    }
}

fn download(url: &str) -> Option<Vec<u8>> {
    // Social sites often hide the page from servers, but not the picture that Zernio knows.
    let known = posts::cover(url).and_then(|link| get(&link));
    let image = match known {
        Some(Found::Image(b)) => return Some(b),
        _ => get(url)?,
    };
    match image {
        Found::Image(b) => Some(b),
        Found::Link(link) => match get(&link)? {
            Found::Image(b) => Some(b),
            Found::Link(_) => None,
        },
    }
}

static MISSES: LazyLock<Mutex<HashMap<String, i64>>> = LazyLock::new(Default::default);

/// The picture and its type, or None when the link has none.
pub fn read(url: &str) -> Option<(Vec<u8>, &'static str)> {
    // A phone keyboard writes "Https://".
    let web = url.split_once("://").is_some_and(|(s, _)| s.eq_ignore_ascii_case("https") || s.eq_ignore_ascii_case("http"));
    if !web || url.len() > MAX_URL {
        return None;
    }
    let name = sha1_smol::Sha1::from(url).digest().to_string();
    let dir = DATA_DIR.join("covers");
    let file = dir.join(&name);
    if let Some(found) = std::fs::read(&file).ok().and_then(|b| mime(&b).map(|m| (b, m))) {
        return Some(found);
    }
    {
        let mut misses = MISSES.lock().unwrap_or_else(|e| e.into_inner());
        misses.retain(|_, at| now_ms() - *at < MISS_TTL_MS);
        if misses.contains_key(&name) {
            return None;
        }
    }
    let Some(image) = download(url) else {
        MISSES.lock().unwrap_or_else(|e| e.into_inner()).insert(name, now_ms());
        return None;
    };
    std::fs::create_dir_all(&dir).ok();
    // Renamed when it is whole, so nobody reads half a picture.
    let partial = dir.join(format!("{name}-{}", crate::db::uid()));
    if std::fs::write(&partial, &image).and_then(|()| std::fs::rename(&partial, &file)).is_err() {
        std::fs::remove_file(&partial).ok();
    }
    let kind = mime(&image)?;
    Some((image, kind))
}

#[cfg(test)]
mod tests {
    use super::{absolute, is_public, picture};

    #[test]
    fn finds_the_picture_of_a_page() {
        let page = |tags: &str| picture(&format!("<head><meta charset=utf-8><meta property=\"og:image:width\" content=\"9\">{tags}</head>"));
        assert_eq!(page(r#"<meta property="og:image" content="https://a.test/x.jpg?a=1&amp;b=2">"#).unwrap(), "https://a.test/x.jpg?a=1&b=2");
        assert_eq!(page("<META content='/x.png' name='twitter:image' />").unwrap(), "/x.png");
        assert_eq!(page(r#"<meta property="og:image" content="">"#), None);
        assert_eq!(page(""), None);
        let at = "https://a.test/post/1".parse().unwrap();
        assert_eq!(absolute("/x.png", &at).unwrap(), "https://a.test/x.png");
        assert_eq!(absolute("x.png", &at).unwrap(), "https://a.test/post/x.png");
        assert_eq!(absolute("//b.test/x.png", &at).unwrap(), "https://b.test/x.png");
    }

    #[test]
    fn private_addresses_are_refused() {
        for ip in ["127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd12::1", "fe80::1", "::ffff:127.0.0.1", "2606:4700::1111"] {
            assert!(!is_public(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["1.1.1.1", "157.240.1.1"] {
            assert!(is_public(ip.parse().unwrap()), "{ip}");
        }
    }
}
