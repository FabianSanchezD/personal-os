use chrono::{DateTime, Utc};

pub struct FeedItem {
    pub title: String,
    pub url: String,
    pub summary: String,
    pub published: DateTime<Utc>,
}

fn entity(e: &str) -> Option<String> {
    if let Some(n) = e.strip_prefix('#') {
        let code = match n.strip_prefix(['x', 'X']) {
            Some(h) => u32::from_str_radix(h, 16),
            None => n.parse(),
        };
        return code.ok().filter(|c| *c > 0).and_then(char::from_u32).map(String::from);
    }
    let s = match e {
        "amp" => "&", "lt" => "<", "gt" => ">", "quot" => "\"", "apos" => "'", "nbsp" => " ",
        "rsquo" => "’", "lsquo" => "‘", "rdquo" => "”", "ldquo" => "“", "mdash" => "—", "ndash" => "–", "hellip" => "…",
        _ => return None,
    };
    Some(s.into())
}

pub fn decode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let end = rest.bytes().take(12).position(|b| b == b';');
        match end.and_then(|j| entity(&rest[1..j]).map(|v| (j, v))) {
            Some((j, v)) => {
                out.push_str(&v);
                rest = &rest[j + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out + rest
}

fn strip_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('<') {
        out.push_str(&rest[..i]);
        let Some(j) = rest[i..].find('>') else {
            return out + &rest[i..];
        };
        out.push(' ');
        let name = rest[i + 1..i + j].split_whitespace().next().unwrap_or("").to_ascii_lowercase();
        rest = &rest[i + j + 1..];
        if name == "script" || name == "style" {
            let close = format!("</{name}>");
            rest = rest.find(&close).map_or("", |k| &rest[k + close.len()..]);
        }
    }
    out + rest
}

/// Feed markup to plain text: unwraps CDATA, decodes (some feeds double-encode) and drops tags.
fn text(s: &str) -> String {
    let raw = decode(&s.replace("<![CDATA[", "").replace("]]>", ""));
    decode(&strip_tags(&raw)).split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Position and end of the next `<name ...>` opening tag.
fn open_tag(s: &str, name: &str) -> Option<(usize, usize)> {
    let needle = format!("<{name}");
    let mut from = 0;
    while let Some(i) = s[from..].find(&needle).map(|i| i + from) {
        let after = i + needle.len();
        if s[after..].starts_with(|c: char| c == '>' || c == '/' || c.is_ascii_whitespace()) {
            return s[after..].find('>').map(|j| (i, after + j + 1));
        }
        from = after;
    }
    None
}

fn tag<'a>(block: &'a str, names: &[&str]) -> &'a str {
    for n in names {
        if let Some((_, start)) = open_tag(block, n) {
            if let Some(end) = block[start..].find(&format!("</{n}>")) {
                if !block[start..start + end].trim().is_empty() {
                    return &block[start..start + end];
                }
            }
        }
    }
    ""
}

fn attr<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    ['"', '\''].iter().find_map(|q| {
        let start = tag.find(&format!("{name}={q}"))? + name.len() + 2;
        Some(&tag[start..start + tag[start..].find(*q)?])
    })
}

fn link(block: &str) -> String {
    let rss = text(tag(block, &["link"]));
    if !rss.is_empty() {
        return rss;
    }
    let mut first = None;
    let mut rest = block;
    while let Some((i, end)) = open_tag(rest, "link") {
        let t = &rest[i..end];
        if attr(t, "rel") == Some("alternate") {
            first = attr(t, "href");
            break;
        }
        first = first.or(attr(t, "href"));
        rest = &rest[end..];
    }
    decode(first.unwrap_or(""))
}

pub fn parse_date(s: &str) -> Option<DateTime<Utc>> {
    let s = s.trim();
    // Drop the weekday: feeds sometimes get it wrong and it carries no information.
    let no_day = s.split_once(", ").map_or(s, |(_, r)| r);
    DateTime::parse_from_rfc3339(s).or_else(|_| DateTime::parse_from_rfc2822(no_day)).ok().map(|d| d.to_utc())
}

fn clip(s: &str, max: usize) -> String {
    let Some((cut, _)) = s.char_indices().nth(max) else {
        return s.into();
    };
    let end = s[..cut].rfind(' ').unwrap_or(cut);
    format!("{}…", s[..end].trim_end_matches([' ', ',', '.', ';', ':']))
}

/// Minimal RSS 2.0 / Atom reader. Items without a title, a web link or a valid date are skipped.
pub fn parse_feed(xml: &str, max: usize) -> Vec<FeedItem> {
    let name = if open_tag(xml, "item").is_some() { "item" } else { "entry" };
    let close = format!("</{name}>");
    let mut out = Vec::new();
    let mut rest = xml;
    while out.len() < max {
        let Some((_, start)) = open_tag(rest, name) else { break };
        let Some(len) = rest[start..].find(&close) else { break };
        let block = &rest[start..start + len];
        rest = &rest[start + len + close.len()..];

        let title = text(tag(block, &["title"]));
        let url = link(block);
        let date = parse_date(&text(tag(block, &["pubDate", "published", "updated", "dc:date"])));
        let web = url.starts_with("https://") || url.starts_with("http://");
        if let (Some(published), true, false) = (date, web, title.is_empty()) {
            out.push(FeedItem { title, url, summary: clip(&text(tag(block, &["description", "summary"])), 280), published });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rss_with_cdata_and_double_encoding_rejects_unsafe_links() {
        let xml = "<rss><item><title><![CDATA[Fed &amp; rates]]></title><link>https://a.test/1</link>
          <pubDate><![CDATA[Sun, 27 Dec 2026 06:00:01 GMT]]></pubDate><description>&lt;p&gt;It&amp;#8217;s up&lt;/p&gt;</description></item>
          <item><title>Bad</title><link>javascript:alert(1)</link><pubDate>Sun, 27 Dec 2026 06:00:01 GMT</pubDate></item></rss>";
        let items = parse_feed(xml, 60);
        assert_eq!(items.len(), 1);
        assert_eq!((items[0].title.as_str(), items[0].summary.as_str()), ("Fed & rates", "It’s up"));
        assert_eq!(crate::db::iso(items[0].published), "2026-12-27T06:00:01.000Z");
    }

    #[test]
    fn atom_prefers_the_alternate_link() {
        let xml = r#"<feed><entry><title type="html">AI</title><link rel="self" href="https://a.test/s"/><link rel="alternate" href="https://a.test/p?a=1&amp;b=2"/><published>2026-12-25T21:00:37-05:00</published></entry></feed>"#;
        let items = parse_feed(xml, 60);
        assert_eq!(items[0].url, "https://a.test/p?a=1&b=2");
        assert_eq!(crate::db::iso(items[0].published), "2026-12-26T02:00:37.000Z");
    }

    #[test]
    fn malformed_input_never_panics() {
        for s in ["<item", "<item>", "<item><title>é&", "<item><title>a</title><link>x</link></item>", "&#xZZ;", "<item><title>&é;;</title></item>"] {
            parse_feed(s, 60);
            text(s);
        }
        assert_eq!(clip(&"é".repeat(300), 280).chars().count(), 281);
    }
}
