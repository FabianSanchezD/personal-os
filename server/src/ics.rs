//! Google Calendar iCal exports. Times are wall-clock in the event's own zone and recurrences expand in that wall time.

use chrono::{Datelike, Days, NaiveDate, NaiveDateTime, NaiveTime, TimeDelta, Weekday};
use serde::Serialize;
use std::borrow::Cow;
use std::collections::{HashMap, HashSet};

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Event {
    pub id: String,
    pub title: String,
    pub start: String,
    pub end: String,
    pub tz: Option<String>,
    #[serde(rename = "allDay")]
    pub all_day: bool,
    pub location: Option<String>,
    pub url: Option<String>,
}

// Bounds for hostile or broken files: output size, recurrence steps per call and length of copied text.
const MAX_EVENTS: usize = 10_000;
const MAX_STEPS: usize = 4_000_000;
const MAX_TEXT: usize = 500;
const MAX_SPAN: i64 = 3660 * 86_400;

/// Zone name to its smallest (standard) and largest (daylight) UTC offset in seconds, from VTIMEZONE.
type Zones = HashMap<String, (i64, i64)>;

#[derive(Clone)]
struct When {
    t: NaiveDateTime,
    date: bool,
    tz: Option<String>,
}

#[derive(Default)]
struct Raw<'a> {
    uid: Cow<'a, str>,
    title: Cow<'a, str>,
    location: Cow<'a, str>,
    url: Cow<'a, str>,
    conference: Cow<'a, str>,
    description: Cow<'a, str>,
    start: Option<When>,
    end: Option<When>,
    duration: Option<i64>,
    rrule: Cow<'a, str>,
    rdates: Vec<(When, Option<i64>)>,
    exdates: Vec<When>,
    rid: Option<When>,
    cancelled: bool,
}

/// Logical lines; only folded ones are copied.
fn unfold(s: &str) -> impl Iterator<Item = Cow<'_, str>> {
    let mut raw = s.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)).peekable();
    std::iter::from_fn(move || {
        let mut line = Cow::Borrowed(raw.next()?);
        while let Some(more) = raw.next_if(|l| l.starts_with([' ', '\t'])) {
            line.to_mut().push_str(&more[1..]);
        }
        Some(line)
    })
}

/// Contents of every complete `BEGIN:name` … `END:name` block.
fn blocks<'a>(s: &'a str, name: &'static str) -> impl Iterator<Item = &'a str> {
    let mut pos = 0;
    let mut open = None;
    s.split_inclusive('\n').filter_map(move |line| {
        let at = pos;
        pos += line.len();
        let (key, value) = line.trim_end().split_once(':')?;
        if !value.eq_ignore_ascii_case(name) {
            return None;
        }
        if key.eq_ignore_ascii_case("BEGIN") {
            open = Some(pos);
        } else if key.eq_ignore_ascii_case("END") {
            return open.take().map(|from| &s[from..at]);
        }
        None
    })
}

/// Splits on `sep` outside double quotes.
fn split_quoted(s: &str, sep: char) -> impl Iterator<Item = &str> {
    let mut quoted = false;
    s.split(move |c| {
        quoted ^= c == '"';
        c == sep && !quoted
    })
}

/// `NAME;PARAMS:VALUE` as name, parameters and the byte where the value starts.
fn property(line: &str) -> Option<(&str, &str, usize)> {
    let head = split_quoted(line, ':').next()?;
    if head.len() == line.len() {
        return None;
    }
    let (name, params) = head.split_once(';').unwrap_or((head, ""));
    Some((name, params, head.len() + 1))
}

fn param<'a>(params: &'a str, name: &str) -> Option<&'a str> {
    split_quoted(params, ';')
        .filter_map(|p| p.split_once('='))
        .find(|(k, _)| k.eq_ignore_ascii_case(name))
        .map(|(_, v)| v.trim_matches('"'))
}

fn number(s: &str, at: usize, len: usize) -> Option<u32> {
    let part = s.get(at..at + len)?;
    part.bytes().all(|b| b.is_ascii_digit()).then(|| part.parse().ok())?
}

/// `YYYYMMDD` or `YYYYMMDDTHHMMSS[Z]`.
fn when(value: &str, tzid: Option<&str>) -> Option<When> {
    let v = value.trim();
    let day = NaiveDate::from_ymd_opt(number(v, 0, 4)? as i32, number(v, 4, 2)?, number(v, 6, 2)?)?;
    if v.len() == 8 {
        return Some(When { t: day.and_time(NaiveTime::MIN), date: true, tz: None });
    }
    if v.get(8..9) != Some("T") {
        return None;
    }
    let t = day.and_hms_opt(number(v, 9, 2)?, number(v, 11, 2)?, number(v, 13, 2)?.min(59))?;
    let tz = if v.ends_with(['Z', 'z']) { Some("UTC") } else { tzid };
    Some(When { t, date: false, tz: tz.map(|z| z.chars().take(100).collect()) })
}

/// `[+-]P[nW][nD][T[nH][nM][nS]]` in seconds, clamped to 0..=ten years.
fn duration(v: &str) -> Option<i64> {
    let v = v.trim();
    let body = v.trim_start_matches(['+', '-']).strip_prefix(['P', 'p'])?;
    let (mut total, mut n) = (0i64, 0i64);
    for c in body.chars() {
        let unit = match c.to_ascii_uppercase() {
            '0'..='9' => {
                n = n.saturating_mul(10).saturating_add(c as i64 - '0' as i64);
                continue;
            }
            'T' => continue,
            'W' => 7 * 86_400,
            'D' => 86_400,
            'H' => 3600,
            'M' => 60,
            'S' => 1,
            _ => return None,
        };
        total = total.saturating_add(n.saturating_mul(unit));
        n = 0;
    }
    Some(if v.starts_with('-') { 0 } else { total.min(MAX_SPAN) })
}

