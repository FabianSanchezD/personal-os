//! Who may talk to the server. Locally: only this computer's own pages, no login. In the cloud (OS_HOST
//! is set): one hostname, one user, and a session cookie for everything that carries data. A session starts
//! with the password or with a passkey (see passkey.rs).
use crate::db::{db, meta_get, meta_set};
use crate::http::Request;
use crate::net::now_ms;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ring::rand::{SecureRandom, SystemRandom};
use ring::{digest, pbkdf2};
use rusqlite::{params, Connection, OptionalExtension};
use std::num::NonZeroU32;
use std::sync::{LazyLock, Mutex};

const ITERATIONS: u32 = 600_000;
const MIN_PASSWORD: usize = 10;
const MAX_PASSWORD: usize = 1024;
const SESSION_SECS: i64 = 31_536_000;
/// Wrong guesses allowed in a row, and then one more each REFILL_MS. Counted for everyone together,
/// because the proxy hides who is asking. That is under 9,000 guesses a day.
const BURST: i64 = 5;
const REFILL_MS: i64 = 10_000;
/// Railway's health probe uses this Host. It only learns whether the server is up.
const PROBE_HOST: &str = "healthcheck.railway.app";

static HOST: LazyLock<Option<String>> =
    LazyLock::new(|| std::env::var("OS_HOST").ok().map(|h| h.trim().to_ascii_lowercase()).filter(|h| !h.is_empty()));

/// The public hostname, when running in the cloud.
pub fn cloud() -> Option<&'static str> {
    HOST.as_deref()
}

fn env_password() -> Option<String> {
    std::env::var("OS_PASSWORD").ok().filter(|p| !p.is_empty())
}

/// Refuses to put an unprotected or badly configured server on the internet.
pub fn check_config() -> Result<(), String> {
    let Some(host) = cloud() else { return Ok(()) };
    if !host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-') {
        return Err("OS_HOST must be only the domain, without https:// or a path".into());
    }
    if meta_get(&db(), "password").map_err(|e| e.to_string())?.is_some() {
        return Ok(());
    }
    match env_password() {
        Some(p) if p.chars().count() >= MIN_PASSWORD && p.len() <= MAX_PASSWORD => Ok(()),
        Some(_) => Err(format!("OS_PASSWORD must have at least {MIN_PASSWORD} characters and at most {MAX_PASSWORD} bytes")),
        None => Err("OS_PASSWORD is missing: no password is stored yet".into()),
    }
}

#[derive(Debug, PartialEq)]
pub enum Denied {
    Foreign,
    Login,
}

/// Runs before the body is read. A foreign Host means DNS rebinding or a scanner, and a foreign
/// Origin means another website is posting to us.
pub fn check(req: &Request, port: u16) -> Result<(), Denied> {
    access(req, port, cloud(), || has_session(&db(), req))
}

fn access(req: &Request, port: u16, cloud: Option<&str>, session: impl Fn() -> bool) -> Result<(), Denied> {
    let path = req.url.split('?').next().unwrap_or("");
    let host = req.host.as_deref().unwrap_or("");
    let origin = req.origin.as_deref();
    let require = |ok: bool| if ok { Ok(()) } else { Err(Denied::Foreign) };

    let Some(own) = cloud else {
        let is_own = |h: &str| h.strip_prefix("localhost:").or(h.strip_prefix("127.0.0.1:")) == Some(&port.to_string());
        return require(is_own(host) && origin.is_none_or(|o| o.strip_prefix("http://").is_some_and(is_own)));
    };
    if host == PROBE_HOST {
        return require(req.method == "GET" && path == "/api/session");
    }
    require(host.eq_ignore_ascii_case(own))?;
    match origin {
        Some(o) => require(o.strip_prefix("https://").is_some_and(|h| h.eq_ignore_ascii_case(own)))?,
        // Browsers always send Origin with a POST.
        None => require(req.method == "GET")?,
    }
    let open = !path.starts_with("/api/")
        || matches!(path, "/api/session" | "/api/login" | "/api/login/challenge" | "/api/login/passkey" | "/api/logout");
    if open || session() { Ok(()) } else { Err(Denied::Login) }
}

