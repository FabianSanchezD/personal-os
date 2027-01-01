//! Just enough HTTP/1.1 for a browser or a reverse proxy: one short-lived thread per request, then close.
use flate2::{write::GzEncoder, Compression};
use std::borrow::Cow;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

const MAX_HEAD: usize = 16 * 1024;
/// The largest body any route takes, and so the most we read just to answer with an error.
const MAX_DISCARD: usize = 1024 * 1024;
const MAX_CONNECTIONS: usize = 64;
/// For the whole request, so sending a byte now and then can't hold a connection forever.
const MAX_REQUEST_TIME: Duration = Duration::from_secs(30);
const GZIP_FROM: usize = 1024;

#[derive(Default)]
pub struct Request {
    pub method: String,
    pub url: String,
    pub host: Option<String>,
    pub origin: Option<String>,
    pub cookie: Option<String>,
    pub if_none_match: Option<String>,
    /// Where the browser says the request comes from: "same-origin", "cross-site"...
    pub fetch_site: Option<String>,
    pub gzip: bool,
    pub body: Vec<u8>,
}

pub enum Body {
    Bytes(Cow<'static, [u8]>),
    /// Sent from disk, so its size doesn't matter.
    File(std::fs::File),
}

pub struct Reply {
    pub status: u16,
    pub mime: &'static str,
    pub cache: &'static str,
    /// Extra header lines, each ending in CRLF.
    pub headers: String,
    pub body: Body,
}

/// What the app decides. `gate` sees a request before its body is read, and allows a body size or answers.
#[derive(Clone, Copy)]
pub struct App {
    pub gate: fn(&Request) -> Result<usize, Reply>,
    pub handle: fn(&Request) -> Reply,
    pub too_large: fn() -> Reply,
    pub on_panic: fn() -> Reply,
    /// Header lines for every reply.
    pub headers: &'static str,
}

/// Fails once the request has taken too long in total.
struct Deadline<'a>(&'a mut TcpStream, Instant);

impl Read for Deadline<'_> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        if Instant::now() > self.1 {
            return Err(std::io::ErrorKind::TimedOut.into());
        }
        self.0.read(buf)
    }
}

/// The request without its body, the bytes of the body that came along, and its full length.
/// None when the peer closed, timed out or sent something that isn't a request we accept.
fn read_head(stream: &mut impl Read) -> Option<(Request, Vec<u8>, usize)> {
    let mut buf = Vec::with_capacity(2048);
    let mut chunk = [0u8; 2048];
    let end = loop {
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break i;
        }
        if buf.len() > MAX_HEAD {
            return None;
        }
        match stream.read(&mut chunk) {
            Ok(n) if n > 0 => buf.extend_from_slice(&chunk[..n]),
            _ => return None,
        }
    };
    let head = String::from_utf8_lossy(&buf[..end]).into_owned();
    let mut lines = head.split("\r\n");
    let mut first = lines.next()?.split(' ');
    let mut r = Request { method: first.next()?.to_string(), url: first.next()?.to_string(), ..Default::default() };
    let mut length = 0;
    for (k, v) in lines.filter_map(|l| l.split_once(':')) {
        let v = v.trim();
        match k.to_ascii_lowercase().as_str() {
            "host" => r.host = Some(v.to_string()),
            "origin" => r.origin = Some(v.to_string()),
            // HTTP/2 lets a client split its cookies, and not every proxy joins them again.
            "cookie" => r.cookie = Some(r.cookie.take().map_or_else(|| v.to_string(), |c| format!("{c}; {v}"))),
            "sec-fetch-site" => r.fetch_site = Some(v.to_string()),
            "if-none-match" => r.if_none_match = Some(v.to_string()),
            "accept-encoding" => r.gzip = accepts_gzip(v),
            "content-length" => length = v.parse().ok()?,
            "transfer-encoding" => return None,
            _ => {}
        }
    }
    let mut body = buf.split_off(end + 4);
    body.truncate(length);
    Some((r, body, length))
}

fn accepts_gzip(v: &str) -> bool {
    v.split(',').any(|e| {
        let (name, q) = e.split_once(';').unwrap_or((e, ""));
        name.trim().eq_ignore_ascii_case("gzip") && q.trim().strip_prefix("q=").and_then(|q| q.parse().ok()).unwrap_or(1.0) > 0.0
    })
}

fn read_body(stream: &mut impl Read, mut body: Vec<u8>, length: usize) -> Option<Vec<u8>> {
    let missing = (length - body.len()) as u64;
    stream.take(missing).read_to_end(&mut body).ok()?;
    (body.len() == length).then_some(body)
}

fn answer(stream: &mut impl Read, app: App) -> Option<(Reply, bool)> {
    let (mut req, body, length) = read_head(stream)?;
    let gzip = req.gzip;
    let refusal = match (app.gate)(&req) {
        Ok(max) if length <= max => None,
        Ok(_) => Some((app.too_large)()),
        Err(r) => Some(r),
    };
    if let Some(r) = refusal {
        // Closing with unread data resets the connection, and the client would never see the reply.
        let rest = (length - body.len()).min(MAX_DISCARD) as u64;
        let _ = std::io::copy(&mut stream.take(rest), &mut std::io::sink());
        return Some((r, gzip));
    }
    req.body = read_body(stream, body, length)?;
    Some(((app.handle)(&req), gzip))
}