fn parse_event(block: &str) -> Raw<'_> {
    let mut ev = Raw::default();
    let mut nested = 0usize;
    for line in unfold(block) {
        let Some((name, params, at)) = property(&line) else { continue };
        let is = |n: &str| name.eq_ignore_ascii_case(n);
        // VALARM and friends carry their own DESCRIPTION and DURATION.
        if is("BEGIN") || is("END") {
            nested = if is("BEGIN") { nested + 1 } else { nested.saturating_sub(1) };
        }
        if nested > 0 {
            continue;
        }
        let (value, tzid) = (&line[at..], param(params, "TZID"));
        let keep = || match &line {
            Cow::Borrowed(s) => Cow::Borrowed(&s[at..]),
            Cow::Owned(s) => Cow::Owned(s[at..].to_owned()),
        };
        match () {
            _ if is("UID") => ev.uid = keep(),
            _ if is("SUMMARY") => ev.title = keep(),
            _ if is("LOCATION") => ev.location = keep(),
            _ if is("URL") => ev.url = keep(),
            _ if is("X-GOOGLE-CONFERENCE") => ev.conference = keep(),
            _ if is("DESCRIPTION") => ev.description = keep(),
            _ if is("RRULE") => ev.rrule = keep(),
            _ if is("DTSTART") => ev.start = when(value, tzid),
            _ if is("DTEND") => ev.end = when(value, tzid),
            _ if is("DURATION") => ev.duration = duration(value),
            _ if is("RECURRENCE-ID") => ev.rid = when(value, tzid),
            _ if is("STATUS") => ev.cancelled = value.trim().eq_ignore_ascii_case("CANCELLED"),
            _ if is("EXDATE") => ev.exdates.extend(value.split(',').filter_map(|v| when(v, tzid)).take(MAX_EVENTS - ev.exdates.len().min(MAX_EVENTS))),
            _ if is("RDATE") => ev.rdates.extend(value.split(',').filter_map(|v| {
                // A PERIOD value is `start/end` or `start/duration`.
                let (from, to) = v.split_once('/').map_or((v, None), |(a, b)| (a, Some(b)));
                let from = when(from, tzid)?;
                let len = to.and_then(|b| duration(b).or_else(|| Some((when(b, tzid)?.t - from.t).num_seconds().clamp(0, MAX_SPAN))));
                Some((from, len))
            }).take(MAX_EVENTS - ev.rdates.len().min(MAX_EVENTS))),
            _ => {}
        }
    }
    ev
}

fn parse_zones(ics: &str) -> Zones {
    let mut zones = Zones::new();
    for block in blocks(ics, "VTIMEZONE") {
        let (mut id, mut range) = (String::new(), None::<(i64, i64)>);
        for line in unfold(block) {
            let Some((name, _, at)) = property(&line) else { continue };
            let value = line[at..].trim();
            if name.eq_ignore_ascii_case("TZID") {
                id = value.trim_matches('"').chars().take(100).collect();
            } else if name.eq_ignore_ascii_case("TZOFFSETTO") {
                let (Some(h), Some(m)) = (number(value, 1, 2), number(value, 3, 2)) else { continue };
                let off = i64::from(h * 3600 + m * 60) * if value.starts_with('-') { -1 } else { 1 };
                range = Some(range.map_or((off, off), |(a, b)| (a.min(off), b.max(off))));
            }
        }
        if let Some(r) = range {
            zones.insert(id, r);
        }
    }
    zones
}

fn shift(t: NaiveDateTime, secs: i64) -> NaiveDateTime {
    TimeDelta::try_seconds(secs).and_then(|d| t.checked_add_signed(d)).unwrap_or(t)
}

/// `w` as wall time in zone `tz`, under standard and under daylight offsets. Only used to match
/// EXDATE, RECURRENCE-ID, UNTIL and a DTEND written in another zone; output is never converted.
/// This approximates the real transition rules, which would need the VTIMEZONE recurrences.
fn in_zone(w: &When, tz: Option<&str>, zones: &Zones) -> (NaiveDateTime, NaiveDateTime) {
    let offsets = |z: &str| if z == "UTC" { Some((0, 0)) } else { zones.get(z).copied() };
    match (w.tz.as_deref(), tz) {
        (Some(a), Some(b)) if a != b => match (offsets(a), offsets(b)) {
            (Some(a), Some(b)) => (shift(w.t, b.0 - a.0), shift(w.t, b.1 - a.1)),
            _ => (w.t, w.t),
        },
        _ => (w.t, w.t),
    }
}

#[derive(PartialEq, Clone, Copy)]
enum Freq {
    Daily,
    Weekly,
    Monthly,
    Yearly,
}

struct Rule {
    freq: Freq,
    interval: u32,
    count: Option<u32>,
    until: Option<NaiveDateTime>,
    by_day: Vec<(i32, Weekday)>,
    by_month_day: Vec<i32>,
    by_month: Vec<u32>,
    by_set_pos: Vec<i32>,
    week_start: Weekday,
}

fn weekday(s: &str) -> Option<Weekday> {
    let i = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"].iter().position(|d| s.eq_ignore_ascii_case(d))?;
    Weekday::try_from(i as u8).ok()
}

fn ints(v: &str, max: i32) -> Vec<i32> {
    let mut out: Vec<i32> = v.split(',').take(1000).filter_map(|n| n.trim().parse().ok()).filter(|n| *n != 0 && (-max..=max).contains(n)).collect();
    out.sort_unstable();
    out.dedup();
    out
}