// ---- sessions ----

pub fn random<const N: usize>() -> [u8; N] {
    let mut b = [0; N];
    SystemRandom::new().fill(&mut b).expect("no random numbers");
    b
}

/// Hash of the session token in the request. Looking it up by hash also means the time the
/// database takes says nothing about a stored token.
pub fn token_hash(req: &Request) -> Option<String> {
    let token = req.cookie.as_deref()?.split(';').find_map(|p| p.trim().strip_prefix("os="))?;
    Some(B64.encode(digest::digest(&digest::SHA256, token.as_bytes())))
}

pub fn has_session(c: &Connection, req: &Request) -> bool {
    let Some(hash) = token_hash(req) else { return false };
    let since = now_ms() - SESSION_SECS * 1000;
    c.query_row("SELECT 1 FROM sessions WHERE hash = ? AND created_at > ?", params![hash, since], |_| Ok(()))
        .optional()
        .is_ok_and(|r| r.is_some())
}

/// What /api/session reports: whether this client may use the API.
pub fn logged_in(req: &Request) -> bool {
    cloud().is_none() || has_session(&db(), req)
}

/// Logs in and returns the session cookie.
pub fn open_session(c: &Connection) -> rusqlite::Result<String> {
    Ok(cookie(&new_session(c)?, SESSION_SECS))
}

fn new_session(c: &Connection) -> rusqlite::Result<String> {
    let token = B64.encode(random::<32>());
    let now = now_ms();
    c.execute("DELETE FROM sessions WHERE created_at <= ?", [now - SESSION_SECS * 1000])?;
    let hash = B64.encode(digest::digest(&digest::SHA256, token.as_bytes()));
    c.execute("INSERT INTO sessions (hash, created_at) VALUES (?, ?)", params![hash, now])?;
    Ok(token)
}

fn cookie(token: &str, age: i64) -> String {
    format!("os={token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age={age}")
}

/// Ends this session and returns the cookie that clears it.
pub fn logout(req: &Request) -> rusqlite::Result<String> {
    if let Some(hash) = token_hash(req) {
        db().execute("DELETE FROM sessions WHERE hash = ?", [hash])?;
    }
    Ok(cookie("", 0))
}

// ---- password ----

fn derive(password: &str) -> String {
    let salt = random::<16>();
    let mut out = [0u8; 32];
    let n = NonZeroU32::new(ITERATIONS).expect("not zero");
    pbkdf2::derive(pbkdf2::PBKDF2_HMAC_SHA256, n, &salt, password.as_bytes(), &mut out);
    format!("{ITERATIONS}:{}:{}", B64.encode(salt), B64.encode(out))
}

fn matches(record: &str, password: &str) -> bool {
    let parse = || {
        let mut p = record.split(':');
        let n = p.next()?.parse::<NonZeroU32>().ok()?;
        Some((n, B64.decode(p.next()?).ok()?, B64.decode(p.next()?).ok()?))
    };
    // ring compares in constant time.
    parse().is_some_and(|(n, salt, hash)| pbkdf2::verify(pbkdf2::PBKDF2_HMAC_SHA256, n, &salt, password.as_bytes(), &hash).is_ok())
}

struct Throttle {
    tries: i64,
    since: i64,
}

impl Throttle {
    /// Takes one try, or says how many seconds until there is one. Being refused costs nothing, so
    /// guessing can delay the owner but never adds up to a longer lock.
    fn take(&mut self, now: i64) -> Result<(), i64> {
        // A clock set back must not freeze the refill.
        let gained = ((now - self.since) / REFILL_MS).max(0);
        self.tries = (self.tries + gained).min(BURST);
        self.since = if self.tries == BURST || now < self.since { now } else { self.since + gained * REFILL_MS };
        if self.tries == 0 {
            return Err((self.since + REFILL_MS - now + 999) / 1000);
        }
        self.tries -= 1;
        Ok(())
    }
}

