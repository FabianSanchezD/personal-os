# Structure

- `server/`: Rust server. API, sync, notifications, calendar, news and the embedded web app in a single binary. Target: under 15 MB of RAM; measure with `footprint $(pgrep fabian-os)` before adding dependencies.
- `web/`: React + Tailwind, bundled with esbuild. It doesn't use Next.js. It is also the phone app (PWA).
- `desktop/`: Mac app in Swift (AppKit + WKWebView). `sh desktop/build.sh` builds it with `./fabian-os` inside.
- `web/src/lib/pnl.ts` and `server/src/state.rs` have the same PnL formulas (the web app uses them for previews). Change both.
- `npm run build` creates `./fabian-os` and deletes the build leftovers. `npm run check` and `npm test` validate.
- Data lives in `~/Library/Application Support/Personal OS` (or in `PORTFOLIO_DATA_DIR`; `/data` in the cloud). Never in git. `npm run demo` runs the app with sample data in a temporary folder: use it to test and for screenshots, never real data.
- The app was called Fabian OS. The bundle id `local.fabian.os` and the binary `fabian-os` keep that name on purpose, and an existing `Fabian OS` data folder or `fabian-os` Keychain entry is still used: renaming them would lose data, permissions and logins.

# Personal data (tasks, habits, goals, routines...)

Everything that isn't portfolio, news or calendar is an "item": `{k: kind, i: id, d: fields}`. Kinds and fields are in `web/src/lib/os.ts`; the server (`server/src/items.rs`) doesn't know them. The web app reads them with `useItems(kind)` and writes with `create`, `patch`, `upsert` and `remove` (`web/src/lib/store.ts`), which work offline and sync on their own. Adding a section only takes a new kind in `os.ts`, a view in `web/src/views` and its line in `NAV` (`web/src/components/Shell.tsx`).

`web/src/lib/reminders.ts` is the only place that decides what to notify: it computes 14 days and sends them to the Mac app (native notifications) and to the server (push to the phone).

## Adding workout routines

If the user shares routines as text, they can be pasted in Fitness > Paste routine, or you can add them (this uses the server configured in the app):

```bash
scripts/os.sh list routine
scripts/os.sh put routine empuje '{"name":"Empuje","order":1,"exercises":[{"ex":"press-banca","sets":4,"reps":"6-8","kg":70,"rest":150}]}'
```

`ex` is an id from `web/src/lib/exercises.ts`. If it doesn't exist, create the exercise first: `scripts/os.sh put exercise mi-ejercicio '{"name":"...","muscle":"espalda","type":"weight"}'`.

# App languages

The app is in English and Spanish (Settings > Language, per device; English by default). Texts are written in Spanish with `tx("...")` and their English goes in `web/src/lib/en.ts`; without it, `npm run check` fails. Anything that comes from the server or from data goes through `tr()`. In the Mac app, `tx("es", "en")`.

The task quick add line (`web/src/lib/quickadd.ts`) understands both languages at once: "next thursday p1", "every mon and wed", "cada 2 semanas". Repetitions are in `web/src/lib/repeat.ts`.

# Design

Colors only through the variables in `web/src/app.css` (light and dark themes). No gradients, glows or emojis; color means something. To add a color theme, write its light and dark blocks in `app.css` (`[data-theme][data-palette]`: neutrals and accent, the rest is derived) and add its id to `web/src/lib/palettes.ts`, with its name, and to `web/static/theme.js`; `npm test` checks that the lists match and that the contrast is enough. The one exception is the `glass` utility (liquid glass), only for what floats over the page, like the search. Dotted pictures are cut-out photos (`.webp`, light on top and mask below) turned into dots in `web/src/components/home/scene.ts` and animated by `web/src/lib/dots.ts`; they never react to the pointer. Every view must work at 1440x900 and at 390x844.

# Conventions

- No personal data or secrets in the repository: no names, private domains, passwords or real amounts, not even as defaults or examples.
- All code (names, comments, script output) and every README and doc is in English. The one exception is the Spanish text of the app itself: `tx("...")` keys and Spanish input the app understands.
- One atomic commit per change, made as soon as the change is done and checked. Each commit should pass `npm run check` on its own.
- Commit messages are a single line, `feat:`, `fix:`, `refactor:` or `chore:` plus a short summary in English. No description and no co-author or other attribution lines.
