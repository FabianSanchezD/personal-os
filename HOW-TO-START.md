# How to start

Pick one:

1. [Let an AI agent do it](#let-an-ai-agent-do-it)
2. [On your computer](#on-your-computer)
3. [The Mac app](#the-mac-app)
4. [Online, for your phone](#online-for-your-phone)

## Let an AI agent do it

Open an empty folder in Claude Code, Codex, Cursor or another coding agent and paste this:

```text
Set up Personal OS for me from https://github.com/FabianSanchezD/personal-os

1. Clone it, then read HOW-TO-START.md and AGENTS.md before doing anything else.
2. Check that Node 22+ and Rust are installed. If something is missing, tell me what and ask before installing it.
3. Run `npm run build`, then `npm run check` and `npm test`. Show me any failure instead of working around it.
4. Run `npm run demo` and give me the address so I can look around with sample data.
5. Ask me where I want to use it: only on this computer, as a Mac app, or online for my phone too.
   Then follow that section of HOW-TO-START.md.
6. If I choose online, ask before creating anything that can cost money. Let me type the password myself:
   never print it, put it in a file that git tracks, or write it in this chat.
7. At the end, tell me how to open it, where my data is and how to make a backup.

Never commit .env files, *.db files or anything from my data folder.
```

To change the app afterwards:

```text
Read AGENTS.md first. I want to add this to my Personal OS: <describe it>.
Follow the conventions there, check it at 1440x900 and 390x844 using `npm run demo`,
and run `npm run check` and `npm test` before you finish. Never test against my real data.
```

## On your computer

For macOS and Linux. You need [Node](https://nodejs.org) 22+ and [Rust](https://rustup.rs). On Debian or Ubuntu, also:

```bash
sudo apt install build-essential libsqlite3-dev pkg-config
```

Then:

```bash
git clone https://github.com/FabianSanchezD/personal-os.git
cd personal-os
npm run build
./fabian-os
```

Open <http://localhost:48620>. There is no password, because only this computer can reach it. `fabian-os` is the app's old name, kept so existing installs don't break.

Your data is in:

- **macOS:** `~/Library/Application Support/Personal OS` (`Fabian OS` if that folder already exists)
- **Linux:** `data/`, inside the folder you start it from

Set `PORTFOLIO_DATA_DIR` to use another folder.

## The Mac app

For macOS 14 or later, with the Xcode command line tools (`xcode-select --install`). After `npm run build`:

```bash
sh desktop/build.sh
ditto "desktop/build/Personal OS.app" "/Applications/Personal OS.app"
```

It runs the server for you. To use one that is online, choose it in the app's **Server...** menu, then build and install the app again so it can keep an offline copy.

## Online, for your phone

The phone needs HTTPS, so the server needs a domain. Use Railway or any computer with Docker.

| Variable | What it is |
|---|---|
| `OS_HOST` | Your domain, without `https://`. Setting it turns the login on. |
| `OS_PASSWORD` | First password, at least 10 characters. Only used until one is saved; change it later in Settings. |
| `PORT` | Port to listen on. Railway sets it. |
| `ZERNIO_API_KEY` | Optional. Shows your latest social posts in Content; get it from [Zernio](https://zernio.com) after connecting your accounts there. |
| `PORTFOLIO_DATA_DIR` | Where the data goes. The Docker image uses `/data`. |

### Railway

Railway is a paid service. With its [CLI](https://docs.railway.com/guides/cli) installed, inside the project folder:

```bash
railway login
railway init
railway add --service personal-os
railway link                               # choose the service you just created
railway volume add --mount-path /data      # without it, every deploy erases your data
railway domain                             # prints your domain
railway variable set OS_HOST=your-domain.up.railway.app --skip-deploys
railway variable set OS_PASSWORD --stdin --skip-deploys    # type it, then Enter and Ctrl+D
railway up
```

Railway finds the `Dockerfile` by itself. The health check is in `.railway/railway.ts`, which a deploy doesn't read. To use it, run `npm install`, put your project, service, volume, region and volume size in that file, and then:

```bash
railway config plan     # must not remove or detach the volume: your data is there
railway config apply    # may start a deploy
```

### Your own server

You need Docker, a domain that points to the server, and ports 80 and 443 open. [Caddy](https://caddyserver.com) gets the HTTPS certificate.

```bash
cp .env.example .env     # then write your domain and password in it
docker compose up -d --build
```

### On the phone

- **iPhone:** open your domain in Safari, then Share > Add to Home Screen.
- **Android:** open it in Chrome, then menu > Add to Home screen.

Open it from the new icon and turn notifications on in Settings.

## First things to do

1. Write your name in **Settings** and pick the language and colors.
2. Connect Google Calendar in **Settings** with the calendar's secret iCal address.
3. Create a habit and a task. The quick add line understands `Pay rent every month p1`.
4. Download a backup in **Settings** now and then.

## Connect Claude Desktop

Claude can read your ideas and save scripts to the Content section. In Claude Desktop, open Settings > Developer > Edit Config
and add this inside `mcpServers`, with the full paths that `which node` and `pwd` print:

```json
"personal-os": { "command": "/full/path/to/node", "args": ["/full/path/to/personal-os/scripts/mcp.mjs"] }
```

Quit Claude Desktop and open it again. It uses the same server as the Mac app; to use another one, add `"env": { "OS_URL": "https://..." }`.
To make a Claude project save its scripts here, add to its instructions: "When a script is finished, save it with the personal-os tool
`save_content`. Look for its idea with `list_content` first."

## If something fails

- **`OS_PASSWORD is missing`:** `OS_HOST` is set, so it wants a password. On your own computer, unset `OS_HOST`.
- **`Could not open port 48620`:** it is already running, maybe inside the Mac app. Or use `PORT=5000 ./fabian-os`.
- **`cannot find -lsqlite3`:** install `libsqlite3-dev`.
- **The page is refused online:** `OS_HOST` must be exactly the domain in the address bar.
