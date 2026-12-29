//! Reminders sent to the phone as Web Push: VAPID (RFC 8292) and aes128gcm encryption (RFC 8291).
use crate::db::{db, meta};
use crate::net::{now_ms, AGENT};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ring::rand::{SecureRandom, SystemRandom};
use ring::signature::{EcdsaKeyPair, KeyPair, ECDSA_P256_SHA256_FIXED_SIGNING};
use ring::{aead, agreement, hkdf};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use std::sync::{Condvar, Mutex};
use std::time::Duration;

const MAX_REMINDERS: usize = 500;
const MAX_SUBS: i64 = 20;
const LATE_MS: i64 = 3_600_000;
const RETRY_MS: i64 = 60_000;
const RECORD: usize = 4096;

// ---- encryption ----

struct Len(usize);
impl hkdf::KeyType for Len {
    fn len(&self) -> usize {
        self.0
    }
}

fn hkdf<const N: usize>(salt: &[u8], secret: &[u8], info: &[&[u8]]) -> Option<[u8; N]> {
    let mut out = [0; N];
    hkdf::Salt::new(hkdf::HKDF_SHA256, salt).extract(secret).expand(info, Len(N)).ok()?.fill(&mut out).ok()?;
    Some(out)
}

/// Everything after the key agreement, so the RFC's example can be checked.
fn seal(shared: &[u8], server_key: &[u8], phone_key: &[u8], auth: &[u8], salt: &[u8; 16], text: &[u8]) -> Option<Vec<u8>> {
    if text.len() + 1 + aead::AES_128_GCM.tag_len() > RECORD {
        return None;
    }
    let ikm: [u8; 32] = hkdf(auth, shared, &[b"WebPush: info\0", phone_key, server_key])?;
    let key: [u8; 16] = hkdf(salt, &ikm, &[b"Content-Encoding: aes128gcm\0"])?;
    let nonce: [u8; 12] = hkdf(salt, &ikm, &[b"Content-Encoding: nonce\0"])?;
    let mut data = text.to_vec();
    data.push(2); // marks the last record
    aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_128_GCM, &key).ok()?)
        .seal_in_place_append_tag(aead::Nonce::assume_unique_for_key(nonce), aead::Aad::empty(), &mut data)
        .ok()?;
    let mut out = salt.to_vec();
    out.extend((RECORD as u32).to_be_bytes());
    out.push(server_key.len() as u8);
    out.extend(server_key);
    out.extend(data);
    Some(out)
}

fn encrypt(phone_key: &[u8], auth: &[u8], text: &[u8]) -> Option<Vec<u8>> {
    let rng = SystemRandom::new();
    let mut salt = [0; 16];
    rng.fill(&mut salt).ok()?;
    let mine = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng).ok()?;
    let server_key = mine.compute_public_key().ok()?;
    let peer = agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, phone_key);
    agreement::agree_ephemeral(mine, &peer, |shared| seal(shared, server_key.as_ref(), phone_key, auth, &salt, text)).ok()?
}

// ---- VAPID ----

fn vapid_key(c: &Connection) -> rusqlite::Result<EcdsaKeyPair> {
    let rng = SystemRandom::new();
    let stored = meta(c, "vapid", || {
        B64.encode(EcdsaKeyPair::generate_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &rng).expect("sin números aleatorios"))
    })?;
    let der = B64.decode(stored).unwrap_or_default();
    EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &der, &rng)
        .map_err(|_| rusqlite::Error::InvalidColumnName("vapid".into()))
}

