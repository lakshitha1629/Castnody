# Contributing

Bug reports, ideas and pull requests are welcome.

## Reporting a bug

Open an [issue](https://github.com/lakshitha1629/Castnody/issues/new/choose) with the Castnody version, the steps to reproduce it and the relevant logs. Remove stream keys, passwords and private links first. For security problems, follow [SECURITY.md](SECURITY.md) instead.

## Branches

- `main` holds released code.
- `dev` holds work for the next version. Start your branch from `dev` and open the pull request against `dev`.

## Making a change

1. Set up the project as described in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
2. Run `npm run check` and `npm test` in `server`, and `npm run build` in `web`.
3. Try the change with a real stream from an encoder or FFmpeg.
4. Add a line under **Unreleased** in `CHANGELOG.md` if users will notice the change.

Commit messages start with a short label:

| Label | For |
|---|---|
| `NEW  \|` | Something users did not have before |
| `CHG  \|` | A change to something that exists |
| `BUG  \|` | A fix |
| `INT  \|` | Internal work: tests, docs, tooling |

## Code layout

| Folder | Contents |
|---|---|
| `server` | API, HLS edge, worker, database migrations and tests |
| `web` | The dashboard |
| `deploy` | Caddy and MediaMTX configuration |
| `docs` | Guides |
| `website` | The project website |

By contributing you agree that your work is licensed under AGPL-3.0.