fn compress(r: &mut Reply) {
    let Body::Bytes(b) = &r.body else { return };
    if r.mime != "application/json" || b.len() < GZIP_FROM {
        return;
    }
    let mut gz = GzEncoder::new(Vec::with_capacity(b.len() / 3), Compression::fast());
    if let Ok(out) = gz.write_all(b).and_then(|()| gz.finish()) {
        r.headers.push_str("Content-Encoding: gzip\r\n");
        r.body = Body::Bytes(out.into());
    }
}

fn respond(stream: &mut impl Write, r: Reply, common: &str) -> std::io::Result<()> {
    let length = match &r.body {
        Body::Bytes(b) => b.len() as u64,
        Body::File(f) => f.metadata()?.len(),
    };
    // A 304 describes the copy the client has, so it carries no length of its own.
    let entity = if r.status == 304 { String::new() } else { format!("Content-Type: {}\r\nContent-Length: {length}\r\n", r.mime) };
    let head = format!(
        "HTTP/1.1 {} -\r\n{entity}Cache-Control: {}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n{common}{}\r\n",
        r.status, r.cache, r.headers
    );
    stream.write_all(head.as_bytes())?;
    match r.body {
        Body::Bytes(b) => stream.write_all(&b),
        Body::File(mut f) => std::io::copy(&mut f, stream).map(|_| ()),
    }
}

fn serve(mut stream: TcpStream, app: App) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_nodelay(true);
    let mut input = Deadline(&mut stream, Instant::now() + MAX_REQUEST_TIME);
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| answer(&mut input, app)));
    if let Some((mut r, gzip)) = result.unwrap_or_else(|_| Some(((app.on_panic)(), false))) {
        if gzip {
            compress(&mut r);
        }
        let _ = respond(&mut stream, r, app.headers);
    }
}

pub fn listen(listener: TcpListener, app: App) {
    static OPEN: AtomicUsize = AtomicUsize::new(0);
    for stream in listener.incoming() {
        let Ok(stream) = stream else {
            std::thread::sleep(Duration::from_millis(50)); // e.g. out of file descriptors
            continue;
        };
        if OPEN.load(Ordering::Relaxed) >= MAX_CONNECTIONS {
            continue; // dropping the stream closes it
        }
        OPEN.fetch_add(1, Ordering::Relaxed);
        let spawned = std::thread::Builder::new().spawn(move || {
            serve(stream, app);
            OPEN.fetch_sub(1, Ordering::Relaxed);
        });
        if spawned.is_err() {
            OPEN.fetch_sub(1, Ordering::Relaxed);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(raw: &[u8]) -> Option<Request> {
        let mut raw = raw;
        let (mut r, body, length) = read_head(&mut raw)?;
        r.body = read_body(&mut raw, body, length)?;
        Some(r)
    }

    #[test]
    fn reads_a_post_and_ignores_bytes_past_its_length() {
        let r = read(b"POST /api/action?x=1 HTTP/1.1\r\nHOST: localhost:1\r\ncontent-length: 4\r\nCookie: a=1\r\nCookie: os=2\r\nAccept-Encoding: br, gzip\r\n\r\nbodyEXTRA").unwrap();
        assert_eq!((r.method.as_str(), r.url.as_str(), r.host.as_deref()), ("POST", "/api/action?x=1", Some("localhost:1")));
        assert_eq!((r.body.as_slice(), r.cookie.as_deref(), r.gzip), (b"body".as_slice(), Some("a=1; os=2"), true));
        assert!(!accepts_gzip("gzip;q=0, br") && !accepts_gzip("identity") && accepts_gzip("GZIP; q=0.5"));
    }

    #[test]
    fn rejects_truncated_and_malformed_requests() {
        for raw in ["", "GET", "GET / HTTP/1.1\r\n", "POST / HTTP/1.1\r\nContent-Length: 9\r\n\r\nabc", "POST / HTTP/1.1\r\nContent-Length: -1\r\n\r\n", "\r\n\r\n"] {
            assert!(read(raw.as_bytes()).is_none(), "{raw:?}");
        }
        assert!(read("x".repeat(40_000).as_bytes()).is_none());
    }

    fn plain(status: u16) -> Reply {
        Reply { status, mime: "application/json", cache: "no-store", headers: String::new(), body: Body::Bytes(vec![b'x'; 5000].into()) }
    }

    #[test]
    fn the_gate_answers_before_the_body_is_kept() {
        let app = App {
            gate: |r| if r.url == "/no" { Err(plain(401)) } else { Ok(8) },
            handle: |_| plain(200),
            too_large: || plain(413),
            on_panic: || plain(500),
            headers: "",
        };
        for (url, len, status) in [("/no", 3000, 401), ("/", 9, 413), ("/", 8, 200)] {
            let raw = format!("POST {url} HTTP/1.1\r\nContent-Length: {len}\r\n\r\n{}", "b".repeat(len));
            let mut left = raw.as_bytes();
            assert_eq!(answer(&mut left, app).unwrap().0.status, status);
            assert!(left.is_empty(), "the client must be able to finish sending");
        }
    }

    #[test]
    fn compresses_large_json() {
        let mut r = plain(200);
        compress(&mut r);
        let mut out = Vec::new();
        respond(&mut out, r, "X-A: b\r\n").unwrap();
        let end = out.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
        let head = String::from_utf8(out[..end].to_vec()).unwrap();
        assert!(head.contains("Content-Encoding: gzip") && head.contains("X-A: b"), "{head}");
        let mut text = String::new();
        flate2::read::GzDecoder::new(&out[end + 4..]).read_to_string(&mut text).unwrap();
        assert_eq!(text, "x".repeat(5000));
    }
}
