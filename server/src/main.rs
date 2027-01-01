//! The whole OS in one process: API, news indexer, reminders and the embedded web app. Runs on this
//! computer without a login, or in the cloud behind one (see auth.rs).
mod auth;
mod calendar;
mod covers;
mod db;
mod history;
mod http;
mod ics;
mod items;
mod net;
mod news;
mod passkey;
mod posts;
mod push;
mod rank;
mod rss;
mod state;

use http::{Body, Reply, Request};
use serde::Serialize;
use serde_json::{json, Value};
use std::sync::OnceLock;
use std::time::Duration;

const DEFAULT_PORT: u16 = 48620;
static PORT: OnceLock<u16> = OnceLock::new();

const NO_CACHE: &str = "no-cache";
const WEEK: &str = "public, max-age=604800";

const KB: usize = 1024;

/// default-src also covers scripts: only our own files, nothing inline.
macro_rules! common_headers {
    ($extra:expr) => {
        concat!(
            "Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; ",
            "connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'\r\nReferrer-Policy: no-referrer\r\n",
            $extra
        )
    };
}

/// The web app, built into the binary by scripts/build.sh.
fn asset(path: &str, known: Option<&str>) -> Option<Reply> {
    macro_rules! file {
        ($mime:expr, $cache:expr, $name:expr) => {
            file!($mime, $cache, $name, "")
        };
        ($mime:expr, $cache:expr, $name:expr, $headers:expr) => {{
            const BYTES: &[u8] = include_bytes!(concat!("../../web/dist/", $name));
            static TAG: OnceLock<String> = OnceLock::new();
            let tag = TAG.get_or_init(|| sha1_smol::Sha1::from(BYTES).digest().to_string()[..16].to_string());
            let same = known.is_some_and(|k| k.contains(tag.as_str()));
            Some(Reply {
                status: if same { 304 } else { 200 },
                mime: $mime,
                cache: $cache,
                headers: format!("ETag: \"{tag}\"\r\n{}", if same { "" } else { $headers }),
                body: Body::Bytes(if same { &[] } else { BYTES }.into()),
            })
        }};
    }
    // Every browser that can run the app accepts gzip, so the plain files aren't even included.
    const GZIP: &str = "Content-Encoding: gzip\r\n";
    match path {
        "/app.js" => file!("text/javascript; charset=utf-8", NO_CACHE, "app.js.gz", GZIP),
        "/app.css" => file!("text/css; charset=utf-8", NO_CACHE, "app.css.gz", GZIP),
        "/theme.js" => file!("text/javascript; charset=utf-8", NO_CACHE, "theme.js"),
        "/sw.js" => file!("text/javascript; charset=utf-8", NO_CACHE, "sw.js"),
        "/manifest.webmanifest" => file!("application/manifest+json", NO_CACHE, "manifest.webmanifest"),
        "/icon.svg" => file!("image/svg+xml", WEEK, "icon.svg"),
        "/icon-192.png" => file!("image/png", WEEK, "icon-192.png"),
        "/icon-512.png" => file!("image/png", WEEK, "icon-512.png"),
        "/apple-touch-icon.png" => file!("image/png", WEEK, "apple-touch-icon.png"),
        "/geist.woff2" => file!("font/woff2", WEEK, "geist.woff2"),
        "/geist-mono.woff2" => file!("font/woff2", WEEK, "geist-mono.woff2"),
        // Anything else that isn't a file is a page of the web app, which has its own router.
        _ if !path.starts_with("/api/") && !path.contains('.') => file!("text/html; charset=utf-8", NO_CACHE, "index.html"),
        _ => None,
    }
}

fn json_reply(status: u16, body: Vec<u8>) -> Reply {
    Reply { status, mime: "application/json", cache: "no-store", headers: String::new(), body: Body::Bytes(body.into()) }
}

fn reply(status: u16, body: &impl Serialize) -> Reply {
    json_reply(status, serde_json::to_vec(body).unwrap_or_default())
}

fn bad(msg: &str) -> Reply {
    reply(400, &json!({ "error": msg }))
}

fn done() -> Reply {
    reply(200, &json!({ "ok": true }))
}

fn db_reply<T: Serialize>(r: rusqlite::Result<T>) -> Reply {
    r.map_or_else(
        |e| {
            eprintln!("[db] {e}");
            reply(500, &json!({ "error": "Error de base de datos" }))
        },
        |v| reply(200, &v),
    )
}

