# Serve one narration track and play it with one audio element

[ADR 0008](0008-synthesize-the-whole-narration-document.md) keeps one MP3 per audio segment, and each player used to stitch them into one timeline: two alternating `<audio>` elements, a silence file and an XState machine in the browser, and native playlists on Android and iOS. On Android and iOS the browser player pauses 10–20 seconds after the device is locked, and on Safari pressing Play sometimes plays two audios at once. [cup-audio/cup#58](https://github.com/cup-audio/cup/issues/58) traced the locked pause to the element pair: the next segment starts from an `ended` handler, which a locked device does not run in time. Media authorization was a cookie that expires with the bearer token (about an hour) and that the Capacitor WebViews never send. The map [cup-audio/cup#56](https://github.com/cup-audio/cup/issues/56) and the spec [cup-audio/cup#64](https://github.com/cup-audio/cup/issues/64) (2026-10-27) chose to fix playback by simplifying delivery.

## Decision

- **One served MP3.** Every audiobook whose segments all have settled audio is served as one MP3, its narration track, joined from the stored segment objects per request. Nothing is stripped, added or stored. Synthesis, storage, settlement and retries stay per segment as ADR 0008 describes. [cup-audio/cup#59](https://github.com/cup-audio/cup/issues/59) and [cup-audio/cup#62](https://github.com/cup-audio/cup/issues/62) showed that separately encoded segments join into one accurately seekable track when every frame has the same length, so the segment format is fixed at 128 kbps without padding and a segment's byte length derives from its settled duration (× 16). Any future change to the segment encoding must start recording segment byte lengths.
- **Signed track URL instead of the media cookie.** A stateless token in the URL's `token` query parameter authorizes the narration track and the cover image: an HMAC over the audiobook ID, the principal (account or grant) and an expiry, whose lifetime [ADR 0013](0013-cache-cover-images-in-the-browser-for-a-day.md) and [ADR 0108](0108-authorize-media-and-position-requests-with-stateless-signed-urls.md) set. Every request still runs the principal's authoritative access checks ([cup-audio/cup#60](https://github.com/cup-audio/cup/issues/60)). The media cookie is removed.
- **One `<audio>` element and no player state machine.** In browsers and the iOS app, the web player plays `narrationTrack.url` with one element and reads playing, buffering, position and duration from it. The timeline comes from the start offsets the audiobook response lists. The listening position stays a synchronization unit and an offset.
- **The Android app plays natively.** Its Media3 ExoPlayer plays the same narration track ([ADR 0029](0029-play-the-narration-track-in-the-android-app-with-a-native-media3-exoplayer.md)).
- **No playing without failed segments.** A narration track exists only when every segment has audio, so an audiobook with a failed segment is not playable until Retry succeeds.

## Considered options

- Keep per-segment files and fix the element pair. Rejected: starting the next segment depends on script running at the boundary, which a locked device throttles, and each platform keeps its own timeline logic.
- Store an assembled track after synthesis. Rejected: a second artifact and a failure point; the per-request join needs no storage because the layout derives from the settled durations.
- Strip each segment's encoder priming or add a whole-track Info header. Rejected: about 50–60 ms of silence per join is acceptable, and changing bytes would break the byte-length derivation.
- Keep the media cookie and extend its lifetime. Rejected: the Capacitor WebViews do not send it, and its renewal ties playback to the bearer token's lifetime.

## Consequences

- Locked playback no longer depends on script at segment boundaries; the browser streams one file.
- Each join carries about 50–60 ms of silence (encoder priming plus padding), and segment start offsets are not corrected for the constant decoder delay.
- A leftover signed URL stays usable until it expires by a principal that still has access; local sign-out does not invalidate it.
- Audiobooks converted before the switch may stop playing; there is no migration.

### Implementation status

Implemented on 2026-10-27 by cup-audio/cup#65 to cup-audio/cup#71 (pull request cup-audio/cup#73). The [conversion architecture](../architecture/conversion.md#delivery-and-lifecycle) describes the route, the [playback architecture](../architecture/playback.md) the player, and the [authentication architecture](../architecture/authentication.md#signed-media-url) the signed media URL and its renewal. The operator verified playback on physical devices in cup-audio/cup#72.