fn authorization(key: &EcdsaKeyPair, audience: &str, now_s: i64) -> Option<String> {
    // Push services want a contact here. The server's own address says nothing about its owner.
    let contact = format!("https://{}", crate::auth::cloud().unwrap_or("example.com"));
    let claims = json!({ "aud": audience, "exp": now_s + 12 * 3600, "sub": contact }).to_string();
    let unsigned = format!("{}.{}", B64.encode(r#"{"typ":"JWT","alg":"ES256"}"#), B64.encode(claims));
    let signature = key.sign(&SystemRandom::new(), unsigned.as_bytes()).ok()?;
    Some(format!("vapid t={unsigned}.{}, k={}", B64.encode(signature), B64.encode(key.public_key())))
}

/// The origin of a real push service, or None. Subscriptions decide where the server connects to,
/// so anything else could be used to reach internal hosts.
fn push_origin(endpoint: &str) -> Option<&str> {
    let (host, path) = endpoint.strip_prefix("https://")?.split_once('/')?;
    let known = ["web.push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com"].contains(&host)
        || host.strip_suffix(".web.push.apple.com").or(host.strip_suffix(".notify.windows.com")).is_some_and(|sub| {
            !sub.is_empty() && sub.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.')
        });
    let clean = endpoint.len() <= 1024 && path.bytes().all(|b| b.is_ascii_graphic());
    (known && clean).then(|| &endpoint[.."https://".len() + host.len()])
}

// ---- sending ----

struct Sub {
    endpoint: String,
    p256dh: String,
    auth: String,
}

enum Sent {
    Yes,
    Gone,
    Failed(String),
}

fn post(key: &EcdsaKeyPair, sub: &Sub, text: &[u8]) -> Sent {
    let request = || {
        let body = encrypt(&B64.decode(&sub.p256dh).ok()?, &B64.decode(&sub.auth).ok()?, text)?;
        Some((authorization(key, push_origin(&sub.endpoint)?, now_ms() / 1000)?, body))
    };
    let Some((auth, body)) = request() else { return Sent::Failed("no se pudo cifrar".into()) };
    let sent = AGENT
        .post(&sub.endpoint)
        .config()
        .max_redirects(0)
        .build()
        .header("Authorization", &auth)
        .header("Content-Type", "application/octet-stream")
        .header("Content-Encoding", "aes128gcm")
        .header("TTL", "3600")
        .header("Urgency", "high")
        .send(&body[..]);
    match sent.map(|r| r.status().as_u16()) {
        Ok(200..=299) => Sent::Yes,
        Ok(404 | 410) => Sent::Gone,
        Ok(s) => Sent::Failed(format!("HTTP {s}")),
        Err(e) => Sent::Failed(e.to_string()),
    }
}

/// Sends to every device. Err when there were devices but none could be reached.
fn broadcast(payload: &Value) -> Result<usize, Box<dyn std::error::Error>> {
    let (key, subs) = {
        let c = db();
        let mut q = c.prepare("SELECT endpoint, p256dh, auth FROM push_subs")?;
        let subs = q
            .query_map([], |r| Ok(Sub { endpoint: r.get(0)?, p256dh: r.get(1)?, auth: r.get(2)? }))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        (vapid_key(&c)?, subs)
    };
    let text = payload.to_string();
    let (mut ok, mut failed) = (0, None);
    for sub in &subs {
        match post(&key, sub, text.as_bytes()) {
            Sent::Yes => ok += 1,
            Sent::Gone => {
                db().execute("DELETE FROM push_subs WHERE endpoint = ?", [&sub.endpoint])?;
            }
            Sent::Failed(e) => {
                eprintln!("[push] {e}");
                failed = Some(e);
            }
        }
    }
    match failed {
        Some(e) if ok == 0 => Err(e.into()),
        _ => Ok(ok),
    }
}

// ---- schedule ----

static CHANGED: Mutex<bool> = Mutex::new(false);
static WAKE: Condvar = Condvar::new();

/// Makes the reminder thread look at the list again.
pub fn wake() {
    *CHANGED.lock().unwrap_or_else(|e| e.into_inner()) = true;
    WAKE.notify_one();
}

fn sleep(ms: Option<i64>) {
    let g = CHANGED.lock().unwrap_or_else(|e| e.into_inner());
    let mut g = match ms {
        Some(ms) => WAKE.wait_timeout_while(g, Duration::from_millis(ms.max(0) as u64), |c| !*c).unwrap_or_else(|e| e.into_inner()).0,
        None => WAKE.wait_while(g, |c| !*c).unwrap_or_else(|e| e.into_inner()),
    };
    *g = false;
}

/// Sends what is due, one reminder at a time, and returns how long until there is more to do.
fn send_due() -> Result<Option<i64>, Box<dyn std::error::Error>> {
    loop {
        let now = now_ms();
        let next = {
            let c = db();
            c.execute("DELETE FROM reminders WHERE at < ?", [now - LATE_MS])?;
            c.query_row("SELECT rowid, at, tag, title, body, url FROM reminders ORDER BY at LIMIT 1", [], |r| {
                let s = |i| r.get::<_, String>(i);
                Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, json!({ "tag": s(2)?, "title": s(3)?, "body": s(4)?, "url": s(5)? })))
            })
            .optional()?
        };
        let Some((row, at, payload)) = next else { return Ok(None) };
        if at > now {
            return Ok(Some(at - now));
        }
        // A failure leaves it in the table: it is tried again until it is too late to be useful.
        broadcast(&payload)?;
        db().execute("DELETE FROM reminders WHERE rowid = ? AND at = ?", [row, at])?;
    }
}

