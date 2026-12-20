<p align="center">
  <img src="docs/media/logo.png" alt="castnody: Deploy. Stream. Adapt." width="420"><br>
  <a href="#install">Install</a> •
  <a href="#first-stream-in-five-steps">Quick start</a> •
  <a href="docs/USER_GUIDE.md">User guide</a> •
  <a href="docs/API.md">API</a> •
  <a href="CHANGELOG.md">Changelog</a> •
  <a href="https://lakshitha1629.github.io/Castnody/">Website</a>
</p>

<p align="center">
  <a href="https://github.com/lakshitha1629/Castnody/actions/workflows/build.yml"><img src="https://github.com/lakshitha1629/Castnody/actions/workflows/build.yml/badge.svg" alt="Build status"></a>
  <a href="https://github.com/lakshitha1629/Castnody/releases"><img src="https://img.shields.io/github/v/release/lakshitha1629/Castnody?include_prereleases&label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="Licence: AGPL-3.0"></a>
  <a href="https://github.com/sponsors/lakshitha1629"><img src="https://img.shields.io/badge/sponsor-%E2%9D%A4-0ef1c6" alt="Sponsor"></a>
</p>

Castnody is a free, open-source control panel for live video on your own server. Create a stream in the dashboard, connect any RTMP encoder, and play the HLS URL on a website, in an app or on a TV. You keep the video, the viewer numbers and the bill under your own control.

> [!NOTE]
> Version 0.1 is the first release. Run a test broadcast on your own server before an important event.

[![A new stream is created, goes live, and plays on a website and a phone](docs/media/demo.gif)](https://lakshitha1629.github.io/Castnody/#demo)

<p align="center"><a href="https://lakshitha1629.github.io/Castnody/#demo">Watch the full demo</a> (90 seconds, no sound)</p>

## Features

| | |
|---|---|
| **Streams** | Several at once, each with its own key, limits and settings. Stopping one does not touch the others. |
| **Playback** | Standard HLS for browsers, phones, TVs and set-top boxes. Public, or only with signed links that expire. |
| **Monitoring** | Live and peak viewers, sessions, traffic, input bitrate and server load, with CSV export |
| **Diagnostics** | Preview, codecs, resolution, segment age and a searchable activity log. Unsupported input is explained. |
| **Integration** | REST API with scoped keys, and signed webhooks with retries |
| **Security** | Encrypted stream keys, encoder IP allowlists, no viewer IP addresses stored, no access to the Docker socket |

![A stream's page, with its preview, encoder settings and playback URL](docs/media/stream.png)

![The streams page, a table with a picture, status, viewers and bitrate for each stream](docs/media/streams.png)

## Install

You need a **Linux server**, a domain that points to it, and ports 80, 443 and 1935 open. Run this with your own domain and email:

```sh
curl -fsSL https://raw.githubusercontent.com/lakshitha1629/Castnody/main/install.sh | sudo sh -s -- stream.example.com you@example.com
```

It installs Docker if the server doesn't have it, puts Castnody in `/opt/castnody`, starts it and gets a TLS certificate. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `/opt/castnody/.env`.

To try it on your own computer, install Docker, clone this repository and run `./install.sh local`. Then open http://localhost:8080.

[docs/INSTALL.md](docs/INSTALL.md) covers Windows, updating, backups, removing and troubleshooting.

## First stream in five steps

1. Click **New stream** and give it a name.
2. In your encoder, choose a custom RTMP server. Paste the server and the stream key from the stream's page.
3. Use H.264 video, AAC audio and a keyframe interval of 2 s.
4. Start streaming. The picture appears in the dashboard after a few seconds.
5. Copy the HLS URL into your player, or [put it on your website](docs/EMBED.md).

## Known limitations

- Video is passed through as it arrives. There is no transcoding, so viewers all get one quality.
- RTMP from the encoder to the server is not encrypted. RTMPS is not available yet.
- HLS is usually 10 to 20 seconds behind live.
- Everything runs on one server. If it goes down, so do the streams.
- Viewer numbers are estimates. The [user guide](docs/USER_GUIDE.md#what-the-numbers-mean) explains how they are counted.
- There is no recording or video on demand.

## Contributing

Bug reports, ideas and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), and report security problems as described in [SECURITY.md](SECURITY.md).

## Sponsor

Castnody is free. If it saves you time or a hosting bill, you can [sponsor its development](https://github.com/sponsors/lakshitha1629).

## Licence

Castnody is licensed under the GNU Affero General Public License, version 3. See [LICENSE](LICENSE). If you run a changed version for other people, you have to offer them its source code.

It runs [MediaMTX](https://github.com/bluenviron/mediamtx), [Caddy](https://caddyserver.com/) and [PostgreSQL](https://www.postgresql.org/) as separate containers, each under its own licence.
