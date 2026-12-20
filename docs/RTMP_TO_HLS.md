# How to turn RTMP into HLS on your own server

Encoders send live video as RTMP, and browsers can't play it. To show the stream on a website or a phone, a server has to receive the RTMP and repackage it as HLS, which plays almost everywhere. If the video is already H.264 and the audio AAC, nothing has to be re-encoded, so a small server can do it.

## RTMP and HLS compared

| | RTMP | HLS |
|---|---|---|
| Used for | Sending video from an encoder to a server | Delivering video to viewers |
| How it travels | One open connection, usually on port 1935 | Short files over ordinary HTTPS |
| Plays in browsers | No. It needed Flash, which is gone | Yes: directly in Safari, with a small script in the others |
| Delay | A few seconds at most | Usually 10 to 20 seconds |

HLS is a text file, the playlist (`.m3u8`), that lists the latest few seconds of video as separate files. The player fetches the playlist again and again and downloads each new piece.

## Try it with FFmpeg

For a test with one stream, FFmpeg can do the whole job. This waits for an encoder on port 1935 and writes HLS to the current folder:

```sh
ffmpeg -listen 1 -i rtmp://0.0.0.0:1935/live/test -c copy -f hls -hls_time 2 -hls_list_size 6 -hls_flags delete_segments live.m3u8
```

`-c copy` keeps the video as it arrived. Send a stream to `rtmp://your-server:1935/live/test`, and serve the folder with any web server.

That is enough to see how it works, but not for a broadcast. Anyone who finds the address can publish, FFmpeg exits when the encoder disconnects, and you can't see who is watching.

## Run it as a service

Castnody does the same conversion and adds what a real broadcast needs: a key for each stream, HTTPS, signed links, viewer numbers and a log that says why an encoder was refused. It is free and open source, and it runs on one Linux server.

1. [Install it](INSTALL.md) on a server with ports 80, 443 and 1935 open.
2. Click **New stream** and give it a name.
3. Copy the server and stream key into your encoder. Choose H.264, AAC and a keyframe interval of 2 s.
4. Start the encoder, and copy the HLS URL from the stream's page.

The URL looks like `https://stream.example.com/hls/news-live/index.m3u8`. To show it on a page, see [how to put a live stream on your website](EMBED.md).

## Settings that matter

**Keyframe interval.** A piece of HLS can only start at a keyframe. With one every 2 seconds, pieces are 2 seconds long. With one every 10 seconds, they are 10 seconds long, and viewers fall further behind.

**Codecs.** H.264 video and AAC audio play on nearly every device. HEVC and AV1 don't, and Castnody reports them as a problem instead of sending viewers a black picture.

**Bitrate.** Every viewer downloads the full bitrate. 100 viewers at 3 Mbps need about 300 Mbps, so the server's connection usually runs out before its processor.

**One quality or several.** Repackaging gives every viewer the quality the encoder sent. Offering several means re-encoding the video, which takes far more processing power. Castnody doesn't do that.
