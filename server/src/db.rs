use rusqlite::{Connection, OptionalExtension};
use std::os::unix::fs::OpenOptionsExt;
use std::path::PathBuf;
use std::sync::{LazyLock, Mutex, MutexGuard};

pub static DATA_DIR: LazyLock<PathBuf> = LazyLock::new(|| {
    let set = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
    set("PORTFOLIO_DATA_DIR")
        .or_else(|| set("HOME").filter(|_| cfg!(target_os = "macos")).map(|h| mac_dir(&h.join("Library/Application Support"))))
        .unwrap_or_else(|| PathBuf::from("data"))
});

/// The app was called Fabian OS: a folder with that name keeps being used. Same rule in desktop/main.swift.
fn mac_dir(support: &std::path::Path) -> PathBuf {
    let old = support.join("Fabian OS");
    if old.is_dir() { old } else { support.join("Personal OS") }
}

static DB: LazyLock<Mutex<Connection>> = LazyLock::new(|| Mutex::new(open().expect("could not open the database")));

/// The one shared connection. Never hold it across a network call.
pub fn db() -> MutexGuard<'static, Connection> {
    // A panic elsewhere can't leave SQLite inconsistent: open transactions roll back on drop.
    DB.lock().unwrap_or_else(|e| e.into_inner())
}

/// Unit tests get an empty database in memory, so they can never touch real data.
#[cfg(test)]
pub fn open() -> rusqlite::Result<Connection> {
    let c = Connection::open_in_memory()?;
    c.execute_batch(SCHEMA)?;
    Ok(c)
}

/// Creates (or truncates) a file only its owner can read.
pub fn create_private(path: &std::path::Path) -> std::io::Result<std::fs::File> {
    std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(path)
}

#[cfg(not(test))]
fn open() -> rusqlite::Result<Connection> {
    use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(&*DATA_DIR).ok();
    let path = DATA_DIR.join("portfolio.db");
    // SQLite gives its -wal and -shm files the mode of the database.
    std::fs::OpenOptions::new().append(true).create(true).mode(0o600).open(&path).ok();
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600)).ok();
    let c = Connection::open(path)?;
    c.busy_timeout(std::time::Duration::from_secs(5))?;
    c.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;
         PRAGMA cache_size = -512;
         PRAGMA journal_size_limit = 262144;",
    )?;
    c.execute_batch(SCHEMA)?;
    let profiles: i64 = c.query_row("SELECT COUNT(*) FROM profiles", [], |r| r.get(0))?;
    if profiles == 0 {
        let (id, now) = (uid(), now_iso());
        c.execute("INSERT INTO profiles (id, name, created_at) VALUES (?, 'Personal', ?)", [&id, &now])?;
        c.execute("INSERT INTO portfolios (id, profile_id, name, created_at) VALUES (?, ?, 'Personal', ?)", [&uid(), &id, &now])?;
    }
    Ok(c)
}

/// A value that is generated once and then kept with the database.
pub fn meta(c: &Connection, key: &str, make: impl FnOnce() -> String) -> rusqlite::Result<String> {
    if let Some(v) = meta_get(c, key)? {
        return Ok(v);
    }
    let v = make();
    meta_set(c, key, &v)?;
    Ok(v)
}

pub fn meta_get(c: &Connection, key: &str) -> rusqlite::Result<Option<String>> {
    c.query_row("SELECT value FROM meta WHERE key = ?", [key], |r| r.get(0)).optional()
}

