# Installing Castnody

## Requirements

- A Linux server with Docker and the Compose plugin
- A domain name whose DNS points to the server
- Ports 80 and 443 (dashboard and playback) and 1935 (RTMP) open

Bandwidth usually runs out first. Plan for viewers × bitrate: 100 viewers at 3 Mbps need about 300 Mbps, or 135 GB an hour.

## Install

```sh
git clone https://github.com/lakshitha1629/Castnody.git
cd Castnody
./install.sh stream.example.com you@example.com
```

Open `https://stream.example.com` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.

### On your own computer

```sh
./install.sh local
```

Then open http://localhost:8080. On Windows, install Docker Desktop and run the script in Git Bash.

## Settings

Settings are in `.env`, with a comment for each one in [.env.example](../.env.example). Run `./install.sh` again after a change.

**Separate domains.** To serve the dashboard and playback from different names, point both at the server and set `SITE_ADDRESS="panel.example.com, play.example.com"`, `PUBLIC_URL=https://panel.example.com` and `PLAYBACK_URL=https://play.example.com`.

**Other ports.** Change `HTTP_PORT`, `HTTPS_PORT` or `RTMP_PORT`. If you move RTMP, put the port in `RTMP_URL` too, as in `rtmp://stream.example.com:1936/live`. Automatic certificates need 80 and 443.

## Update

Back up first, then:

```sh
git pull
./install.sh
```

Streams drop for a few seconds while the containers restart.

## Back up and restore

Keep `.env` with the backup. `APP_SECRET` decrypts the stream keys, and without it every stream needs a new one.

```sh
docker compose exec -T db pg_dump -U castnody -Fc castnody > castnody.dump
```

```sh
docker compose stop api edge worker
docker compose exec -T db pg_restore -U castnody -d castnody --clean --if-exists < castnody.dump
docker compose start api edge worker
```

## Remove

`docker compose down` stops Castnody and keeps its data. `docker compose down -v` also deletes the database and certificates, which cannot be undone.

## Troubleshooting

**"Port is already allocated".**
Something else uses that port. Change it in `.env` as described above.

**The browser warns about the certificate.**
Check that the domain points to this server and that ports 80 and 443 are open, then look at `docker compose logs proxy`.

**OBS cannot connect.**
Check that port 1935 is open. If the stream's activity says "wrong stream key", copy the key again. It includes the part before `?key=`.

**The stream shows "Problem".**
The reason is on the stream's page. Usually the encoder is sending HEVC or AV1. Switch it to H.264 and AAC.

**You are locked out after several wrong passwords.**
Wait five minutes.