fn decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = |j: usize| b.get(j).and_then(|c| (*c as char).to_digit(16));
        match (b[i], hex(i + 1), hex(i + 2)) {
            (b'%', Some(h), Some(l)) => {
                out.push((h * 16 + l) as u8);
                i += 2;
            }
            (b'+', ..) => out.push(b' '),
            (c, ..) => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Access control, and how large a body the route takes.
fn gate(req: &Request) -> Result<usize, Reply> {
    match auth::check(req, *PORT.get().unwrap_or(&DEFAULT_PORT)) {
        Ok(()) if req.url == "/api/os" || req.url == "/api/reminders" => Ok(KB * KB),
        Ok(()) if req.url == "/api/restore" => Ok(32 * KB * KB),
        Ok(()) => Ok(64 * KB),
        Err(auth::Denied::Foreign) => Err(reply(403, &json!({ "error": "Acceso denegado" }))),
        Err(auth::Denied::Login) => Err(reply(401, &json!({ "error": "Inicia sesión", "login": true }))),
    }
}

fn auth_failed(e: auth::Fail) -> Reply {
    match e {
        auth::Fail::Wrong => reply(401, &json!({ "error": "Contraseña incorrecta" })),
        auth::Fail::Passkey => reply(401, &json!({ "error": "No se pudo entrar con la llave de acceso" })),
        auth::Fail::Wait(s) => {
            let mut r = reply(429, &json!({ "error": format!("Demasiados intentos. Prueba de nuevo en {s} s.") }));
            r.headers = format!("Retry-After: {s}\r\n");
            r
        }
        auth::Fail::Bad(msg) => bad(&msg),
        auth::Fail::Db(e) => db_reply::<()>(Err(e)),
    }
}

fn post_auth(req: &Request, path: &str, body: &Value) -> Reply {
    let text = |k: &str| body[k].as_str().unwrap_or("");
    let Some(host) = auth::cloud() else {
        return bad("Solo hace falta contraseña en la nube");
    };
    let cookie = match path {
        "/api/login" => auth::login(text("password")),
        "/api/login/passkey" => passkey::login(&db::db(), body, host, net::now_ms()),
        "/api/passkeys" => return passkey::act(req, body, host).map_or_else(auth_failed, |v| reply(200, &v)),
        "/api/logout" => auth::logout(req).map_err(Into::into),
        _ => match auth::change_password(req, text("current"), text("next")) {
            Ok(()) => return done(),
            Err(e) => return auth_failed(e),
        },
    };
    match cookie {
        Ok(c) => {
            let mut r = done();
            r.headers = format!("Set-Cookie: {c}\r\n");
            r
        }
        Err(e) => auth_failed(e),
    }
}

fn backup() -> Reply {
    match db::backup() {
        Ok(f) => Reply {
            status: 200,
            mime: "application/octet-stream",
            cache: "no-store",
            headers: format!("Content-Disposition: attachment; filename=\"personal-os-{}.db\"\r\n", &db::now_iso()[..10]),
            body: Body::File(f),
        },
        Err(e) => {
            eprintln!("[backup] {e}");
            reply(500, &json!({ "error": "No se pudo crear la copia" }))
        }
    }
}

fn handle(req: &Request) -> Reply {
    let (path, query) = req.url.split_once('?').unwrap_or((&req.url, ""));
    let param = |k: &str| {
        query.split('&').find_map(|p| p.split_once('=').filter(|(n, _)| *n == k)).map_or_else(String::new, |(_, v)| decode(v))
    };
    let q = || param("q").trim().chars().take(80).collect::<String>();
    let symbol = || param("symbol").trim().to_uppercase();

    match (req.method.as_str(), path) {
        ("GET", "/api/session") => reply(200, &json!({ "cloud": auth::cloud().is_some(), "ok": auth::logged_in(req) })),
        ("GET", "/api/login/challenge") => reply(200, &json!({ "challenge": passkey::login_challenge(net::now_ms()) })),
        ("GET", "/api/passkeys") => db_reply(passkey::list(&db::db())),
        ("GET", "/api/os") => match items::read(&db::db(), param("since").parse().unwrap_or(0)) {
            Ok(b) => json_reply(200, b),
            Err(e) => db_reply::<()>(Err(e)),
        },
        ("GET", "/api/push") => db_reply(push::info()),
        ("GET", "/api/backup") => backup(),
        ("GET", "/api/calendar") => {
            let r = match calendar::read(&param("from"), &param("to")) {
                Ok(v) => reply(200, &v),
                Err(calendar::Fail::Bad(msg)) => bad(&msg),
                Err(calendar::Fail::Db(e)) => db_reply::<()>(Err(e)),
            };
            release_memory();
            r
        }
        ("GET", "/api/state") => db_reply(state::build(&param("profile"))),
        // The totals of every day or, with a day, what was held on it.
        ("GET", "/api/history") => match param("day").as_str() {
            "" => db_reply(history::days(&db::db(), &param("profile"), &param("portfolio"))),
            day => db_reply(history::assets(&db::db(), &param("profile"), &param("portfolio"), day)),
        },
        ("GET", "/api/news") => db_reply(news::read(&q())),
        ("GET", "/api/posts") => {
            let r = reply(200, &posts::read());
            release_memory();
            r
        }
        ("GET", "/api/price") => {
            let key = net::price_key(&param("kind"), &symbol());
            let price = if symbol().is_empty() { None } else { net::get_prices(vec![key]).into_values().next().flatten() };
            reply(200, &json!({ "price": price }))
        }
        ("GET", "/api/chart") => match net::get_chart(&param("kind"), &symbol(), &param("range")) {
            Some(points) if !symbol().is_empty() => reply(200, &json!({ "points": points })),
            _ => bad("Parámetros inválidos"),
        },
        ("GET", "/api/icon") => match net::get_icon(&param("kind"), &param("symbol")) {
            // Private: which icons are asked for tells what is in the portfolio.
            Some(png) => Reply {
                status: 200,
                mime: "image/png",
                cache: "private, max-age=604800",
                headers: String::new(),
                body: Body::Bytes(png.into()),
            },
            None => reply(404, &Value::Null),
        },
        // Another website could use it in an <img> to make this server download whatever it wants.
        ("GET", "/api/cover") if req.fetch_site.as_deref() != Some("same-origin") => reply(403, &Value::Null),
        ("GET", "/api/cover") => {
            let found = covers::read(&param("url"));
            release_memory();
            match found {
                Some((image, mime)) => Reply {
                    status: 200,
                    mime,
                    cache: "private, max-age=604800",
                    headers: String::new(),
                    body: Body::Bytes(image.into()),
                },
                None => reply(404, &Value::Null),
            }
        }
        ("POST", _) => post(req, path, &q()),
        ("GET", _) => asset(path, req.if_none_match.as_deref()).unwrap_or_else(|| reply(404, &json!({ "error": "No existe" }))),
        _ => reply(405, &json!({ "error": "Método no permitido" })),
    }
}

fn restore(copy: &[u8]) -> Reply {
    let r = db::restore(copy);
    release_memory();
    push::wake();
    match r {
        Ok(()) => done(),
        Err(e) => {
            eprintln!("[restore] {e}");
            bad("No se pudo restaurar: el archivo no es una copia válida")
        }
    }
}

fn post(req: &Request, path: &str, q: &str) -> Reply {
    if path == "/api/restore" {
        return restore(&req.body);
    }
    let body: Value = serde_json::from_slice(&req.body).unwrap_or_default();
    match path {
        "/api/login" | "/api/login/passkey" | "/api/logout" | "/api/password" | "/api/passkeys" => post_auth(req, path, &body),
        "/api/os" => match items::write(&mut db::db(), &body) {
            Ok(b) => json_reply(200, b),
            Err(items::Fail::Bad(msg)) => bad(&msg),
            Err(items::Fail::Db(e)) => db_reply::<()>(Err(e)),
        },
        "/api/reminders" | "/api/push" => {
            let r = if path == "/api/push" { push::act(&body) } else { push::replace(&mut db::db(), &body, net::now_ms()) };
            match r {
                Ok(()) => {
                    push::wake();
                    done()
                }
                Err(push::Fail::Bad(msg)) => bad(msg),
                Err(push::Fail::Db(e)) => db_reply::<()>(Err(e)),
            }
        }
        "/api/calendar" => {
            let r = match calendar::act(&body) {
                Ok(()) => done(),
                Err(calendar::Fail::Bad(msg)) => bad(&msg),
                Err(calendar::Fail::Db(e)) => db_reply::<()>(Err(e)),
            };
            release_memory();
            r
        }
        "/api/action" => match state::act(&body) {
            Ok(v) => reply(200, &v),
            Err(state::Fail::Bad(msg)) => bad(msg),
            Err(state::Fail::Db(e)) => db_reply::<()>(Err(e)),
        },
        "/api/news" => match (body["type"].as_str(), body["id"].as_str()) {
            (Some("read"), Some(id)) => db_reply(news::mark_read(id).map(|()| json!({ "ok": true }))),
            (Some("refresh"), _) => {
                let r = db_reply(news::refresh_now().and_then(|()| news::read(q)));
                release_memory();
                r
            }
            _ => bad("Acción desconocida"),
        },
        _ => reply(404, &json!({ "error": "No existe" })),
    }
}

/// Hands pages freed by a news poll back to the system instead of keeping them for later.
fn release_memory() {
    #[cfg(target_os = "macos")]
    {
        extern "C" {
            fn malloc_zone_pressure_relief(zone: *mut std::ffi::c_void, goal: usize) -> usize;
        }
        // SAFETY: a null zone with goal 0 is the documented "all zones, as much as possible" call.
        unsafe { malloc_zone_pressure_relief(std::ptr::null_mut(), 0) };
    }
    #[cfg(all(target_os = "linux", target_env = "gnu"))]
    {
        extern "C" {
            fn malloc_trim(pad: usize) -> i32;
        }
        // SAFETY: takes no pointers and may be called from any thread.
        unsafe { malloc_trim(0) };
    }
}

/// In a container the server is process 1, which ignores SIGTERM unless it handles it. SQLite needs
/// no goodbye: whatever was committed is already in its log.
#[cfg(target_os = "linux")]
fn exit_on_sigterm() {
    extern "C" {
        fn signal(sig: i32, handler: extern "C" fn(i32)) -> usize;
        fn _exit(code: i32) -> !;
    }
    extern "C" fn quit(_: i32) {
        // SAFETY: _exit is async-signal-safe.
        unsafe { _exit(0) }
    }
    // SAFETY: 15 is SIGTERM and the handler has the signature C expects.
    unsafe { signal(15, quit) };
}

/// Checks every minute what is due, so work resumes promptly after the Mac sleeps.
fn background() {
    let mut hour = String::new();
    loop {
        if let Err(e) = news::refresh_if_due() {
            eprintln!("[news] {e}");
        }
        let now = db::now_iso()[..13].to_string();
        if now != hour {
            // Records the hourly PnL snapshot and the day's net worth for every profile, even with no browser open.
            for id in state::profile_ids().unwrap_or_default() {
                if let Err(e) = state::build(&id) {
                    eprintln!("[snapshot] {e}");
                }
            }
            hour = now;
        }
        release_memory();
        let before = net::now_ms();
        std::thread::sleep(Duration::from_secs(60));
        if net::now_ms() - before > 90_000 {
            push::wake(); // the Mac slept, and timers don't count that time
        }
    }
}

/// A bug in one job must not end the schedule.
fn keep_running(job: fn()) {
    std::thread::spawn(move || loop {
        let _ = std::panic::catch_unwind(job);
        std::thread::sleep(Duration::from_secs(60));
    });
}

fn main() {
    #[cfg(target_os = "linux")]
    exit_on_sigterm();
    if let Err(e) = auth::check_config() {
        eprintln!("{e}");
        std::process::exit(1);
    }
    let port = *PORT.get_or_init(|| std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(DEFAULT_PORT));
    let address = if auth::cloud().is_some() { "0.0.0.0" } else { "127.0.0.1" };
    let listener = std::net::TcpListener::bind((address, port)).unwrap_or_else(|e| {
        eprintln!("Could not open port {port}: {e}");
        std::process::exit(1);
    });
    match auth::cloud() {
        Some(host) => println!("Personal OS at https://{host} (port {port})"),
        None => println!("Personal OS at http://localhost:{port}"),
    }

    keep_running(background);
    keep_running(push::run);
    http::listen(
        listener,
        http::App {
            gate,
            handle,
            too_large: || reply(413, &json!({ "error": "Demasiado grande" })),
            on_panic: || reply(500, &json!({ "error": "Error interno" })),
            headers: if auth::cloud().is_some() {
                common_headers!("Strict-Transport-Security: max-age=31536000\r\n")
            } else {
                common_headers!("")
            },
        },
    );
}
