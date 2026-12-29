//! Generic store for everything that isn't portfolio, news or calendars. The server doesn't know the
//! fields: clients send merge patches and pull whatever changed after the revision they already have.
use crate::db::{meta, meta_set, uid};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{Map, Value};

const MAX_OPS: usize = 500;
const MAX_DATA: usize = 64 * 1024;

pub enum Fail {
    Bad(String),
    Db(rusqlite::Error),
}

impl From<rusqlite::Error> for Fail {
    fn from(e: rusqlite::Error) -> Self {
        Fail::Db(e)
    }
}

fn last_rev(c: &Connection) -> rusqlite::Result<i64> {
    // Rows are never removed, so the highest revision in the table is the global counter.
    c.query_row("SELECT COALESCE(MAX(rev), 0) FROM items", [], |r| r.get(0))
}

/// A client ahead of us means an older backup was restored: a new epoch makes every client start over.
fn check_epoch(c: &Connection, since: i64) -> rusqlite::Result<()> {
    if since > last_rev(c)? { meta_set(c, "epoch", &uid()) } else { Ok(()) }
}

fn changes(c: &Connection, since: i64) -> rusqlite::Result<Vec<u8>> {
    let mut out = format!("{{\"epoch\":\"{}\",\"rev\":{},\"items\":[", meta(c, "epoch", uid)?, last_rev(c)?);
    let mut q = c.prepare("SELECT kind, id, data FROM items WHERE rev > ?1 AND (?1 > 0 OR data IS NOT NULL) ORDER BY rev")?;
    let mut rows = q.query([since.max(0)])?;
    let mut sep = "";
    while let Some(r) = rows.next()? {
        // Kinds and ids need no escaping (see `key`) and data is already JSON.
        let (k, i, d): (String, String, Option<String>) = (r.get(0)?, r.get(1)?, r.get(2)?);
        out.push_str(&format!("{sep}{{\"k\":\"{k}\",\"i\":\"{i}\",\"d\":"));
        out.push_str(d.as_deref().unwrap_or("null"));
        out.push('}');
        sep = ",";
    }
    out.push_str("]}");
    Ok(out.into_bytes())
}

/// JSON with every item changed after `since`.
pub fn read(c: &Connection, since: i64) -> rusqlite::Result<Vec<u8>> {
    check_epoch(c, since)?;
    changes(c, since)
}

fn key<'a>(op: &'a Value, name: &str, max: usize, ok: fn(u8) -> bool) -> Result<&'a str, Fail> {
    op[name]
        .as_str()
        .filter(|s| (1..=max).contains(&s.len()) && s.bytes().all(ok))
        .ok_or_else(|| Fail::Bad(format!("Operación inválida: {name}")))
}

fn apply(c: &Connection, op: &Value, rev: i64) -> Result<bool, Fail> {
    let kind = key(op, "k", 16, |b| b.is_ascii_lowercase())?;
    let id = key(op, "i", 80, |b| b.is_ascii_alphanumeric() || b":_-".contains(&b))?;
    let stored: Option<String> =
        c.query_row("SELECT data FROM items WHERE kind = ? AND id = ?", [kind, id], |r| r.get(0)).optional()?.flatten();
    let data = match (&op["d"], &op["x"]) {
        (Value::Null, Value::Bool(true)) if stored.is_none() => return Ok(false),
        (Value::Null, Value::Bool(true)) => None,
        (Value::Object(_), Value::Null) if stored.is_none() && op["n"] != true => return Ok(false),
        (Value::Object(patch), Value::Null) => {
            let mut item: Map<String, Value> = stored.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
            for (k, v) in patch {
                if v.is_null() {
                    item.remove(k);
                } else {
                    item.insert(k.clone(), v.clone());
                }
            }
            let text = Value::Object(item).to_string();
            if text.len() > MAX_DATA {
                return Err(Fail::Bad("El elemento es demasiado grande".into()));
            }
            Some(text)
        }
        _ => return Err(Fail::Bad("Operación inválida".into())),
    };
    c.execute(
        "INSERT INTO items (kind, id, data, rev) VALUES (?, ?, ?, ?)
         ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, rev = excluded.rev",
        params![kind, id, data, rev],
    )?;
    Ok(true)
}

