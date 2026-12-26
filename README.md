# Unloop

Formerly **Daddict**. Existing internal IDs and storage keys are retained where necessary for compatibility.

A privacy-first, open-source progressive web app (PWA) for recording cravings and habits, reflecting on triggers, and reviewing personal patterns without an account or cloud database.

## Why this exists

Behavioural self-monitoring can involve sensitive information. Unloop offers a low-friction, device-local alternative for people who want control over their own records and for developers exploring privacy-conscious digital wellbeing tools.

## Implemented features

- One-tap logging of cravings and predefined behaviours, with optional intensity, emotional cues, situations and notes.
- Daily logs, undo, deletion, 7/14/30-day charts and a 12-week activity calendar.
- Optional replacement-activity prompts and observation/reduction/stopping goal labels.
- Descriptive craving-to-use matching using a four-hour window. This is a heuristic based on recorded entries, not a validated measure of dependence, treatment response or causality.
- JSON backup and restore, CSV export, and local-data deletion.
- Installable PWA with offline asset caching after a successful initial load, subject to browser support.

## Run locally

No package installation or API key is required. Install Python 3, then run:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open http://localhost:8080 in a compatible browser. On Linux/macOS or Android with Termux, `sh start-local.sh` starts the same server. On Windows, run `start-windows.bat` with Python installed. Use the browser's install option where supported; verify offline operation after the first successful load.

## Privacy and limitations

The app is written in plain HTML, CSS and JavaScript; it uses browser localStorage and has no account, analytics, ads, external API or backend database. Local storage and exports are **not encrypted by this app**. Other people with access to the same unlocked browser profile may access logs. Backups contain sensitive information; store them privately. Clearing site data, storage eviction or using another browser profile may remove access to logs. Export before moving devices. Hosting the app remotely changes the network/privacy context.

Unloop is a self-monitoring prototype, not a diagnostic or treatment tool. It does not recommend substance use, manage withdrawal, infer medical risk or claim that any behaviour alone establishes a disorder. The existing logging categories are fixed; configurable neutral categories are planned. No clinical validation, verified adoption or funding is claimed.

## Development

```sh
node --check app.js
node --check sw.js
node --test tests/*.test.js
```

Node.js 18+ is recommended for these development checks. Browser installation, offline behaviour and accessibility still require manual testing.

See [ROADMAP.md](ROADMAP.md), [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Never share real logs in issues or pull requests.

## License

MIT for the original project source and original assets, subject to the maintainer confirming publication rights.
