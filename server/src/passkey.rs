//! Passkeys (WebAuthn): logging in with a device's fingerprint, face or PIN instead of the password. Only what
//! one user needs: discoverable credentials, the user always verified, no attestation. Signature counters are
//! ignored because synced passkeys don't have one.
use crate::auth::{self, Fail};
use crate::db::db;
use crate::http::Request;
use crate::net::now_ms;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ring::digest::{digest, SHA256};
use ring::{hmac, signature};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use std::sync::{LazyLock, Mutex};

const TTL_MS: i64 = 300_000;
const MAX_KEYS: i64 = 20;
const MAX_NAME: usize = 60;

const LOGIN: &str = "login";
const NOT_CREATED: &str = "No se pudo crear la llave de acceso";

/// Flags in the authenticator data.
const PRESENT_AND_VERIFIED: u8 = 0x01 | 0x04;
const HAS_CREDENTIAL: u8 = 0x40;

// ---- challenges ----

/// Nonce and expiry; the rest of a challenge is their HMAC.
const SIGNED: usize = 16 + 8;

/// A challenge carries its own proof, so nothing is stored for a visitor who asks for one and there is no
/// list to fill up. A restart makes the pending ones useless.
fn challenge(purpose: &str, now: i64) -> String {
    let mut c = auth::random::<16>().to_vec();
    c.extend((now + TTL_MS).to_be_bytes());
    let tag = hmac::sign(&KEY, &[purpose.as_bytes(), &c].concat());
    c.extend(tag.as_ref());
    B64.encode(c)
}

static KEY: LazyLock<hmac::Key> = LazyLock::new(|| hmac::Key::new(hmac::HMAC_SHA256, &auth::random::<32>()));

fn expiry(challenge: &[u8], purpose: &str, now: i64) -> Option<i64> {
    let (signed, tag) = challenge.split_at_checked(SIGNED)?;
    hmac::verify(&KEY, &[purpose.as_bytes(), signed].concat(), tag).ok()?;
    let expiry = i64::from_be_bytes(signed[16..].try_into().ok()?);
    (expiry > now).then_some(expiry)
}

/// False if it was already used. Only for challenges that passed every other check, so just the owner's are kept.
fn spend(challenge: Vec<u8>, expiry: i64, now: i64) -> bool {
    static SPENT: Mutex<Vec<(i64, Vec<u8>)>> = Mutex::new(Vec::new());
    let mut spent = SPENT.lock().unwrap_or_else(|e| e.into_inner());
    spent.retain(|(until, _)| *until > now);
    let new = spent.iter().all(|(_, c)| *c != challenge);
    if new {
        spent.push((expiry, challenge));
    }
    new
}

// ---- what the browser sends ----

fn bytes(body: &Value, field: &str) -> Option<Vec<u8>> {
    B64.decode(body[field].as_str()?).ok()
}

/// What the browser vouches for: that this page, and no other, answered one of our challenges.
fn check_client(raw: &[u8], kind: &str, purpose: &str, host: &str, now: i64) -> Option<(Vec<u8>, i64)> {
    let d: Value = serde_json::from_slice(raw).ok()?;
    let challenge = bytes(&d, "challenge")?;
    let expiry = expiry(&challenge, purpose, now)?;
    let ours = d["type"] == kind && d["origin"] == format!("https://{host}") && matches!(d["crossOrigin"], Value::Null | Value::Bool(false));
    ours.then_some((challenge, expiry))
}

/// What the authenticator vouches for. Layout: 32 bytes of hash of the domain, 1 of flags, 4 of counter.
fn check_authenticator(data: &[u8], host: &str, flags: u8) -> bool {
    data.len() >= 37 && data[..32] == *digest(&SHA256, host.as_bytes()).as_ref() && data[32] & flags == flags
}

/// The credential id in the data of a new passkey: after the counter, 16 bytes of model, 2 of length and the id.
fn credential_id(data: &[u8]) -> Option<&[u8]> {
    let length = u16::from_be_bytes(data.get(53..55)?.try_into().ok()?) as usize;
    // The public key follows, so the id can't be the end.
    let (id, key) = data[55..].split_at_checked(length)?;
    ((16..=1023).contains(&length) && !key.is_empty()).then_some(id)
}

