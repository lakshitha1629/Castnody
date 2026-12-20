# REST API and webhooks

Create a key under Settings in the dashboard and send it with every request:

```sh
curl https://stream.example.com/api/streams -H "Authorization: Bearer cst_..."
```

A **read** key can call the `GET` endpoints marked read below. A **manage** key can call everything on this page. Neither can manage API keys or webhooks; those need a signed-in admin.

Request and response bodies are JSON. Errors look like `{"error": "Stream not found"}`, with a `field` name added when one field is at fault.

## Streams

| Request | Key | What it does |
| --- | --- | --- |
| `GET /api/streams` | read | All streams with their current status and viewers |
| `GET /api/streams/:id` | read | One stream |
| `POST /api/streams` | manage | Create a stream |
| `PATCH /api/streams/:id` | manage | Change any of the fields below except `slug` |
| `DELETE /api/streams/:id` | manage | Delete it, with its metrics and activity |
| `POST /api/streams/:id/start` | manage | Accept encoders and viewers again |
| `POST /api/streams/:id/stop` | manage | Disconnect and refuse both |
| `POST /api/streams/:id/restart` | manage | Disconnect the encoder so that it reconnects |
| `GET /api/streams/:id/key` | manage | The value for the encoder's stream key field |
| `POST /api/streams/:id/rotate-key` | manage | Replace the key and return the new one |

Fields for create and update:

| Field | Value |
| --- | --- |
| `name` | Required on create |
| `slug` | Required on create. Lowercase letters, numbers and hyphens |
| `access` | `public` (default) or `protected` |
| `maxBitrateKbps`, `maxViewers` | A number, or `null` for no limit |
| `allowedIps` | Addresses or CIDR ranges the encoder may use. Empty allows any |

```sh
curl https://stream.example.com/api/streams \
  -H "Authorization: Bearer cst_..." -H "Content-Type: application/json" \
  -d '{"name": "News Live", "slug": "news-live", "access": "protected"}'
```

`status` is `ready` (never been live), `publishing` (encoder connected, no video yet), `live`, `offline`, `error` or `stopped`.

## Playback links

Protected streams need a signed link.

| Request | Key | What it does |
| --- | --- | --- |
| `POST /api/streams/:id/playback-token` | manage | Body: `{"minutes": 60}`, up to 43200. Returns `url`, `token` and `expiresAt` |
| `POST /api/streams/:id/revoke-tokens` | manage | Cancel every link made so far for this stream |

A viewer is cut off when their link expires, so make it last longer than the broadcast.

## Reports

| Request | Key | What it does |
| --- | --- | --- |
| `GET /api/metrics` | read | Traffic and estimated viewers over time |
| `GET /api/metrics.csv` | read | The same as CSV |
| `GET /api/events` | read | The last 200 activity entries. `q` searches the text |
| `GET /api/host` | read | Latest CPU, memory and disk reading |

`range` is `1h`, `24h` (default), `7d` or `30d`. Metrics and events take an optional `stream` id.

## Webhooks

Add a webhook under Settings to get a `POST` when a stream changes:

- `stream.online`: video is available to viewers
- `stream.offline`: the encoder disconnected, or the stream was stopped or deleted
- `stream.error`: the encoder is connected but there is no playable video

```json
{
  "id": "0b0f9f0e-6f0f-4d0e-a55c-0a4b7f2f7a55",
  "event": "stream.error",
  "createdAt": "2026-12-19T15:30:00.000Z",
  "stream": {
    "id": "531e09f6-7bd6-4636-8eb1-c16545579c06",
    "name": "News Live",
    "slug": "news-live",
    "playbackUrl": "https://stream.example.com/hls/news-live/index.m3u8"
  },
  "error": "The encoder is connected but no new segments are arriving."
}
```

Changes are picked up within about 5 seconds. Answer with any 2xx status within 10 seconds. Anything else, redirects included, is tried again after 10 seconds, 1 minute, 5 minutes, 30 minutes and 2 hours. Requests can arrive twice or out of order: use `id` to skip repeats and `createdAt` to sort.

### Checking the signature

`Castnody-Signature` looks like `t=1797694200,v1=5257a869...`. `v1` is the HMAC-SHA256 of the time, a dot and the raw request body, using the webhook's signing secret.

```js
import { createHmac, timingSafeEqual } from 'node:crypto'

function isFromCastnody(header, rawBody, secret) {
  const [, time, signature] = header.match(/^t=(\d+),v1=([0-9a-f]{64})$/) ?? []
  if (!time || Math.abs(Date.now() / 1000 - time) > 300) return false
  const expected = createHmac('sha256', secret).update(`${time}.${rawBody}`).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}
```
