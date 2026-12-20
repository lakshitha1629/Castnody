# Development

You need Docker and Node.js 24 or later.

```sh
./install.sh local
```

The dashboard with hot reload, using the local stack:

```sh
cd web
npm install
npm run dev
```

Server checks:

```sh
cd server
npm install
npm run check
npm test
```

After changing the server, run `./install.sh` from the top folder to rebuild the containers.

## How it fits together

```text
encoder ──RTMP──> engine ──HLS──> edge ──> proxy ──HTTPS──> players
                    │ ▲                      │
         may they   │ │ status,              │ dashboard
         publish?   ▼ │ disconnect           ▼
                   api, worker <────────── browser
                        │
                        db
```

- **engine** is MediaMTX. All streams share it, with one path each. It asks the API before letting anyone publish.
- **edge** (`server/src/edge.ts`) is the only way to the HLS output. It checks playback tokens, counts sessions and bytes, and caches segments in memory. It keeps serving known streams for ten minutes if the database is down.
- **worker** (`server/src/worker.ts`) polls the engine every 5 seconds for status, bitrate and segment age. It also enforces limits, sends webhooks, records server load and deletes old data.
- **api** (`server/src/api.ts`) handles login, streams and reports, and runs database migrations when it starts.
- **proxy** is Caddy, which serves the dashboard in `web/` and handles TLS.

The stream key travels as a query parameter so that it stays out of the engine's logs and playback URLs.

## Database changes

Add a numbered file to `server/migrations`. Do not edit one that has been released.
