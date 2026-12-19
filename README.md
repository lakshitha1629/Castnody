<img src="web/src/logo.svg" alt="castnody" width="320">

Castnody is a self-hosted control panel for live video. Create a stream in the dashboard, point OBS at the RTMP address it gives you, and play the HLS URL anywhere. It does for live streams what Coolify does for web apps, and nothing else: no site hosting, no VOD, no editing.

## Install on a VPS

You need a Linux server with Docker and the Compose plugin, a domain pointing at it, and ports 80, 443 and 1935 open.

```sh
git clone https://github.com/lakshitha1629/Castnody.git
cd Castnody
./install.sh stream.example.com you@example.com
```

The script writes `.env` with generated secrets and starts the stack. Caddy gets the TLS certificate. The admin password is in `.env`.

To try it on your own machine instead, run `./install.sh local` and open http://localhost:8080. On Windows, use Git Bash. If a port is taken, change it in `.env` (update `RTMP_URL` too if you move 1935) and run the script again.

## Publishing

| OBS field | Value |
| --- | --- |
| Service | Custom |
| Server | `rtmp://stream.example.com/live` |
| Stream key | `news-live?key=<secret>`, copied from the stream's page |

Send H.264 video and AAC audio with a 2 second keyframe interval. Nothing is transcoded, so other codecs are reported as a problem on the stream's page.

The secret is sent as a query parameter so that it stays out of the media engine's logs and never appears in playback URLs. RTMP itself is not encrypted; RTMPS is not set up yet.

## How it fits together

```
OBS ──RTMP──> engine ──HLS──> edge ──> proxy ──HTTPS──> players
                │ ▲                      │
     may they   │ │ status,              │ dashboard
     publish?   ▼ │ disconnect           ▼
               api, worker <────────── browser
                    │
                    db
```

- **engine**: MediaMTX. One shared instance, one path per stream. It asks the API before letting anyone publish.
- **edge** (`server/src/edge.ts`): the only way to the HLS output. Checks playback tokens on playlists and segments, counts sessions and bytes, and caches segments in memory.
- **worker** (`server/src/worker.ts`): polls the engine every 5 seconds for status, bitrate and segment freshness, enforces limits, sends webhooks, records server load and deletes old data.
- **api** (`server/src/api.ts`): login, stream management and reports. Runs database migrations on start.
- **proxy**: Caddy, serving the dashboard (`web/`) and TLS.

No container has access to the Docker socket.

## What the numbers mean

A viewer is a playback session that requested something in the last 30 seconds (`VIEWER_WINDOW_SECONDS`) and has fetched at least one segment. The edge puts a signed session id in each playlist, so people behind one NAT are counted separately and no viewer IP address is stored. Reloading the player starts a new session. Dashboard previews are left out of the viewer count, but their bytes are included in delivered traffic.

Publisher IP addresses appear in the activity log when a connection is rejected. They are deleted with the log after `EVENTS_RETENTION_DAYS`.

Plan bandwidth as viewers × bitrate: 100 viewers at 3 Mbps need about 300 Mbps.

## Integrations

The Settings page has API keys and webhooks. See [docs/api.md](docs/api.md) for the endpoints and how to verify a webhook.

To use separate domains for the dashboard and playback, point both at the server, then set `SITE_ADDRESS`, `PUBLIC_URL` and `PLAYBACK_URL` in `.env` and run `./install.sh` again.

## Upkeep

Upgrade:

```sh
git pull && ./install.sh
```

Back up. Keep `.env` with the dump, because `APP_SECRET` decrypts the stream keys:

```sh
docker compose exec -T db pg_dump -U castnody -Fc castnody > castnody.dump
```

Restore:

```sh
docker compose stop api edge worker
docker compose exec -T db pg_restore -U castnody -d castnody --clean --if-exists < castnody.dump
docker compose start api edge worker
```

## Development

```sh
./install.sh local
cd web && npm install && npm run dev      # dashboard with hot reload, using the local stack
cd server && npm install && npm run check && npm test
```