static THROTTLE: Mutex<Throttle> = Mutex::new(Throttle { tries: BURST, since: 0 });
/// Held while hashing: one core at most. It also covers what follows a correct password, so a login
/// with the old password can't slip in while it is being changed.
static HASHING: Mutex<()> = Mutex::new(());

pub enum Fail {
    Wrong,
    /// Never says why: whoever is asking may not be the owner.
    Passkey,
    Wait(i64),
    Bad(String),
    Db(rusqlite::Error),
}

impl From<rusqlite::Error> for Fail {
    fn from(e: rusqlite::Error) -> Self {
        Fail::Db(e)
    }
}

/// Call with HASHING held.
fn verify(password: &str) -> Result<(), Fail> {
    // OS_PASSWORD only counts until a password is stored. Hashing it keeps both cases equally slow.
    static INITIAL: LazyLock<Option<String>> = LazyLock::new(|| env_password().map(|p| derive(&p)));
    let stored = meta_get(&db(), "password")?;
    let ok = password.len() <= MAX_PASSWORD && stored.as_ref().or(INITIAL.as_ref()).is_some_and(|r| matches(r, password));
    if !ok {
        return Err(Fail::Wrong);
    }
    THROTTLE.lock().unwrap_or_else(|e| e.into_inner()).tries = BURST;
    Ok(())
}

fn take_try() -> Result<(), Fail> {
    THROTTLE.lock().unwrap_or_else(|e| e.into_inner()).take(now_ms()).map_err(Fail::Wait)
}

/// Returns the session cookie.
pub fn login(password: &str) -> Result<String, Fail> {
    with_password(password, || Ok(open_session(&db())?))
}

/// Runs something only the password allows.
pub fn with_password<T>(password: &str, then: impl FnOnce() -> Result<T, Fail>) -> Result<T, Fail> {
    take_try()?;
    let _one = HASHING.lock().unwrap_or_else(|e| e.into_inner());
    verify(password)?;
    then()
}