fn parse_rule(s: &str, start: &When, zones: &Zones) -> Option<Rule> {
    let mut freq = None;
    let mut r = Rule { freq: Freq::Daily, interval: 1, count: None, until: None, by_day: vec![], by_month_day: vec![], by_month: vec![], by_set_pos: vec![], week_start: Weekday::Mon };
    for (key, v) in s.split(';').filter_map(|p| p.split_once('=')) {
        match key.trim().to_ascii_uppercase().as_str() {
            "FREQ" => {
                freq = match v.trim().to_ascii_uppercase().as_str() {
                    "DAILY" => Some(Freq::Daily),
                    "WEEKLY" => Some(Freq::Weekly),
                    "MONTHLY" => Some(Freq::Monthly),
                    "YEARLY" => Some(Freq::Yearly),
                    _ => return None,
                }
            }
            "INTERVAL" => r.interval = v.trim().parse().unwrap_or(1).clamp(1, 10_000),
            "COUNT" => r.count = v.trim().parse().ok(),
            "UNTIL" => {
                r.until = when(v, None).map(|u| match u.date {
                    true => u.t + TimeDelta::seconds(86_399),
                    // The daylight (largest) offset, so the last instance survives in either season.
                    false => in_zone(&u, start.tz.as_deref(), zones).1,
                })
            }
            "BYDAY" => {
                r.by_day = v.split(',').take(60).filter_map(|d| {
                    let d = d.trim();
                    let (n, day) = d.split_at_checked(d.len().checked_sub(2)?)?;
                    let n: i32 = if n.is_empty() { 0 } else { n.parse().ok()? };
                    (-53..=53).contains(&n).then_some((n, weekday(day)?))
                })
                .collect()
            }
            "BYMONTHDAY" => r.by_month_day = ints(v, 31),
            "BYMONTH" => r.by_month = ints(v, 12).into_iter().filter(|m| *m > 0).map(|m| m as u32).collect(),
            "BYSETPOS" => r.by_set_pos = ints(v, 366),
            "WKST" => r.week_start = weekday(v.trim()).unwrap_or(Weekday::Mon),
            _ => {}
        }
    }
    r.freq = freq?;
    Some(r)
}

fn month_len(y: i32, m: u32) -> u32 {
    (28..=31).rev().find(|d| NaiveDate::from_ymd_opt(y, m, *d).is_some()).unwrap_or(28)
}

/// Whether `d` is the `n`th such weekday (negative: from the end) of a span of `len` days, `nth0` being its 0-based day.
fn ordinal_matches(n: i32, nth0: u32, len: u32) -> bool {
    n == 0 || n == (nth0 / 7) as i32 + 1 || n == -(((len - 1 - nth0) / 7) as i32 + 1)
}

impl Rule {
    fn on_day(&self, d: NaiveDate, nth0: u32, len: u32) -> bool {
        self.by_day.is_empty() || self.by_day.iter().any(|&(n, wd)| wd == d.weekday() && ordinal_matches(n, nth0, len))
    }

    fn month(&self, y: i32, m: u32, start: NaiveDate, out: &mut Vec<NaiveDate>) {
        let len = month_len(y, m);
        let mut push = |day: u32| {
            if let Some(d) = NaiveDate::from_ymd_opt(y, m, day) {
                if self.on_day(d, day - 1, len) {
                    out.push(d);
                }
            }
        };
        if !self.by_month_day.is_empty() {
            for &n in &self.by_month_day {
                let day = if n > 0 { n } else { len as i32 + 1 + n };
                if day > 0 {
                    push(day as u32);
                }
            }
        } else if !self.by_day.is_empty() {
            (1..=len).for_each(push);
        } else {
            push(start.day());
        }
    }

    /// First day of the `k`th period.
    fn period(&self, start: NaiveDate, k: i64) -> Option<NaiveDate> {
        let n = k.checked_mul(i64::from(self.interval))?;
        match self.freq {
            Freq::Daily => start.checked_add_days(Days::new(n.try_into().ok()?)),
            Freq::Weekly => {
                let back = start.weekday().days_since(self.week_start);
                start.checked_sub_days(Days::new(back.into()))?.checked_add_days(Days::new(n.checked_mul(7)?.try_into().ok()?))
            }
            Freq::Monthly => {
                let m = (i64::from(start.year()) * 12 + i64::from(start.month0())).checked_add(n)?;
                NaiveDate::from_ymd_opt((m / 12).try_into().ok()?, (m % 12) as u32 + 1, 1)
            }
            Freq::Yearly => NaiveDate::from_ymd_opt(i64::from(start.year()).checked_add(n)?.try_into().ok()?, 1, 1),
        }
    }

    /// Dates of the period beginning at `first`, sorted, after BYSETPOS.
    fn candidates(&self, first: NaiveDate, start: NaiveDate, out: &mut Vec<NaiveDate>) {
        out.clear();
        let in_month = |m: u32| self.by_month.is_empty() || self.by_month.contains(&m);
        let month_day_ok = |d: NaiveDate| {
            let len = month_len(d.year(), d.month()) as i32;
            self.by_month_day.is_empty() || self.by_month_day.iter().any(|&n| d.day() as i32 == if n > 0 { n } else { len + 1 + n })
        };
        match self.freq {
            Freq::Daily => {
                if in_month(first.month()) && month_day_ok(first) && (self.by_day.is_empty() || self.by_day.iter().any(|b| b.1 == first.weekday())) {
                    out.push(first);
                }
            }
            Freq::Weekly => out.extend(first.iter_days().take(7).filter(|d| {
                let day_ok = if self.by_day.is_empty() { d.weekday() == start.weekday() } else { self.by_day.iter().any(|b| b.1 == d.weekday()) };
                day_ok && in_month(d.month())
            })),
            Freq::Monthly => {
                if in_month(first.month()) {
                    self.month(first.year(), first.month(), start, out);
                }
            }
            Freq::Yearly => {
                let y = first.year();
                if !self.by_month.is_empty() {
                    self.by_month.iter().for_each(|&m| self.month(y, m, start, out));
                } else if !self.by_month_day.is_empty() {
                    (1..=12).for_each(|m| self.month(y, m, start, out));
                } else if !self.by_day.is_empty() {
                    // Ordinals count within the year, as in 20MO.
                    let len = if first.leap_year() { 366 } else { 365 };
                    out.extend(first.iter_days().take(len as usize).filter(|d| self.on_day(*d, d.ordinal0(), len)));
                } else {
                    out.extend(NaiveDate::from_ymd_opt(y, start.month(), start.day()));
                }
            }
        }
        out.sort_unstable();
        out.dedup();
        if !self.by_set_pos.is_empty() {
            let len = out.len() as i32;
            let mut i = 0;
            out.retain(|_| {
                i += 1;
                self.by_set_pos.contains(&i) || self.by_set_pos.contains(&(i - len - 1))
            });
        }
    }