/// The only two kinds of key accepted, each with a fixed length and header, so no ASN.1 has to be parsed:
/// ES256 (P-256, uncompressed) and RS256 (2048 bits and exponent 65537, what Windows Hello makes).
fn public_key(spki: &[u8]) -> Option<(i64, signature::UnparsedPublicKey<&[u8]>)> {
    const P256: &[u8] = b"\x30\x59\x30\x13\x06\x07\x2a\x86\x48\xce\x3d\x02\x01\x06\x08\x2a\x86\x48\xce\x3d\x03\x01\x07\x03\x42\x00";
    const RSA: &[u8] = b"\x30\x82\x01\x22\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00\x03\x82\x01\x0f\x00";
    const MODULUS: &[u8] = b"\x30\x82\x01\x0a\x02\x82\x01\x01\x00";
    if let Some(point) = spki.strip_prefix(P256).filter(|k| k.len() == 65 && k[0] == 4) {
        return Some((-7, signature::UnparsedPublicKey::new(&signature::ECDSA_P256_SHA256_ASN1, point)));
    }
    let key = spki.strip_prefix(RSA).filter(|k| k.len() == 270 && k.starts_with(MODULUS) && k.ends_with(b"\x02\x03\x01\x00\x01"))?;
    Some((-257, signature::UnparsedPublicKey::new(&signature::RSA_PKCS1_2048_8192_SHA256, key)))
}

// ---- logging in ----

pub fn login_challenge(now: i64) -> String {
    challenge(LOGIN, now)
}

/// Returns the session cookie. It doesn't count towards the password throttle: there is nothing to guess, and
/// strangers could use it up. What they can make us do is an HMAC and a lookup; a signature is only checked for
/// a passkey that exists, and the caller's hold on the database keeps it to one at a time.
pub fn login(c: &Connection, body: &Value, host: &str, now: i64) -> Result<String, Fail> {
    let id = verify(c, body, host, now)?.ok_or(Fail::Passkey)?;
    c.execute("UPDATE passkeys SET used_at = ? WHERE id = ?", params![now, id])?;
    Ok(auth::open_session(c)?)
}

/// The id of the passkey that signed this login, or None.
fn verify(c: &Connection, body: &Value, host: &str, now: i64) -> rusqlite::Result<Option<String>> {
    let read = || Some((bytes(body, "id")?, bytes(body, "client")?, bytes(body, "data")?, bytes(body, "signature")?));
    let Some((id, client, mut data, signature)) = read() else { return Ok(None) };
    let Some((challenge, expiry)) = check_client(&client, "webauthn.get", LOGIN, host, now) else { return Ok(None) };
    if !check_authenticator(&data, host, PRESENT_AND_VERIFIED) {
        return Ok(None);
    }
    let id = B64.encode(id);
    let spki: Option<Vec<u8>> = c.query_row("SELECT public_key FROM passkeys WHERE id = ?", [&id], |r| r.get(0)).optional()?;
    data.extend(digest(&SHA256, &client).as_ref());
    let signed = spki.is_some_and(|k| public_key(&k).is_some_and(|(_, key)| key.verify(&data, &signature).is_ok()));
    Ok((signed && spend(challenge, expiry, now)).then_some(id))
}

// ---- managing them ----

pub fn list(c: &Connection) -> rusqlite::Result<Vec<Value>> {
    c.prepare("SELECT id, name, created_at, used_at FROM passkeys ORDER BY created_at")?
        .query_map([], |r| {
            let (id, name, created, used): (String, String, i64, Option<i64>) = r.try_into()?;
            Ok(json!({ "id": id, "name": name, "createdAt": created, "usedAt": used }))
        })?
        .collect()
}

pub fn act(req: &Request, body: &Value, host: &str) -> Result<Value, Fail> {
    let id = body["id"].as_str().unwrap_or("");
    // Tied to the session that gave the password, so changing the password also cancels what others had started.
    let purpose = || format!("register:{}", auth::token_hash(req).unwrap_or_default());
    match body["type"].as_str() {
        // A passkey outlives the session that adds it, so a session alone isn't enough. Asked before the device
        // creates anything, so a typo doesn't leave it with a passkey that opens nothing.
        Some("start") => {
            has_room(&db())?;
            return auth::with_password(body["password"].as_str().unwrap_or(""), || {
                Ok(json!({ "challenge": challenge(&purpose(), now_ms()), "known": list(&db())? }))
            });
        }
        Some("add") => {
            let c = db();
            if !auth::has_session(&c, req) {
                return Err(Fail::Bad(NOT_CREATED.into()));
            }
            add(&c, body, &purpose(), host, now_ms())?;
        }
        Some("rename") => {
            db().execute("UPDATE passkeys SET name = ? WHERE id = ?", [&name(body)?, id])?;
        }
        Some("remove") => {
            db().execute("DELETE FROM passkeys WHERE id = ?", [id])?;
        }
        _ => return Err(Fail::Bad("Acción desconocida".into())),
    }
    Ok(json!({ "ok": true }))
}

