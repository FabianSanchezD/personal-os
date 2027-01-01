<div align="center">

<img src="web/static/icon.svg" width="72" alt="">

# Personal OS

Your tasks, calendar, habits, goals, workouts and money in one fast app that you host yourself.

[How to start](HOW-TO-START.md) · [Set it up with an AI agent](HOW-TO-START.md#let-an-ai-agent-do-it) · [Reference](docs/REFERENCE.md) · [Contributing](CONTRIBUTING.md)

<img src="docs/demo.webp" width="900" alt="Personal OS: home page in light and dark, task board, weekly planner and year in pixels">

</div>

## Try it in a minute

You need [Node](https://nodejs.org) 22+ and [Rust](https://rustup.rs). On Linux, also `libsqlite3-dev` and `pkg-config`.

```bash
git clone https://github.com/FabianSanchezD/personal-os.git
cd personal-os
npm run build
npm run demo    # sample data, deleted when you stop it
```

Open <http://localhost:48630>. To use it for real, run `./fabian-os` and open <http://localhost:48620>.

## What's inside

- **Today:** tasks with boards, a planner that shows Google Calendar, and habits with streaks.
- **Tracking:** goals, workouts, learning, subscriptions, a wishlist, content (ideas, scripts and posts), and a crypto and stock portfolio with news.
- **Review:** your year in pixels, achievements and countdowns.
- **Everywhere:** browser, Mac app and phone, with notifications. It works offline and syncs later. English and Spanish.

<div align="center">
<img src="docs/phone.webp" width="440" alt="Home and habits on a phone">
</div>

## Why it's fast

It is one Rust program with SQLite and the web app inside. There is no separate database, container stack or JavaScript server to run.

| | Measured |
|---|---|
| Server memory | 7.7 MB in use, 10 MB peak |
| Whole server, web app included | 2.6 MB file |
| Mac app, server included | 3.1 MB |
| Start | about 5 ms |
| Loading all your items | 0.5 ms |
| Web app download | 300 KB compressed, then cached |

<sub>Apple M4, macOS, with the demo data. Memory from `footprint`; start and response times are medians over localhost.</sub>

## Your data stays yours

- Everything is in one SQLite file on your computer or your server. No account, analytics or tracking.
- On your computer, only that computer can reach it. Online, it needs HTTPS and a password or passkey.
- The server only goes out for prices, asset icons, news feeds, the calendars you connect, your social posts if you add a Zernio key, the cover pictures of the links in Content, and phone notifications.

## How it fits together

```mermaid
flowchart LR
  Browser --> Server
  Phone["Phone (installed web app)"] --> Server
  Mac["Mac app"] --> Server
  Server["One Rust binary"] --> DB[("SQLite file")]
  Server --> Out["Prices, news, calendars"]
```

## License

[MIT](LICENSE). Fonts and pictures: [licenses](licenses/README.md).