    /// Calls `emit` for every start after `start` and before `hi`, skipping straight to `lo` when there is no COUNT.
    fn expand(&self, start: NaiveDateTime, lo: NaiveDateTime, hi: NaiveDateTime, steps: &mut usize, mut emit: impl FnMut(NaiveDateTime) -> bool) {
        let first = start.date();
        let skip = match self.freq {
            Freq::Daily => (lo.date() - first).num_days(),
            Freq::Weekly => (lo.date() - first).num_days() / 7,
            Freq::Monthly => i64::from(lo.year() - first.year()) * 12 + i64::from(lo.month()) - i64::from(first.month()),
            Freq::Yearly => i64::from(lo.year() - first.year()),
        };
        let mut k = if self.count.is_some() { 0 } else { (skip / i64::from(self.interval) - 1).max(0) };
        let mut left = self.count.map_or(u32::MAX, |c| c.saturating_sub(1));
        let mut days = Vec::new();
        while left > 0 && *steps > 0 {
            let Some(period) = self.period(first, k) else { return };
            if period.and_time(NaiveTime::MIN) >= hi {
                return;
            }
            self.candidates(period, first, &mut days);
            *steps = steps.saturating_sub(1 + days.len());
            for d in &days {
                let t = d.and_time(start.time());
                if t <= start {
                    continue;
                }
                if left == 0 || t >= hi || self.until.is_some_and(|u| t > u) || !emit(t) {
                    return;
                }
                left -= 1;
            }
            k += 1;
        }
    }
}

fn unescape(s: &str, max: usize) -> String {
    let mut chars = s.chars();
    let next = std::iter::from_fn(|| match chars.next()? {
        '\\' => chars.next().map(|c| if c == 'n' || c == 'N' { '\n' } else { c }),
        c => Some(c),
    });
    next.take(max).collect()
}

/// First `https` link in `s` that points to a known meeting service.
fn meeting_link(s: &str) -> Option<String> {
    s.match_indices("https://").find_map(|(i, scheme)| {
        let rest = &s[i..];
        let end = rest.find(|c: char| c.is_whitespace() || c.is_control() || "<>\"'\\".contains(c)).unwrap_or(rest.len());
        let link = rest[..end].trim_end_matches(['.', ',', ';', ':', ')', ']', '}']);
        let host = link.get(scheme.len()..)?.split(['/', '?', '#']).next()?.to_ascii_lowercase();
        let known = host == "meet.google.com" || host == "teams.microsoft.com" || host == "zoom.us" || (host.ends_with(".zoom.us") && !host.contains('@'));
        (known && link.len() <= 2000).then(|| link.replace("&amp;", "&"))
    })
}

fn event_url(ev: &Raw) -> Option<String> {
    let own = ev.url.trim();
    if own.starts_with("https://") && own.len() <= 2000 && !own.contains(char::is_whitespace) {
        return Some(own.into());
    }
    [&ev.conference, &ev.location, &ev.description].into_iter().find_map(|s| meeting_link(s))
}

fn stamp(t: NaiveDateTime, date: bool) -> String {
    t.format(if date { "%Y-%m-%d" } else { "%Y-%m-%dT%H:%M" }).to_string()
}

pub fn is_calendar(ics: &str) -> bool {
    let head = ics.trim_start_matches('\u{feff}').trim_start().as_bytes();
    head.get(..15).is_some_and(|h| h.eq_ignore_ascii_case(b"BEGIN:VCALENDAR"))
}

