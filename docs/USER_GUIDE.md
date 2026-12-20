# User guide

## Publishing

Each stream's page shows what to enter in your encoder:

| Encoder setting | Example |
|---|---|
| Service | Custom |
| Server | `rtmp://stream.example.com/live` |
| Stream key | `news-live?key=<secret>` |

Use H.264 video, AAC audio and a keyframe interval of 2 s. Longer intervals work but add delay.

With FFmpeg:

```sh
ffmpeg -re -i input.mp4 -c:v libx264 -g 60 -c:a aac -f flv "rtmp://stream.example.com/live/news-live?key=<secret>"
```

Only one encoder can publish to a stream at a time. A second one is refused until the first disconnects.

## Stream status

| Status | Meaning |
|---|---|
| Waiting for encoder | Nothing has ever been published |
| Connecting | The encoder is connected, but there is no video for viewers yet |
| Live | Viewers can watch |
| Offline | The encoder has disconnected |
| Problem | The encoder is connected, but its video can't be played. The page says why. |
| Stopped | You stopped it. Encoders and viewers are refused. |

**Restart** disconnects the encoder, and most encoders reconnect by themselves. **Replace** gives the stream a new key and disconnects whoever used the old one.

## Who can watch

**Anyone with the URL** needs nothing else. Safari plays HLS directly, and other browsers need a player such as [hls.js](https://github.com/video-dev/hls.js).

**Only people with a signed link** refuses everyone else, for the playlist and for each piece of video. Links have an end time, and viewers are cut off when it passes, so make it later than the end of the broadcast. **Revoke all links** cancels every link for that stream within a few seconds.

To limit which websites can play your streams, list them in `PLAYER_ORIGINS` in `.env`. This stops other sites from embedding the video. It does not stop someone who opens the URL in a desktop player; use signed links for that.

## Limits

- **Input bitrate:** an encoder that stays more than 10% over the limit for about 15 seconds is disconnected.
- **Viewers at once:** new viewers are refused when the stream is full.
- **Encoder IP addresses:** encoders from anywhere else are refused, even with the right key.

## What the numbers mean

A viewer is a playback session that has fetched video and was active in the last 30 seconds (`VIEWER_WINDOW_SECONDS`). Sessions are tracked with an id in the playlist. People who share an internet connection are counted separately, and viewer IP addresses are not stored.

They are still estimates. Reloading the player starts a new session, and a hidden tab that keeps playing counts as a viewer. Dashboard previews are not counted as viewers, but their data is included in delivered traffic.

The address of an encoder is written to the activity log when it is refused. It is deleted with the log after `EVENTS_RETENTION_DAYS`.

## API keys and webhooks

Both are under **Settings**. See [API.md](API.md).
