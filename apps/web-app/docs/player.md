# Web player rules

Rules the player code under [`src/app/player/`](../src/app/player/) follows for reasons the code cannot show. [Playback](../../../docs/architecture/playback.md) describes the player host, listening positions and the system's media controls across components; this page holds the browser behaviour and the details below that.

## Browser behaviour the media element relies on

[`NarrationTrackPlayer`](../src/app/player/narration-track-player.ts) plays the narration track on the one `<audio>` element ([ADR 0011](../../../docs/adr/0011-serve-one-narration-track-and-play-it-with-one-audio-element.md)). [`player-host.test.ts`](../src/app/player/player-host.test.ts) reproduces each behaviour below on a fake element.

- **Play starts within the gesture.** `play()` calls `element.play()` before anything is awaited, because Safari refuses audio started after an await, and browsers allow audio only from a user gesture. Only a [track URL renewal](../../../docs/architecture/authentication.md#signed-media-url) plays after an await, which browsers allow on an element an earlier gesture started; if one refuses, the next Play starts the renewed track within its gesture.
- **An interrupted start is no failure.** A pause or a new source rejects a pending `element.play()` with an `AbortError`, which the player ignores, as it ignores any rejection once it is closed.
- **A pause is published at once.** The element fires `pause` later than the call, so the player publishes its snapshot right after `pause()`; a toggle right after must find it paused.
- **A failed source is not playing.** Chromium follows the HTML media source failure steps, which leave the element unpaused though it plays nothing, so "is playing" also requires that the element has no error.
- **A held seek waits for any media event.** WebKit's GStreamer backend on Linux corrects an early duration of 0 without firing `durationchange`, so whichever media event first finds the duration known applies the held position. Setting the source resets the element to the start, and the element can report its metadata through `readyState` before `loadedmetadata` is dispatched, which must then not apply an earlier seek.
- **A dropped seek is asked for once more, not for ever.** An element that keeps landing elsewhere, such as one whose file is shorter than the listed track, is not sent seeking again. A seek counts as landed within a tolerance, because browsers may snap it to an audio frame, and while seeking the element reports where the seek started, so the player reports the target.
- **Positions stop just short of the end.** The [timeline](../src/app/player/audiobook-timeline.ts) clamps a position to 1 ms before the track's end: an element sought to its end has ended, and Play would restart it from the beginning.
- **Only metadata loads until Play.** The element has `preload="metadata"`, so loading an audiobook streams nothing; unloading removes the source and calls `load()`, which stops the element's network activity.
- **No `crossOrigin`.** The signed URL carries its own authorization, so the track request needs no cookie.

## Player host details

- **What dates a track URL.** A page passes the audiobook with the time its cached response arrived, which can lie long before the page showed it; without one the audiobook counts as received now. A takeover does not know the age of the URLs it adopts, so the taken-over session renews them on its first Play.
- **A failed renewal or takeover fetch is reported by the request layer.** The player only shows that Play did not start; a takeover whose fetch fails lets the session play on, and the next load replaces it.
- **Device-only positions are read again.** A listener without an account keeps the listening position only on the device, where the shown audiobook does not see it change, so the host reads the shown audiobook's resume position again after its player closes.
- **Deleting a conversion unloads it without saving**, because that save would race the deletion. Only Play on its page loads it again, also when the deletion fails.
- **The Android app's native player** retries a failed load at the same URL, because ExoPlayer prepares the item again on Play; only expired URLs, or a taken-over session's URLs of unknown age, need new ones. The page reads the plugin's state again when it becomes visible, because events sent while the WebView suspended the hidden page can be lost.
- **A native save is cached without a request.** `cachePlaybackPosition` in the [reader data](../src/data-fetching/reader.ts) writes a position the native player saved into the cached audiobook and keeps the cached response's arrival time, which dates its narration track URL.
- **React timing.** The [provider](../src/app/player/player-host-provider.tsx) defers its reaction to the auth store to a microtask, because the auth store can publish while a page renders. A page reports the conversion it shows from a layout effect, before the first paint, so its controls never flash.