fn name(body: &Value) -> Result<String, Fail> {
    let name = body["name"].as_str().unwrap_or("").trim();
    if name.is_empty() || name.chars().count() > MAX_NAME {
        return Err(Fail::Bad("Nombre inválido".into()));
    }
    Ok(name.into())
}

fn has_room(c: &Connection) -> Result<(), Fail> {
    let n: i64 = c.query_row("SELECT COUNT(*) FROM passkeys", [], |r| r.get(0))?;
    if n >= MAX_KEYS {
        return Err(Fail::Bad("Demasiadas llaves de acceso".into()));
    }
    Ok(())
}

fn add(c: &Connection, body: &Value, purpose: &str, host: &str, now: i64) -> Result<(), Fail> {
    let name = name(body)?;
    has_room(c)?;
    let (id, spki) = created(body, purpose, host, now).ok_or_else(|| Fail::Bad(NOT_CREATED.into()))?;
    let added = c.execute(
        "INSERT INTO passkeys (id, public_key, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING",
        params![id, spki, name, now],
    )?;
    if added == 0 {
        return Err(Fail::Bad(NOT_CREATED.into()));
    }
    Ok(())
}

/// The id and the public key of a new passkey. Nobody signs the key ("none" attestation): it is trusted because
/// it comes from a session that has just given the password.
fn created(body: &Value, purpose: &str, host: &str, now: i64) -> Option<(String, Vec<u8>)> {
    let (id, spki, data) = (bytes(body, "id")?, bytes(body, "key")?, bytes(body, "data")?);
    let (challenge, expiry) = check_client(&bytes(body, "client")?, "webauthn.create", purpose, host, now)?;
    let ok = check_authenticator(&data, host, PRESENT_AND_VERIFIED | HAS_CREDENTIAL)
        && credential_id(&data)? == id
        && body["alg"] == public_key(&spki)?.0
        && spend(challenge, expiry, now);
    ok.then(|| (B64.encode(id), spki))
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::rand::SystemRandom;
    use ring::signature::{EcdsaKeyPair, KeyPair, ECDSA_P256_SHA256_ASN1_SIGNING};

    const HOST: &str = "os.test";
    const ORIGIN: &str = "https://os.test";
    const NOW: i64 = 1_800_000_000_000;
    const ID: &[u8] = &[7; 32];

    /// What an authenticator and a browser would send. Each test changes one thing.
    struct Device {
        key: EcdsaKeyPair,
        origin: &'static str,
        rp: &'static str,
        kind: &'static str,
        flags: u8,
        cross: bool,
        id: Vec<u8>,
    }

    impl Device {
        fn new() -> Self {
            let rng = SystemRandom::new();
            let pkcs8 = EcdsaKeyPair::generate_pkcs8(&ECDSA_P256_SHA256_ASN1_SIGNING, &rng).unwrap();
            let key = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_ASN1_SIGNING, pkcs8.as_ref(), &rng).unwrap();
            Self { key, origin: ORIGIN, rp: HOST, kind: "webauthn.get", flags: 0x05, cross: false, id: ID.into() }
        }

        fn spki(&self) -> Vec<u8> {
            let header = B64.decode("MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE").unwrap();
            [&header[..], &self.key.public_key().as_ref()[1..]].concat()
        }

        fn client(&self, challenge: &str) -> Vec<u8> {
            json!({ "type": self.kind, "challenge": challenge, "origin": self.origin, "crossOrigin": self.cross }).to_string().into()
        }

        fn data(&self) -> Vec<u8> {
            [digest(&SHA256, self.rp.as_bytes()).as_ref(), &[self.flags, 0, 0, 0, 0]].concat()
        }

        fn login(&self, challenge: &str) -> Value {
            let (client, data) = (self.client(challenge), self.data());
            let message = [&data[..], digest(&SHA256, &client).as_ref()].concat();
            let signature = self.key.sign(&SystemRandom::new(), &message).unwrap();
            json!({ "id": B64.encode(&self.id), "client": B64.encode(client), "data": B64.encode(data), "signature": B64.encode(signature) })
        }

        fn register(&self, challenge: &str) -> Value {
            let length = (ID.len() as u16).to_be_bytes();
            let data = [&self.data()[..], &[0; 16], &length, ID, b"cose key"].concat();
            json!({
                "id": B64.encode(&self.id), "client": B64.encode(self.client(challenge)), "data": B64.encode(data),
                "key": B64.encode(self.spki()), "alg": -7, "name": " Mac ",
            })
        }
    }

    /// A device whose passkey is already registered.
    fn registered() -> (Connection, Device) {
        let (c, d) = (crate::db::open().unwrap(), Device::new());
        c.execute("INSERT INTO passkeys VALUES (?, ?, 'Mac', 1, NULL)", params![B64.encode(ID), d.spki()]).unwrap();
        (c, d)
    }

    fn sessions(c: &Connection) -> i64 {
        c.query_row("SELECT COUNT(*) FROM sessions", [], |r| r.get(0)).unwrap()
    }

    #[test]
    fn a_passkey_logs_in_once_per_challenge() {
        let (c, d) = registered();
        let body = d.login(&login_challenge(NOW));
        assert!(login(&c, &body, HOST, NOW + TTL_MS - 1).is_ok_and(|cookie| cookie.starts_with("os=") && cookie.contains("HttpOnly")));
        assert_eq!((sessions(&c), list(&c).unwrap()[0]["usedAt"].as_i64()), (1, Some(NOW + TTL_MS - 1)));
        assert!(matches!(login(&c, &body, HOST, NOW + TTL_MS - 1), Err(Fail::Passkey)), "replayed");
        assert!(login(&c, &d.login(&login_challenge(NOW)), HOST, NOW).is_ok());
        assert_eq!(sessions(&c), 2);
    }

    #[test]
    fn a_login_fails_if_anything_is_off() {
        let cases: [(&str, fn(&mut Device)); 8] = [
            ("origin", |d| d.origin = "https://evil.test"),
            ("scheme", |d| d.origin = "http://os.test"),
            ("subdomain", |d| d.origin = "https://a.os.test"),
            ("rp id", |d| d.rp = "evil.test"),
            ("ceremony", |d| d.kind = "webauthn.create"),
            ("user verification", |d| d.flags = 0x01),
            ("user presence", |d| d.flags = 0x04),
            ("cross origin", |d| d.cross = true),
        ];
        let (c, mut d) = registered();
        for (what, change) in cases {
            let good = Device { key: d.key, ..Device::new() };
            d = good;
            change(&mut d);
            assert!(matches!(login(&c, &d.login(&login_challenge(NOW)), HOST, NOW), Err(Fail::Passkey)), "{what}");
        }
        d = Device { key: d.key, ..Device::new() };

        let ch = login_challenge(NOW);
        let mut forged = B64.decode(&ch).unwrap();
        forged[20] ^= 1; // a later expiry
        for (what, challenge, now) in [
            ("expired", ch.as_str(), NOW + TTL_MS),
            ("forged", &B64.encode(forged), NOW),
            ("made up", &B64.encode([1; 56]), NOW),
            ("empty", "", NOW),
            ("for registering", &challenge("register:", NOW), NOW),
        ] {
            assert!(matches!(login(&c, &d.login(challenge), HOST, now), Err(Fail::Passkey)), "{what}");
        }

        let good = d.login(&ch);
        for field in ["id", "client", "data", "signature"] {
            let mut body = good.clone();
            let mut b = bytes(&body, field).unwrap();
            *b.last_mut().unwrap() ^= 1;
            body[field] = B64.encode(b).into();
            assert!(matches!(login(&c, &body, HOST, NOW), Err(Fail::Passkey)), "tampered {field}");
            body[field] = Value::Null;
            assert!(matches!(login(&c, &body, HOST, NOW), Err(Fail::Passkey)), "missing {field}");
        }
        let other = Device::new();
        assert!(matches!(login(&c, &other.login(&ch), HOST, NOW), Err(Fail::Passkey)), "another key");
        assert_eq!(sessions(&c), 0);
        // None of the failures spent the challenge, and it stops working when the passkey is deleted.
        assert!(login(&c, &good, HOST, NOW).is_ok());
        c.execute("DELETE FROM passkeys", []).unwrap();
        assert!(matches!(login(&c, &d.login(&login_challenge(NOW)), HOST, NOW), Err(Fail::Passkey)), "deleted");
    }

    #[test]
    fn registering_checks_the_challenge_and_the_new_credential() {
        let c = crate::db::open().unwrap();
        let new = || Device { kind: "webauthn.create", flags: 0x45, ..Device::new() };
        let start = || challenge("register:me", NOW);
        let try_add = |body: &Value| add(&c, body, "register:me", HOST, NOW);

        let cases: [(&str, fn(&mut Device)); 7] = [
            ("origin", |d| d.origin = "https://evil.test"),
            ("rp id", |d| d.rp = "evil.test"),
            ("ceremony", |d| d.kind = "webauthn.get"),
            ("user verification", |d| d.flags = 0x41),
            ("user presence", |d| d.flags = 0x44),
            ("no credential", |d| d.flags = 0x05),
            ("another id", |d| d.id[0] ^= 1),
        ];
        for (what, change) in cases {
            let mut d = new();
            change(&mut d);
            assert!(try_add(&d.register(&start())).is_err(), "{what}");
        }
        for (what, challenge) in [("login", login_challenge(NOW)), ("session", challenge("register:other", NOW)), ("expired", challenge("register:me", NOW - TTL_MS))] {
            assert!(try_add(&new().register(&challenge)).is_err(), "{what}");
        }
        let d = new();
        for (field, value) in [
            ("alg", json!(-257)), ("alg", Value::Null), ("name", json!("  ")), ("name", json!("x".repeat(MAX_NAME + 1))),
            ("key", json!(B64.encode(&d.spki()[1..]))), ("key", json!(B64.encode([d.spki(), vec![0]].concat()))), ("data", json!(B64.encode(d.data()))),
        ] {
            let mut body = d.register(&start());
            body[field] = value;
            assert!(try_add(&body).is_err(), "{field}");
        }
        assert!(list(&c).unwrap().is_empty());

        let body = d.register(&start());
        assert!(try_add(&body).is_ok());
        assert_eq!(list(&c).unwrap(), [json!({ "id": B64.encode(ID), "name": "Mac", "createdAt": NOW, "usedAt": null })]);
        c.execute("DELETE FROM passkeys", []).unwrap();
        assert!(try_add(&body).is_err(), "replayed");
        assert!(try_add(&d.register(&start())).is_ok());
        assert!(try_add(&d.register(&start())).is_err(), "same id twice");
        // The key that was stored is the one that signs.
        let d = Device { kind: "webauthn.get", flags: 0x05, ..d };
        assert!(login(&c, &d.login(&login_challenge(NOW)), HOST, NOW).is_ok());
    }

    #[test]
    fn there_is_a_limit_of_passkeys() {
        let c = crate::db::open().unwrap();
        for i in 0..MAX_KEYS {
            assert!(has_room(&c).is_ok());
            c.execute("INSERT INTO passkeys VALUES (?, x'00', 'x', 1, NULL)", [i.to_string()]).unwrap();
        }
        assert!(has_room(&c).is_err());
    }

    /// Made with openssl over "personal os".
    #[test]
    fn rsa_keys_are_accepted_too() {
        let spki = B64.decode("MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAka9U0Eda1Utxd6Z6MZpceOv5Up3F97v4SJNrmLgt6-_3MlYSIWXOhZbqRlnnKjR60y\
             oV-YDTBqdGvdC0RNdcS1gpXMcSzptxu-XAnLKSgjwLiD6GXjKB7nbyDwfm9eFzEMbskrxcZ49XLZz1HcVZ_BHCgO7Bf-sU072TGCm2q_AEJg1I\
             lzDDtYIO-rfV_VrtQ24UxVwOXQJ01UNfH-LeoOdTWhH9QpLtQ6aRBX-aAhaZ07acF9NNX6__FTTWUYNgTt0FESUlUsmEzAscVmasomiMtn6ayj\
             VJ1YpCLDFjcP7bac3QP7bPHrHDsxAkeXLsKgaVcMhQl4JFqr3QeNJ_FQIDAQAB").unwrap();
        let sig = B64.decode("XKsLsK_c2_9ytlDuWexTVbTdpcyWAqJLcdUgTeqbl_Ey_YCsS17I5F2Bi8DdV2fdxGHLF68hD5Tkv0--5zUnYAugRG8nE_4CbE9yZQw0IHy46C\
             1nvw7E6gB6gDWhRYJcfvdUYH5dq1aOFiTaQKBUamCg0nRcJU6Py0DsNkiVEHYZ-uPPEvgP8UFuvFpmJF5pJexABcpZijty_mn4aG9AgicdB4Rl\
             II15Vw6lIySPkcpedm19Sd-iznXcyo2XerFUex_W4QhDm3AEs0_qZnBTXSjI45tMBOdDeIeuWvBWrS0u7ZKk4SatI4eRXYkKe6f238UGolFSKN\
             bok2Wh0TI1yA").unwrap();
        let (alg, key) = public_key(&spki).unwrap();
        assert!(alg == -257 && key.verify(b"personal os", &sig).is_ok() && key.verify(b"personal os.", &sig).is_err());
        assert!(public_key(&spki[..293]).is_none() && public_key(&[]).is_none());
    }
}