pub fn run() {
    loop {
        let wait = send_due().unwrap_or_else(|e| {
            eprintln!("[push] {e}");
            Some(RETRY_MS)
        });
        sleep(wait);
    }
}

// ---- API ----

pub enum Fail {
    Bad(&'static str),
    Db(rusqlite::Error),
}

impl From<rusqlite::Error> for Fail {
    fn from(e: rusqlite::Error) -> Self {
        Fail::Db(e)
    }
}

pub fn info() -> rusqlite::Result<Value> {
    let c = db();
    let count: i64 = c.query_row("SELECT COUNT(*) FROM push_subs", [], |r| r.get(0))?;
    Ok(json!({ "key": B64.encode(vapid_key(&c)?.public_key()), "count": count }))
}

/// Replaces the list of upcoming reminders.
pub fn replace(c: &mut Connection, body: &Value, now: i64) -> Result<(), Fail> {
    let items = body["items"].as_array().ok_or(Fail::Bad("Lista inválida"))?;
    if items.len() > MAX_REMINDERS {
        return Err(Fail::Bad("Demasiados recordatorios"));
    }
    let tx = c.transaction()?;
    // One that is due right now is no longer in the client's list, but still has to be sent.
    tx.execute("DELETE FROM reminders WHERE at > ?", [now])?;
    for r in items {
        let at = r["at"].as_f64().ok_or(Fail::Bad("Recordatorio inválido"))? as i64;
        // Together these always fit in one encrypted record.
        let text = |k: &str, max| {
            r[k].as_str().unwrap_or("").chars().map(|c| if c.is_control() { ' ' } else { c }).take(max).collect::<String>()
        };
        if at > now {
            tx.execute(
                "INSERT INTO reminders (at, tag, title, body, url) VALUES (?, ?, ?, ?, ?)",
                params![at, text("tag", 200), text("title", 100), text("body", 300), text("url", 200)],
            )?;
        }
    }
    tx.commit()?;
    Ok(())
}

fn subscribe(c: &Connection, sub: &Value) -> Result<(), Fail> {
    let endpoint = sub["endpoint"].as_str().filter(|e| push_origin(e).is_some()).ok_or(Fail::Bad("Servicio de notificaciones desconocido"))?;
    let key = |k: &str| sub["keys"][k].as_str().map(|s| s.trim_end_matches('=')).filter(|s| s.len() <= 100);
    let bytes = |s: Option<&str>| s.and_then(|s| B64.decode(s).ok()).unwrap_or_default();
    let (p256dh, auth) = (key("p256dh"), key("auth"));
    // Encrypting something proves the key is a valid point.
    if bytes(auth).len() != 16 || encrypt(&bytes(p256dh), &bytes(auth), b"").is_none() {
        return Err(Fail::Bad("Suscripción inválida"));
    }
    c.execute(
        "INSERT INTO push_subs (endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, created_at = excluded.created_at",
        params![endpoint, p256dh, auth, now_ms()],
    )?;
    c.execute(
        "DELETE FROM push_subs WHERE endpoint NOT IN (SELECT endpoint FROM push_subs ORDER BY created_at DESC, rowid DESC LIMIT ?)",
        [MAX_SUBS],
    )?;
    Ok(())
}

pub fn act(a: &Value) -> Result<(), Fail> {
    if a["test"] == true {
        let body = if a["lang"] == "es" { "Las notificaciones funcionan." } else { "Notifications work." };
        let payload = json!({ "title": "Personal OS", "body": body, "tag": "test", "url": "/" });
        return match broadcast(&payload) {
            Ok(0) => Err(Fail::Bad("No hay dispositivos suscritos")),
            Ok(_) => Ok(()),
            Err(_) => Err(Fail::Bad("No se pudo enviar la notificación")),
        };
    }
    if a["remove"] == true {
        db().execute("DELETE FROM push_subs WHERE endpoint = ?", [a["endpoint"].as_str().unwrap_or("")])?;
        return Ok(());
    }
    subscribe(&db(), &a["subscription"])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn b(s: &str) -> Vec<u8> {
        B64.decode(s).unwrap()
    }

    const PHONE: &str = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";

    #[test]
    fn matches_the_example_in_rfc_8291() {
        let server = b("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
        let salt: [u8; 16] = b("DGv6ra1nlYgDCS1FRnbzlw").try_into().unwrap();
        let shared = b("kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs");
        let out = seal(&shared, &server, &b(PHONE), &b("BTBZMqHH6r4Tts7J_aSIgg"), &salt, b"When I grow up, I want to be a watermelon").unwrap();
        let (header, data) = out.split_at(86);
        assert_eq!(
            [B64.encode(header), B64.encode(data)],
            [
                "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
                "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ"
            ]
        );
    }

    #[test]
    fn the_phone_can_decrypt() {
        let rng = SystemRandom::new();
        let phone = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng).unwrap();
        let public = phone.compute_public_key().unwrap();
        let auth = [7u8; 16];
        let out = encrypt(public.as_ref(), &auth, b"hola").unwrap();
        let (salt, server, data) = (&out[..16], &out[21..86], &out[86..]);
        let peer = agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, server);
        let mut data = data.to_vec();
        let text = agreement::agree_ephemeral(phone, &peer, |shared| {
            let ikm: [u8; 32] = hkdf(&auth, shared, &[b"WebPush: info\0", public.as_ref(), server]).unwrap();
            let key: [u8; 16] = hkdf(salt, &ikm, &[b"Content-Encoding: aes128gcm\0"]).unwrap();
            let nonce = hkdf(salt, &ikm, &[b"Content-Encoding: nonce\0"]).unwrap();
            let key = aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_128_GCM, &key).unwrap());
            key.open_in_place(aead::Nonce::assume_unique_for_key(nonce), aead::Aad::empty(), &mut data).unwrap().to_vec()
        });
        assert_eq!(text.unwrap(), b"hola\x02");
    }

    #[test]
    fn signs_a_token_the_push_service_can_verify() {
        let c = crate::db::open().unwrap();
        let key = vapid_key(&c).unwrap();
        assert_eq!(key.public_key().as_ref(), vapid_key(&c).unwrap().public_key().as_ref());
        let header = authorization(&key, "https://web.push.apple.com", 1000).unwrap();
        let (token, public) = header.strip_prefix("vapid t=").unwrap().split_once(", k=").unwrap();
        let (unsigned, signature) = token.rsplit_once('.').unwrap();
        ring::signature::UnparsedPublicKey::new(&ring::signature::ECDSA_P256_SHA256_FIXED, b(public))
            .verify(unsigned.as_bytes(), &b(signature))
            .unwrap();
        let claims: Value = serde_json::from_slice(&b(unsigned.split_once('.').unwrap().1)).unwrap();
        assert_eq!(claims, json!({ "aud": "https://web.push.apple.com", "exp": 44_200, "sub": "https://example.com" }));
    }

    #[test]
    fn only_real_push_services_are_contacted() {
        assert_eq!(push_origin("https://web.push.apple.com/abc"), Some("https://web.push.apple.com"));
        for ok in ["https://a.web.push.apple.com/x", "https://fcm.googleapis.com/fcm/send/x:y", "https://wns2-by3p.notify.windows.com/w/?token=a%2b", "https://updates.push.services.mozilla.com/wpush/v2/x"] {
            assert!(push_origin(ok).is_some(), "{ok}");
        }
        for bad in [
            "http://web.push.apple.com/x", "https://web.push.apple.com", "https://web.push.apple.com:22/x", "https://evilweb.push.apple.com/x",
            "https://web.push.apple.com@127.0.0.1/x", "https://127.0.0.1/web.push.apple.com/", "https://127.0.0.1#.notify.windows.com/",
            "https://127.0.0.1?.notify.windows.com/", "https://u@127.0.0.1:1\\.notify.windows.com/", "https://.notify.windows.com/", "https://notify.windows.com/x",
            "https://web.push.apple.com.evil.test/x", "https://fcm.googleapis.com/a b", "",
        ] {
            assert!(push_origin(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn a_new_list_replaces_the_future_but_not_what_is_due() {
        let mut c = crate::db::open().unwrap();
        let list = |c: &Connection| -> Vec<i64> {
            c.prepare("SELECT at FROM reminders ORDER BY at").unwrap().query_map([], |r| r.get(0)).unwrap().map(Result::unwrap).collect()
        };
        let ok = |c: &mut Connection, items: Value, now| replace(c, &json!({ "items": items }), now).is_ok();
        assert!(ok(&mut c, json!([{ "at": 50, "title": "past" }, { "at": 200, "title": "a" }, { "at": 300 }]), 100));
        assert_eq!(list(&c), [200, 300]);
        assert!(ok(&mut c, json!([{ "at": 400 }]), 250));
        assert_eq!(list(&c), [200, 400]);
        assert!(!ok(&mut c, json!([{ "at": 500 }, { "at": "x" }]), 250) && !ok(&mut c, json!(vec![json!({ "at": 500 }); 501]), 250));
        assert_eq!(list(&c), [200, 400]);
    }

    #[test]
    fn the_longest_reminder_fits_in_a_record() {
        let mut c = crate::db::open().unwrap();
        let long = "\u{1F600}".repeat(2000);
        let item = json!({ "at": 200, "tag": long, "title": long, "body": long, "url": long });
        assert!(replace(&mut c, &json!({ "items": [item] }), 100).is_ok());
        let payload = c
            .query_row("SELECT tag, title, body, url FROM reminders", [], |r| {
                let s = |i| r.get::<_, String>(i);
                Ok(json!({ "tag": s(0)?, "title": s(1)?, "body": s(2)?, "url": s(3)? }).to_string())
            })
            .unwrap();
        assert!(encrypt(&b(PHONE), &[0; 16], payload.as_bytes()).is_some());
    }

    #[test]
    fn subscriptions_need_valid_keys() {
        let c = crate::db::open().unwrap();
        let sub = |key: &str, auth: &str| json!({ "endpoint": "https://web.push.apple.com/x", "keys": { "p256dh": key, "auth": auth } });
        assert!(subscribe(&c, &sub(PHONE, "BTBZMqHH6r4Tts7J_aSIgg==")).is_ok());
        assert!(subscribe(&c, &sub("BCVx", "BTBZMqHH6r4Tts7J_aSIgg")).is_err());
        assert!(subscribe(&c, &sub(&B64.encode([4u8; 65]), "BTBZMqHH6r4Tts7J_aSIgg")).is_err());
        assert!(subscribe(&c, &sub(PHONE, "BTBZ")).is_err());
    }
}