pub fn meta_set(c: &Connection, key: &str, value: &str) -> rusqlite::Result<()> {
    c.execute("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value])?;
    Ok(())
}

/// A consistent copy of the whole database. The file has no name anymore, so it disappears once sent.
pub fn backup() -> Result<std::fs::File, Box<dyn std::error::Error>> {
    use std::os::unix::fs::DirBuilderExt;
    // SQLite creates the copy with default permissions, so a private folder protects it.
    let dir = DATA_DIR.join(format!("backup-{}", uid()));
    std::fs::DirBuilder::new().mode(0o700).create(&dir)?;
    let path = dir.join("copy.db");
    let copied = db().execute("VACUUM INTO ?", [path.to_string_lossy()]);
    let file = std::fs::File::open(&path);
    std::fs::remove_dir_all(&dir)?;
    copied?;
    Ok(file?)
}

/// Everything that decides who can log in: the password, the sessions and the passkeys.
struct Access {
    password: Option<String>,
    sessions: Vec<(String, i64)>,
    passkeys: Vec<(String, Vec<u8>, String, i64, Option<i64>)>,
}

impl Access {
    fn read(c: &Connection) -> rusqlite::Result<Self> {
        Ok(Self {
            password: meta_get(c, "password")?,
            sessions: c.prepare("SELECT hash, created_at FROM sessions")?.query_map([], |r| r.try_into())?.collect::<Result<_, _>>()?,
            passkeys: c
                .prepare("SELECT id, public_key, name, created_at, used_at FROM passkeys")?
                .query_map([], |r| r.try_into())?
                .collect::<Result<_, _>>()?,
        })
    }

    /// Replaces whatever access the database gives with this one.
    fn write(self, c: &Connection) -> rusqlite::Result<()> {
        c.execute_batch("DELETE FROM sessions; DELETE FROM passkeys; DELETE FROM meta WHERE key = 'password'")?;
        for s in self.sessions {
            c.execute("INSERT INTO sessions (hash, created_at) VALUES (?, ?)", s)?;
        }
        for p in self.passkeys {
            c.execute("INSERT INTO passkeys (id, public_key, name, created_at, used_at) VALUES (?, ?, ?, ?, ?)", p)?;
        }
        if let Some(p) = self.password {
            meta_set(c, "password", &p)?;
        }
        Ok(())
    }
}

/// Replaces the whole database with a backup. The current one stays in the data folder as before-<date>.db.
/// Who can log in belongs to the server, not to the backup (see Access).
pub fn restore(copy: &[u8]) -> Result<(), Box<dyn std::error::Error>> {
    use std::io::Write;
    let import = DATA_DIR.join("import.db");
    create_private(&import)?.write_all(copy)?;
    let check = Connection::open(&import).and_then(|c| {
        c.query_row("SELECT COUNT(*) FROM profiles", [], |r| r.get::<_, i64>(0))?;
        c.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))
    });
    for end in ["-wal", "-shm"] {
        std::fs::remove_file(DATA_DIR.join(format!("import.db{end}"))).ok(); // left by the check
    }
    if !matches!(check.as_deref(), Ok("ok")) {
        std::fs::remove_file(&import)?;
        return Err("no es una copia de Personal OS".into());
    }

    let mut c = db();
    let access = Access::read(&c)?;
    c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)")?;
    // Closes the current file before it moves.
    *c = Connection::open_in_memory()?;
    let path = DATA_DIR.join("portfolio.db");
    let old = DATA_DIR.join(format!("before-{}.db", chrono::Utc::now().format("%Y%m%d-%H%M%S")));
    std::fs::rename(&path, &old)?;
    let opened = std::fs::rename(&import, &path).map_err(Box::<dyn std::error::Error>::from).and_then(|()| Ok(open()?));
    match opened {
        Ok(new) => *c = new,
        Err(e) => {
            std::fs::rename(&old, &path)?;
            *c = open()?;
            return Err(e);
        }
    }
    let tx = c.transaction()?;
    access.write(&tx)?;
    // Every device drops its copy and reads everything again.
    meta_set(&tx, "epoch", &uid())?;
    tx.commit()?;
    Ok(())
}

pub fn now_iso() -> String {
    iso(chrono::Utc::now())
}

