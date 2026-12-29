# Contributing

Bug reports, ideas and pull requests are welcome. For something big, open an issue first.

1. Set it up with [HOW-TO-START.md](HOW-TO-START.md).
2. Read [AGENTS.md](AGENTS.md): structure, design rules and conventions, for people and AI agents alike.
3. Make the change. `KEEP=1 npm run build` keeps the compiler files, so the next build is faster.
4. Look at it with `npm run demo`, at 1440x900 and 390x844.
5. Run `npm run check` and `npm test`.

Before adding a dependency, measure memory. The server should stay under 15 MB.

Never put real data in an issue, a test or a screenshot. The demo has sample data for that. Report security problems as [SECURITY.md](SECURITY.md) explains.