/// Applies every op or none, then answers like `read`.
pub fn write(c: &mut Connection, body: &Value) -> Result<Vec<u8>, Fail> {
    let ops = body["ops"].as_array().ok_or_else(|| Fail::Bad("Faltan las operaciones".into()))?;
    if ops.len() > MAX_OPS {
        return Err(Fail::Bad("Demasiadas operaciones".into()));
    }
    let since = body["since"].as_i64().unwrap_or(0);
    let tx = c.transaction()?;
    check_epoch(&tx, since)?;
    let mut rev = last_rev(&tx)?;
    for op in ops {
        rev += i64::from(apply(&tx, op, rev + 1)?);
    }
    let out = changes(&tx, since)?;
    tx.commit()?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn post(c: &mut Connection, since: i64, ops: Value) -> Value {
        match write(c, &json!({ "since": since, "ops": ops })) {
            Ok(b) => serde_json::from_slice(&b).unwrap(),
            Err(Fail::Bad(e)) => json!({ "error": e }),
            Err(Fail::Db(e)) => panic!("{e}"),
        }
    }
    fn get(c: &Connection, since: i64) -> Value {
        serde_json::from_slice(&read(c, since).unwrap()).unwrap()
    }

    #[test]
    fn merges_and_null_removes_a_key() {
        let mut c = crate::db::open().unwrap();
        post(&mut c, 0, json!([{ "k": "task", "i": "a", "n": true, "d": { "title": "x", "due": "1", "skip": null } }]));
        let r = post(&mut c, 1, json!([{ "k": "task", "i": "a", "d": { "due": null, "tags": [1, null], "title": "é\"\n" } }]));
        assert_eq!(r["rev"], 2);
        assert_eq!(r["items"], json!([{ "k": "task", "i": "a", "d": { "title": "é\"\n", "tags": [1, null] } }]));
        // A retried create merges.
        let r = post(&mut c, 0, json!([{ "k": "task", "i": "a", "n": true, "d": { "due": "2" } }]));
        assert_eq!(r["items"][0]["d"], json!({ "title": "é\"\n", "tags": [1, null], "due": "2" }));
    }

    #[test]
    fn only_a_create_brings_back_a_deleted_item() {
        let mut c = crate::db::open().unwrap();
        let ops = json!([
            { "k": "task", "i": "ghost", "d": { "a": 1 } }, { "k": "task", "i": "ghost", "x": true },
            { "k": "task", "i": "a", "n": true, "d": { "old": 1 } }, { "k": "task", "i": "a", "x": true },
            { "k": "task", "i": "a", "x": true }, { "k": "task", "i": "a", "d": { "late": 1 } }
        ]);
        let r = post(&mut c, 0, ops);
        assert_eq!((&r["rev"], &r["items"]), (&json!(2), &json!([])));
        assert_eq!(get(&c, 1)["items"], json!([{ "k": "task", "i": "a", "d": null }]));
        let r = post(&mut c, 2, json!([{ "k": "task", "i": "a", "n": true, "d": { "new": 1 } }]));
        assert_eq!(r["items"], json!([{ "k": "task", "i": "a", "d": { "new": 1 } }]));
    }

    #[test]
    fn sends_only_what_changed() {
        let mut c = crate::db::open().unwrap();
        post(&mut c, 0, json!([{ "k": "a", "i": "1", "n": true, "d": {} }, { "k": "b", "i": "1", "n": true, "d": {} }]));
        assert_eq!(get(&c, 0)["items"].as_array().unwrap().len(), 2);
        assert_eq!(get(&c, 1)["items"], json!([{ "k": "b", "i": "1", "d": {} }]));
        let last = get(&c, 2);
        assert_eq!((&last["rev"], &last["items"]), (&json!(2), &json!([])));
        assert_eq!(last["epoch"], get(&c, 0)["epoch"]);
        // A client from the future of a restored backup has to start over.
        assert_ne!(last["epoch"], get(&c, 3)["epoch"]);
    }

    #[test]
    fn a_bad_op_applies_nothing() {
        let mut c = crate::db::open().unwrap();
        let good = json!({ "k": "a", "i": "1", "n": true, "d": {} });
        for bad in [
            json!({ "k": "A", "i": "1", "x": true }), json!({ "k": "abcdefghijklmnopq", "i": "1", "x": true }),
            json!({ "k": "a", "i": "", "x": true }), json!({ "k": "a", "i": "a b", "x": true }), json!({ "k": "a", "i": "1" }),
            json!({ "k": "a", "i": "1", "d": [] }), json!({ "k": "a", "i": "1", "d": {}, "x": true }), json!(null),
            json!({ "k": "a", "i": "2", "n": true, "d": { "t": "x".repeat(MAX_DATA) } }),
        ] {
            assert!(post(&mut c, 0, json!([good, bad]))["error"].is_string(), "{bad}");
        }
        assert!(post(&mut c, 0, json!(vec![good; MAX_OPS + 1]))["error"].is_string());
        assert_eq!(get(&c, 0)["rev"], 0);
    }
}