/// Occurrences between `from` and `to` (exclusive), plus one day on each side because the viewer's zone may differ.
pub fn events(ics: &str, from: &str, to: &str) -> Vec<Event> {
    let day = |s: &str| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok().filter(|_| s.len() == 10);
    let (Some(from), Some(to)) = (day(from), day(to)) else { return vec![] };
    if from >= to {
        return vec![];
    }
    let lo = shift(from.and_time(NaiveTime::MIN), -86_400);
    let hi = shift(to.and_time(NaiveTime::MIN), 86_400);
    let zones = parse_zones(ics);

    // Instances replaced by a RECURRENCE-ID component, which the series must not generate again.
    let mut replaced: HashMap<String, Vec<When>> = HashMap::new();
    for block in blocks(ics, "VEVENT").filter(|b| b.contains("RECURRENCE-ID")) {
        let ev = parse_event(block);
        if let Some(rid) = ev.rid {
            replaced.entry(ev.uid.into_owned()).or_default().push(rid);
        }
    }

    let mut out: Vec<Event> = Vec::new();
    let mut steps = MAX_STEPS;
    for block in blocks(ics, "VEVENT") {
        if out.len() >= MAX_EVENTS {
            break;
        }
        let ev = parse_event(block);
        let Some(start) = ev.start.as_ref().filter(|_| !ev.cancelled) else { continue };
        let (tz, date) = (start.tz.as_deref(), start.date);
        let length = match &ev.end {
            Some(end) => (in_zone(end, tz, &zones).0 - start.t).num_seconds(),
            None => ev.duration.unwrap_or(0),
        };
        // All-day events last at least one day.
        let length = length.clamp(if date { 86_400 } else { 0 }, MAX_SPAN);
        let visible = |t: NaiveDateTime, len: i64| t < hi && (t >= lo || shift(t, len) > lo);

        let mut found: Vec<(NaiveDateTime, i64)> = Vec::new();
        let mut add = |t: NaiveDateTime, len: i64| {
            if visible(t, len) {
                found.push((t, len));
            }
            found.len() < MAX_EVENTS
        };
        add(start.t, length);
        if ev.rid.is_none() {
            if let Some(rule) = parse_rule(&ev.rrule, start, &zones) {
                // Start the jump early enough to catch instances that began before the range and still run.
                rule.expand(start.t, shift(lo, -length), hi, &mut steps, |t| add(t, length));
            }
            for (r, len) in &ev.rdates {
                add(in_zone(r, tz, &zones).0, len.unwrap_or(length));
            }
        }
        if found.is_empty() {
            continue;
        }

        let mut excluded = HashSet::new();
        if ev.rid.is_none() {
            for x in ev.exdates.iter().chain(replaced.get(ev.uid.as_ref()).into_iter().flatten()) {
                let (a, b) = in_zone(x, tz, &zones);
                // A bare date on a timed series names that day's instance.
                let at = |t: NaiveDateTime| if x.date && !date { t.date().and_time(start.t.time()) } else { t };
                excluded.extend([at(a), at(b)]);
            }
        }
        found.sort_by_key(|f| f.0);
        found.dedup_by_key(|f| f.0);

        let uid: String = if ev.uid.is_empty() { unescape(&ev.title, 100) } else { ev.uid.chars().take(300).collect() };
        let title = unescape(&ev.title, MAX_TEXT);
        let location = Some(unescape(&ev.location, MAX_TEXT)).filter(|l| !l.is_empty());
        let url = event_url(&ev);
        for (t, len) in found {
            if excluded.contains(&t) || out.len() >= MAX_EVENTS {
                continue;
            }
            // An override keeps the id of the instance it replaces, however far it moved.
            let original = ev.rid.as_ref().map_or(t, |r| in_zone(r, tz, &zones).0);
            out.push(Event {
                id: format!("{uid}_{}", stamp(original, date)),
                title: title.clone(),
                start: stamp(t, date),
                end: stamp(shift(t, len), date),
                tz: start.tz.clone(),
                all_day: date,
                location: location.clone(),
                url: url.clone(),
            });
        }
    }
    out.sort_by(|a, b| (&a.start, &a.id).cmp(&(&b.start, &b.id)));
    out.dedup_by(|a, b| a.id == b.id && a.start == b.start);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const NY: &str = "BEGIN:VTIMEZONE\r\nTZID:America/New_York\r\nX-LIC-LOCATION:America/New_York\r\nBEGIN:DAYLIGHT\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400\r\nTZNAME:EDT\r\nDTSTART:19700308T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\r\nEND:DAYLIGHT\r\nBEGIN:STANDARD\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500\r\nTZNAME:EST\r\nDTSTART:19701101T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n";

    fn cal(events: &[&str]) -> String {
        let body: String = events.iter().map(|e| format!("BEGIN:VEVENT\r\n{}\r\nEND:VEVENT\r\n", e.replace('\n', "\r\n"))).collect();
        format!("BEGIN:VCALENDAR\r\nPRODID:-//Google Inc//Google Calendar 70.9054//EN\r\nVERSION:2.0\r\n{NY}{body}END:VCALENDAR\r\n")
    }

    fn starts(event: &str, from: &str, to: &str) -> Vec<String> {
        events(&cal(&[event]), from, to).into_iter().map(|e| e.start).collect()
    }

    /// Days of an all-day series; the queried range is widened by a day on each side.
    fn days(start: &str, rule: &str, from: &str, to: &str) -> Vec<String> {
        starts(&format!("UID:d\nDTSTART;VALUE=DATE:{start}\nRRULE:{rule}"), from, to)
    }

    #[test]
    fn a_google_export_event_with_folding_escapes_params_and_alarm() {
        let ics = cal(&["DTSTART;TZID=\"America/New_York\";X-A=\"a:b;c\":20260310T093000\nDTEND;TZID=America/New_York:20260310T101500\nUID:abc@google.com\nSUMMARY:Planning\\, Q2\\; budget \\\\ a long title that Goo\n gle folds\\nhere\nLOCATION:Room 1\\, HQ\nDESCRIPTION:Join: <a href=\"https://us02web.zoom.us/j/123?pwd=x&amp;y=1\">zo\n om</a>\nBEGIN:VALARM\nACTION:DISPLAY\nDESCRIPTION:This is an event reminder\nDURATION:P9D\nEND:VALARM"]);
        for text in [ics.clone(), ics.replace("\r\n", "\n")] {
            let got = events(&text, "2026-03-01", "2026-04-01");
            assert_eq!(got, vec![Event {
                id: "abc@google.com_2026-03-10T09:30".into(),
                title: "Planning, Q2; budget \\ a long title that Google folds\nhere".into(),
                start: "2026-03-10T09:30".into(),
                end: "2026-03-10T10:15".into(),
                tz: Some("America/New_York".into()),
                all_day: false,
                location: Some("Room 1, HQ".into()),
                url: Some("https://us02web.zoom.us/j/123?pwd=x&y=1".into()),
            }]);
        }
    }

    #[test]
    fn kinds_of_time_and_missing_ends() {
        let ics = cal(&[
            "UID:a\nDTSTART:20260105T120000Z",
            "UID:b\nDTSTART:20260106T120000\nDURATION:P1DT2H30M",
            "UID:c\nDTSTART;VALUE=DATE:20260107",
            "UID:d\nDTSTART;VALUE=DATE:20260108\nDTEND;VALUE=DATE:20260111",
        ]);
        let got = events(&ics, "2026-01-01", "2026-02-01");
        let view: Vec<_> = got.iter().map(|e| (e.start.as_str(), e.end.as_str(), e.tz.as_deref(), e.all_day)).collect();
        assert_eq!(view, [
            ("2026-01-05T12:00", "2026-01-05T12:00", Some("UTC"), false),
            ("2026-01-06T12:00", "2026-01-07T14:30", None, false),
            ("2026-01-07", "2026-01-08", None, true),
            ("2026-01-08", "2026-01-11", None, true),
        ]);
    }

    #[test]
    fn range_has_one_day_of_margin_and_keeps_running_events() {
        let ics = cal(&[
            "UID:before\nDTSTART:20260228T230000\nDTEND:20260228T235900",
            "UID:margin\nDTSTART:20260309T230000",
            "UID:after\nDTSTART:20260312T000000",
            "UID:long\nDTSTART;VALUE=DATE:20260101\nDTEND;VALUE=DATE:20260401",
            "UID:weekly\nDTSTART;VALUE=DATE:20260101\nDTEND;VALUE=DATE:20260106\nRRULE:FREQ=WEEKLY",
        ]);
        let got: Vec<_> = events(&ics, "2026-03-10", "2026-03-10");
        assert!(got.is_empty());
        let ids: Vec<_> = events(&ics, "2026-03-10", "2026-03-11").into_iter().map(|e| e.id).collect();
        assert_eq!(ids, ["long_2026-01-01", "weekly_2026-03-05", "margin_2026-03-09T23:00"]);
        assert!(events(&ics, "2026-3-1", "2026-04-01").is_empty());
        assert!(events(&ics, "junk", "2026-04-01").is_empty());
        assert!(events(&ics, "2026-04-01", "2026-03-01").is_empty());
    }

    #[test]
    fn daily_interval_count_until_and_jumping_from_2010() {
        let e = "UID:a\nDTSTART;TZID=America/New_York:20100101T090000\nRRULE:FREQ=DAILY";
        assert_eq!(starts(e, "2026-07-02", "2026-07-03"), ["2026-07-01T09:00", "2026-07-02T09:00", "2026-07-03T09:00"]);
        assert_eq!(days("20260101", "FREQ=DAILY;INTERVAL=3;COUNT=4", "2026-01-02", "2026-03-01"), ["2026-01-01", "2026-01-04", "2026-01-07", "2026-01-10"]);
        // COUNT is measured from the first instance even when the range starts later.
        assert_eq!(days("20100101", "FREQ=DAILY;COUNT=5848", "2026-01-05", "2026-02-01"), ["2026-01-04"]);
        assert_eq!(days("20260101", "FREQ=DAILY;UNTIL=20260103", "2026-01-02", "2026-03-01"), ["2026-01-01", "2026-01-02", "2026-01-03"]);
        assert_eq!(days("20260101", "FREQ=DAILY;BYMONTH=2;BYDAY=SU;COUNT=3", "2026-01-02", "2026-03-01"), ["2026-01-01", "2026-02-01", "2026-02-08"]);
    }

    #[test]
    fn utc_until_is_read_in_the_events_zone_across_dst() {
        // 09:00 New York on the last day is 14:00Z in winter and 13:00Z in summer.
        for (start, until, last) in [("20260105", "20260107T140000Z", "2026-01-07T09:00"), ("20260706", "20260708T130000Z", "2026-07-08T09:00")] {
            let got = starts(&format!("UID:a\nDTSTART;TZID=America/New_York:{start}T090000\nRRULE:FREQ=DAILY;UNTIL={until}"), "2026-01-01", "2027-01-01");
            assert_eq!((got.len(), got[2].as_str()), (3, last));
        }
        // Google's "ends on" form: end of that day in the local zone.
        let got = starts("UID:a\nDTSTART;TZID=America/New_York:20260105T200000\nRRULE:FREQ=DAILY;UNTIL=20260108T045959Z", "2026-01-01", "2027-01-01");
        assert_eq!(got.len(), 3);
    }

    #[test]
    fn wall_time_does_not_move_with_dst() {
        let got = starts("UID:a\nDTSTART;TZID=America/New_York:20260302T023000\nRRULE:FREQ=WEEKLY;COUNT=3", "2026-03-01", "2026-04-01");
        assert_eq!(got, ["2026-03-02T02:30", "2026-03-09T02:30", "2026-03-16T02:30"]);
    }

    #[test]
    fn weekly_byday_and_week_start() {
        // RFC 5545's WKST example.
        let e = |wkst| days("19970805", &format!("FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST={wkst}"), "1997-08-01", "1997-10-01");
        assert_eq!(e("MO"), ["1997-08-05", "1997-08-10", "1997-08-19", "1997-08-24"]);
        assert_eq!(e("SU"), ["1997-08-05", "1997-08-17", "1997-08-19", "1997-08-31"]);
        assert_eq!(days("20100104", "FREQ=WEEKLY;BYDAY=MO,FR", "2026-12-08", "2026-12-12"), ["2026-12-07", "2026-12-11"]);
        assert_eq!(days("20260101", "FREQ=WEEKLY;INTERVAL=2", "2026-01-30", "2026-02-13"), ["2026-01-29", "2026-02-12"]);
    }

    #[test]
    fn monthly_rules() {
        let run = |start, rule| days(start, rule, "2026-01-02", "2026-04-30");
        assert_eq!(run("20260112", "FREQ=MONTHLY;BYDAY=2MO"), ["2026-01-12", "2026-02-09", "2026-03-09", "2026-04-13"]);
        assert_eq!(run("20260130", "FREQ=MONTHLY;BYDAY=-1FR"), ["2026-01-30", "2026-02-27", "2026-03-27", "2026-04-24"]);
        assert_eq!(run("20260131", "FREQ=MONTHLY;BYMONTHDAY=-1"), ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
        assert_eq!(run("20260131", "FREQ=MONTHLY"), ["2026-01-31", "2026-03-31"]);
        assert_eq!(run("20260101", "FREQ=MONTHLY;BYMONTHDAY=1,15;COUNT=3"), ["2026-01-01", "2026-01-15", "2026-02-01"]);
        assert_eq!(run("20260130", "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"), ["2026-01-30", "2026-02-27", "2026-03-31", "2026-04-30"]);
        assert_eq!(run("20260213", "FREQ=MONTHLY;BYDAY=FR;BYMONTHDAY=13;COUNT=2"), ["2026-02-13", "2026-03-13"]);
    }

    #[test]
    fn yearly_rules_and_leap_days() {
        assert_eq!(days("20200229", "FREQ=YEARLY", "2024-01-01", "2029-01-01"), ["2024-02-29", "2028-02-29"]);
        assert_eq!(days("20200229", "FREQ=YEARLY;COUNT=2", "2020-01-01", "2040-01-01"), ["2020-02-29", "2024-02-29"]);
        assert_eq!(days("20100704", "FREQ=YEARLY", "2026-01-01", "2028-01-01"), ["2026-07-04", "2027-07-04"]);
        assert_eq!(days("20201126", "FREQ=YEARLY;BYMONTH=11;BYDAY=4TH", "2026-01-01", "2028-01-01"), ["2026-11-26", "2027-11-25"]);
        assert_eq!(days("20260518", "FREQ=YEARLY;BYDAY=20MO", "2026-01-02", "2028-01-01"), ["2026-05-18", "2027-05-17"]);
        assert_eq!(days("20260301", "FREQ=YEARLY;INTERVAL=2;BYMONTH=3,9;BYMONTHDAY=1", "2026-01-02", "2028-12-31"), ["2026-03-01", "2026-09-01", "2028-03-01", "2028-09-01"]);
        assert_eq!(days("20280228", "FREQ=DAILY;COUNT=3", "2028-01-01", "2029-01-01"), ["2028-02-28", "2028-02-29", "2028-03-01"]);
    }

    #[test]
    fn rdate_and_exdate() {
        let e = "UID:a\nDTSTART;TZID=America/New_York:20260105T090000\nDTEND;TZID=America/New_York:20260105T100000\nRRULE:FREQ=DAILY;COUNT=4\nEXDATE;TZID=America/New_York:20260106T090000\nEXDATE:20260107T140000Z\nRDATE;TZID=America/New_York:20260120T090000,20260105T090000\nRDATE;VALUE=PERIOD:20260121T150000Z/PT2H";
        let got = events(&cal(&[e]), "2026-01-01", "2026-02-01");
        let view: Vec<_> = got.iter().map(|e| (&e.start[5..], &e.end[5..])).collect();
        assert_eq!(view, [("01-05T09:00", "01-05T10:00"), ("01-08T09:00", "01-08T10:00"), ("01-20T09:00", "01-20T10:00"), ("01-21T10:00", "01-21T12:00")]);
        assert_eq!(starts("UID:b\nDTSTART;VALUE=DATE:20260105\nRRULE:FREQ=DAILY;COUNT=3\nEXDATE;VALUE=DATE:20260105,20260106", "2026-01-01", "2026-02-01"), ["2026-01-07"]);
    }

    #[test]
    fn overrides_move_edit_and_cancel_instances() {
        let ny = "TZID=America/New_York";
        let series = format!("UID:s\nSUMMARY:Sync\nDTSTART;{ny}:20260105T090000\nRRULE:FREQ=WEEKLY;COUNT=8");
        let change = |rid: &str, rest: &str| format!("UID:s\nRECURRENCE-ID;{ny}:{rid}T090000\n{rest}");
        let ics = cal(&[
            &change("20260112", &format!("SUMMARY:Sync (moved)\nDTSTART;{ny}:20260113T110000")),
            &series,
            &change("20260119", &format!("SUMMARY:Sync\nSTATUS:CANCELLED\nDTSTART;{ny}:20260119T090000")),
            &change("20260126", &format!("SUMMARY:Out\nDTSTART;{ny}:20260302T090000")),
            &change("20260216", &format!("SUMMARY:In\nDTSTART;{ny}:20260127T090000")),
        ]);
        let got = events(&ics, "2026-01-01", "2026-02-01");
        let view: Vec<_> = got.iter().map(|e| (&e.start[5..10], e.title.as_str())).collect();
        assert_eq!(view, [("01-05", "Sync"), ("01-13", "Sync (moved)"), ("01-27", "In")]);
        assert_eq!(got[1].id, "s_2026-01-12T09:00");
        let march = events(&ics, "2026-03-02", "2026-03-03");
        assert_eq!(march.iter().map(|e| e.title.as_str()).collect::<Vec<_>>(), ["Out"]);
        assert!(events(&cal(&["UID:x\nDTSTART:20260105T090000\nSTATUS:CANCELLED"]), "2026-01-01", "2026-02-01").is_empty());
    }

    #[test]
    fn dtend_in_another_zone() {
        let got = events(&cal(&["UID:f\nDTSTART;TZID=America/New_York:20260105T180000\nDTEND:20260106T010000Z"]), "2026-01-01", "2026-02-01");
        assert_eq!(got[0].end, "2026-01-05T20:00");
    }

    #[test]
    fn links_are_https_and_from_known_services() {
        let url = |props: &str| events(&cal(&[&format!("UID:a\nDTSTART:20260105T090000\n{props}")]), "2026-01-01", "2026-02-01")[0].url.clone();
        assert_eq!(url("URL:https://example.com/e\nX-GOOGLE-CONFERENCE:https://meet.google.com/abc").as_deref(), Some("https://example.com/e"));
        assert_eq!(url("URL:javascript:alert(1)\nX-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij").as_deref(), Some("https://meet.google.com/abc-defg-hij"));
        assert_eq!(url("LOCATION:Teams https://teams.microsoft.com/l/meetup-join/19%3a.").as_deref(), Some("https://teams.microsoft.com/l/meetup-join/19%3a"));
        assert_eq!(url("DESCRIPTION:see https://evil.test/zoom.us\\nhttps://zoom.us/j/1\\nbye").as_deref(), Some("https://zoom.us/j/1"));
        assert_eq!(url("DESCRIPTION:http://zoom.us/j/1 https://notzoom.us/j https://a@x.zoom.us/ https://zoom.us.evil.test/"), None);
    }

    #[test]
    fn recognises_calendars_and_serializes_all_day() {
        assert!(is_calendar(&cal(&[])));
        assert!(is_calendar("\u{feff}begin:vcalendar\n"));
        assert!(!is_calendar("<html>") && !is_calendar("") && !is_calendar("BEGIN:VCALENDAé"));
    }

    #[test]
    fn truncated_and_hostile_input_never_panics_or_hangs() {
        let ics = cal(&["UID:é\nSUMMARY:ñandú \\\nDTSTART;TZID=\"America/New_York\":20260105T090000\nDURATION:PT1H\nRRULE:FREQ=MONTHLY;BYDAY=-1FR,é,+,ñ1;BYSETPOS=1\nEXDATE:20260130T090000\nRDATE;VALUE=PERIOD:20260121T150000Z/20260121T160000Z\nDESCRIPTION:https://zoom.us/j/é"]);
        for i in (0..=ics.len()).filter(|i| ics.is_char_boundary(*i)) {
            events(&ics[..i], "2026-01-01", "2027-01-01");
            events(&ics[i..], "2026-01-01", "2027-01-01");
            is_calendar(&ics[i..]);
        }
        // Mutate one byte at a time.
        for i in 0..ics.len() {
            for c in *b":;\"9-\n" {
                let mut b = ics.clone().into_bytes();
                b[i] = c;
                events(&String::from_utf8_lossy(&b), "2026-01-01", "2027-01-01");
            }
        }
        for rule in ["FREQ=DAILY;INTERVAL=99999999999", "FREQ=YEARLY;INTERVAL=10000", "FREQ=MONTHLY;BYMONTHDAY=31;BYMONTH=2", "FREQ=DAILY;COUNT=4294967295", "FREQ=WEEKLY;COUNT=0", "FREQ=YEARLY;BYSETPOS=366;BYDAY=53MO", "FREQ=SECONDLY", "FREQ=;;=", "FREQ=DAILY;UNTIL=99999999T999999Z"] {
            for start in ["00000101", "99991231", "20260101"] {
                let e = format!("UID:a\nDTSTART;VALUE=DATE:{start}\nDURATION:P99999999999999999999W\nRRULE:{rule}");
                events(&cal(&[&e]), "0000-01-01", "9999-12-31");
                events(&cal(&[&e]), "9999-12-30", "9999-12-31");
            }
        }
        let many: Vec<&str> = vec!["UID:a\nDTSTART;VALUE=DATE:00010101\nRRULE:FREQ=DAILY;COUNT=999999999"; 2000];
        assert!(events(&cal(&many), "0001-01-01", "9999-12-31").len() <= MAX_EVENTS);
        assert!(events(&cal(&many), "2026-01-01", "2026-02-01").len() <= 40);
    }

    /// `cargo test --release -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn timing_on_10mb() {
        let filler = "x".repeat(60);
        let mut body = String::from("BEGIN:VCALENDAR\r\n");
        body.push_str(NY);
        let mut i = 0;
        while body.len() < 10_000_000 {
            let extra = match i % 100 {
                0 => "RRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\nEXDATE;TZID=America/New_York:20260302T090000\r\n",
                1 => "RECURRENCE-ID;TZID=America/New_York:20200101T090000\r\n",
                // A long-running daily series with COUNT, which cannot be jumped over.
                2 => "RRULE:FREQ=DAILY;COUNT=20;INTERVAL=2\r\n",
                _ => "",
            };
            body.push_str(&format!("BEGIN:VEVENT\r\nDTSTART;TZID=America/New_York:20{:02}{:02}15T090000\r\nDTEND;TZID=America/New_York:20{0:02}{1:02}15T100000\r\nUID:{i}@google.com\r\nSUMMARY:Event {i}\r\nDESCRIPTION:{filler}\r\n {filler}\r\n{extra}BEGIN:VALARM\r\nACTION:DISPLAY\r\nEND:VALARM\r\nEND:VEVENT\r\n", 10 + i % 17, 1 + i % 12));
            i += 1;
        }
        body.push_str("END:VCALENDAR\r\n");
        for (from, to) in [("2026-03-01", "2026-04-01"), ("2026-01-01", "2027-01-01")] {
            let t = std::time::Instant::now();
            let n = events(&body, from, to).len();
            println!("{} bytes, {i} vevents, {from}..{to}: {n} events in {:?}", body.len(), t.elapsed());
        }
    }
}
