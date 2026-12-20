# How to put a live stream on your website

You need two things: the HLS URL of the stream, which ends in `.m3u8`, and a player. Safari plays HLS by itself. For other browsers, the free [hls.js](https://github.com/video-dev/hls.js) library does it in a normal `<video>` element.

## Add the player

Paste this where the video should appear, and change the URL to your own. In Castnody, copy it from the stream's page.

```html
<video id="live" controls muted autoplay playsinline style="width:100%;aspect-ratio:16/9;background:#000"></video>

<script src="https://cdn.jsdelivr.net/npm/hls.js@1"></script>
<script>
  const url = 'https://stream.example.com/hls/news-live/index.m3u8'
  const video = document.getElementById('live')

  function start() {
    if (!Hls.isSupported()) {
      video.src = url
      return
    }
    const hls = new Hls()
    hls.on(Hls.Events.ERROR, (event, data) => {
      if (!data.fatal) return
      hls.destroy()
      setTimeout(start, 5000)
    })
    hls.loadSource(url)
    hls.attachMedia(video)
  }
  start()
</script>
```

If the stream isn't live yet, the player tries again every 5 seconds, so you can publish the page before the broadcast.

Keep `muted` if you want the video to start by itself. Browsers block autoplay with sound until the visitor has clicked something. `playsinline` stops iPhones from opening the video full screen.

## Choose which websites can play it

By default any website can play a public stream. To allow only yours, set this in Castnody's `.env` and run `./install.sh` again:

```sh
PLAYER_ORIGINS=https://www.example.com
```

This works in browsers only. Someone who has the URL can still open it in a desktop player.

## Show it only to some people

Set the stream to **Only people with a signed link**. Your server then asks Castnody for a link each time it has checked that a visitor may watch:

```js
async function playbackUrl(streamId) {
  const res = await fetch(`https://stream.example.com/api/streams/${streamId}/playback-token`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${process.env.CASTNODY_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ minutes: 180 }),
  })
  if (!res.ok) throw new Error(`Castnody answered ${res.status}`)
  return (await res.json()).url
}
```

Give the result to the player as its `url`. This needs a **manage** key, so run it on your server and never in the page. Viewers are cut off when the link expires, so make it last longer than the broadcast. The [API reference](API.md#playback-links) has the details.

## If the video doesn't play

**Nothing appears.** Open the `.m3u8` URL in the browser. "Stream is not live" means the encoder isn't sending video. "Playback link is missing, expired or revoked" means the stream needs a signed link.

**The console mentions CORS.** The site isn't in `PLAYER_ORIGINS`. Write the address with `https://` and without a slash at the end.

**It works on your computer but not on the live site.** A page on `https://` can't load video from an `http://` address. Use the HTTPS URL.

**It plays but is well behind.** 10 to 20 seconds is normal for HLS. Set the encoder's keyframe interval to 2 s if it is more.