pub fn iso(t: chrono::DateTime<chrono::Utc>) -> String {
    t.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

/// Random UUID v4.
pub fn uid() -> String {
    use std::io::Read;
    let mut b = [0u8; 16];
    std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b)).expect("no /dev/urandom");
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    let h: String = b.iter().map(|x| format!("{x:02x}")).collect();
    format!("{}-{}-{}-{}-{}", &h[..8], &h[8..12], &h[12..16], &h[16..20], &h[20..])
}

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS portfolios (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL, created_at TEXT NOT NULL,
  cash REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS positions (
  id TEXT PRIMARY KEY,
  portfolio_id TEXT NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, symbol TEXT NOT NULL, quote TEXT NOT NULL, side TEXT NOT NULL,
  qty REAL NOT NULL, entry REAL NOT NULL, leverage REAL NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open', opened_at TEXT NOT NULL, closed_at TEXT, note TEXT
);
-- Realized PnL ledger: one row per (partial) close. This is the permanent PnL record.
CREATE TABLE IF NOT EXISTS pnl_events (
  id TEXT PRIMARY KEY, position_id TEXT NOT NULL,
  portfolio_id TEXT NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  ts TEXT NOT NULL, qty REAL NOT NULL, exit_price REAL NOT NULL,
  pnl_native REAL NOT NULL, pnl_currency TEXT NOT NULL, pnl_usd REAL NOT NULL,
  fees_usd REAL NOT NULL DEFAULT 0, symbol TEXT NOT NULL, kind TEXT NOT NULL,
  quote TEXT NOT NULL, side TEXT NOT NULL, leverage REAL NOT NULL, entry REAL NOT NULL
);
-- Hourly snapshots of each sub-portfolio, used for the PnL history chart.
CREATE TABLE IF NOT EXISTS snapshots (
  portfolio_id TEXT NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  bucket TEXT NOT NULL, value_usd REAL NOT NULL, unrealized_usd REAL NOT NULL, realized_usd REAL NOT NULL,
  PRIMARY KEY (portfolio_id, bucket)
);
-- One row per day with what each sub-portfolio held, used for the net worth history. assets is a JSON list.
CREATE TABLE IF NOT EXISTS net_worth_days (
  portfolio_id TEXT NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  day TEXT NOT NULL, at TEXT NOT NULL, cash REAL NOT NULL, value_usd REAL NOT NULL, assets TEXT NOT NULL,
  PRIMARY KEY (portfolio_id, day)
);
CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY, url TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL,
  source TEXT NOT NULL, category TEXT NOT NULL, feed_symbol TEXT, published_at TEXT NOT NULL, read_at TEXT
);
-- Per-feed HTTP validators and health, so unchanged feeds cost a 304 instead of a download.
CREATE TABLE IF NOT EXISTS news_feeds (
  url TEXT PRIMARY KEY, source TEXT NOT NULL, etag TEXT, last_modified TEXT, ok_at TEXT, error TEXT
);
-- Single values: data epoch, password hash, VAPID key.
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- Everything else in the OS. data NULL = deleted; the row stays so other clients learn about it.
CREATE TABLE IF NOT EXISTS items (
  kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT, rev INTEGER NOT NULL, PRIMARY KEY (kind, id)
);
-- Only a SHA-256 of each session token, so a leaked backup can't be used to log in.
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
-- id is the credential id in base64url, public_key its SPKI.
CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY, public_key BLOB NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL, used_at INTEGER
);
CREATE TABLE IF NOT EXISTS reminders (
  at INTEGER NOT NULL, tag TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, url TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at INTEGER NOT NULL
);
-- The downloaded copy lives in calendars/<id>.ics. checked_at is the last try, synced_at the last success.
CREATE TABLE IF NOT EXISTS calendars (
  id TEXT PRIMARY KEY, url TEXT NOT NULL UNIQUE, name TEXT NOT NULL, color TEXT NOT NULL,
  etag TEXT, last_modified TEXT, checked_at INTEGER NOT NULL DEFAULT 0, synced_at TEXT, error TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_items_rev ON items(rev);
CREATE INDEX IF NOT EXISTS idx_reminders_at ON reminders(at);
CREATE INDEX IF NOT EXISTS idx_positions_portfolio ON positions(portfolio_id);
CREATE INDEX IF NOT EXISTS idx_events_portfolio ON pnl_events(portfolio_id);
CREATE INDEX IF NOT EXISTS idx_news_published ON news(published_at);
";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_backup_never_changes_who_can_log_in() {
        let with = |name: &str, password: bool| {
            let c = open().unwrap();
            c.execute("INSERT INTO sessions (hash, created_at) VALUES (?, 1)", [name]).unwrap();
            c.execute("INSERT INTO passkeys VALUES (?, x'01ff', 'Mac', 2, NULL)", [name]).unwrap();
            c.execute("INSERT INTO passkeys VALUES (? || '2', x'02', 'iPhone', 3, 4)", [name]).unwrap();
            if password {
                meta_set(&c, "password", name).unwrap();
            }
            c
        };
        for own_password in [true, false] {
            let (server, backup) = (with("own", own_password), with("backup", true));
            Access::read(&server).unwrap().write(&backup).unwrap();
            let (now, before) = (Access::read(&backup).unwrap(), Access::read(&server).unwrap());
            assert_eq!(now.password, own_password.then(|| "own".to_string()));
            assert_eq!(now.sessions, [("own".to_string(), 1)]);
            assert_eq!(now.passkeys.len(), 2);
            assert_eq!(now.passkeys, before.passkeys);
        }
    }
}