/// Ends every other session. Passkeys stay: they are not derived from the password.
pub fn change_password(req: &Request, current: &str, next: &str) -> Result<(), Fail> {
    if next.chars().count() < MIN_PASSWORD || next.len() > MAX_PASSWORD {
        return Err(Fail::Bad(format!("La contraseña nueva debe tener al menos {MIN_PASSWORD} caracteres")));
    }
    with_password(current, || {
        let record = derive(next);
        let mut c = db();
        let tx = c.transaction()?;
        meta_set(&tx, "password", &record)?;
        tx.execute("DELETE FROM sessions WHERE hash <> ?", [token_hash(req).unwrap_or_default()])?;
        Ok(tx.commit()?)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(method: &str, url: &str, host: &str, origin: Option<&str>) -> Request {
        Request { method: method.into(), url: url.into(), host: Some(host.into()), origin: origin.map(Into::into), ..Default::default() }
    }

    #[test]
    fn local_mode_only_accepts_this_computer() {
        let ok = |h, o| access(&req("POST", "/api/action", h, o), 48620, None, || false).is_ok();
        assert!(ok("localhost:48620", None) && ok("127.0.0.1:48620", Some("http://localhost:48620")));
        for (h, o) in [
            ("evil.test:48620", None), ("localhost", None), ("localhost:1", None), ("localhost:486200", None), ("", None),
            ("localhost:48620", Some("https://evil.test")), ("localhost:48620", Some("null")),
            ("localhost:48620", Some("https://localhost:48620")), (PROBE_HOST, None),
        ] {
            assert!(!ok(h, o), "{h} {o:?}");
        }
    }

    #[test]
    fn cloud_mode_needs_the_host_the_origin_and_a_session() {
        let own = Some("https://os.test");
        let go = |m, u, h, o, s: bool| access(&req(m, u, h, o), 1, Some("os.test"), || s);
        assert_eq!(go("GET", "/api/state?x=1", "os.test", None, true), Ok(()));
        assert_eq!(go("POST", "/api/os", "os.test", own, true), Ok(()));
        assert_eq!(go("GET", "/", "os.test", None, false), Ok(()));
        for path in ["/api/login", "/api/login/passkey"] {
            assert_eq!(go("POST", path, "os.test", own, false), Ok(()), "{path}");
        }
        assert_eq!(go("GET", "/api/login/challenge", "os.test", None, false), Ok(()));
        for path in [
            "/api/state", "/api/backup", "/api/os?since=/api/login", "/api/sessionx", "/api/login/", "/api/unknown",
            "/api/passkeys", "/api/login/passkeys", "/api/login/challenge/",
        ] {
            assert_eq!(go("GET", path, "os.test", None, false), Err(Denied::Login), "{path}");
        }
        assert_eq!(go("POST", "/api/passkeys", "os.test", own, false), Err(Denied::Login));
        for (m, u, h, o) in [
            ("GET", "/", "localhost:1", None), ("GET", "/", "os.test.evil.test", None), ("POST", "/api/os", "os.test", None),
            ("POST", "/api/os", "os.test", Some("http://os.test")), ("POST", "/api/os", "os.test", Some("https://evil.test")),
            ("POST", "/api/login/passkey", "os.test", Some("https://evil.test")),
            ("GET", "/api/state", PROBE_HOST, None), ("GET", "/", PROBE_HOST, None), ("POST", "/api/session", PROBE_HOST, own),
        ] {
            assert_eq!(go(m, u, h, o, true), Err(Denied::Foreign), "{m} {u} {h} {o:?}");
        }
        assert_eq!(go("GET", "/api/session", PROBE_HOST, None, false), Ok(()));
    }

    #[test]
    fn only_the_hash_of_a_session_is_stored() {
        let c = crate::db::open().unwrap();
        let token = new_session(&c).unwrap();
        let with = |cookie: String| Request { cookie: Some(cookie), ..Default::default() };
        assert!(has_session(&c, &with(format!("a=b; os={token}"))));
        let stored: String = c.query_row("SELECT hash FROM sessions", [], |r| r.get(0)).unwrap();
        assert_ne!(stored, token);
        for bad in [format!("os={stored}"), format!("xos={token}"), "os=".into(), String::new()] {
            assert!(!has_session(&c, &with(bad)));
        }
        c.execute("UPDATE sessions SET created_at = created_at - ?", [SESSION_SECS * 1000]).unwrap();
        assert!(!has_session(&c, &with(format!("os={token}"))));
    }

    #[test]
    fn passwords_are_salted_and_verified() {
        let r = derive("correcto caballo");
        assert!(matches(&r, "correcto caballo") && !matches(&r, "correcto caball") && !matches("", "") && !matches("1::", ""));
        assert_ne!(r, derive("correcto caballo"));
    }

    #[test]
    fn guessing_is_slowed_but_never_locks_the_owner_out() {
        let mut t = Throttle { tries: BURST, since: 0 };
        let mut now = 1_000_000;
        assert_eq!((0..100).filter(|_| t.take(now).is_ok()).count() as i64, BURST);
        assert_eq!(t.take(now), Err(10));
        // Someone hammering for an hour gets the refill and nothing else...
        let hits = (0..3600).filter(|_| { now += 1000; t.take(now).is_ok() }).count();
        assert_eq!(hits, 360);
        // ...and the wait afterwards is no longer than before.
        assert!(t.take(now).is_err() && t.take(now + REFILL_MS).is_ok());
        // A clock set back doesn't freeze it.
        let _ = t.take(0);
        assert!(t.take(REFILL_MS).is_ok());
    }
}
