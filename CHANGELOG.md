# Changelog

Changes that users will notice are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.1] - 2026-12-20

### Fixed

- The picture of a live stream sometimes stayed black in the streams list

## [0.1.0] - 2026-12-20

The first version.

### Added

- Dashboard to create, start, stop, restart and delete live streams, with a picture from each one that is live
- RTMP input with a separate key for each stream, and HLS output
- Public playback, or signed links that expire and can be revoked
- Limits for input bitrate, viewers and encoder IP addresses
- Estimated viewers, sessions, traffic and server load, with CSV export
- Searchable activity log
- REST API with read and manage keys
- Signed webhooks when a stream goes live, goes offline or has a problem
- One-command installer that sets up Docker and TLS certificates

[Unreleased]: https://github.com/lakshitha1629/Castnody/compare/v0.1.1...dev
[0.1.1]: https://github.com/lakshitha1629/Castnody/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/lakshitha1629/Castnody/releases/tag/v0.1.0
