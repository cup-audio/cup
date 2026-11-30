# Run the Android narration session in a process-wide playback engine

[ADR 0029](0029-play-the-narration-track-in-the-android-app-with-a-native-media3-exoplayer.md) made a native Media3 ExoPlayer the narration track's engine on Android, held in a `MediaSessionService` and driven by the page through the player port. A Capacitor plugin lives as long as its activity's bridge, and a `MediaSessionService` only while it runs, yet a narration session has to outlive the activity and its WebView, and the page loads an audiobook before the first Play, which must not start the service. This was decided with the native Android media player in [cup-audio/cup#401](https://github.com/cup-audio/cup/pull/401) (spec [#392](https://github.com/cup-audio/cup/issues/392), Linear CUP-41).

## Decision

- **One engine per process owns the player.** [`PlaybackEngine`](../../apps/mobile-app/android/app/src/main/java/audio/cup/app/PlaybackEngine.java) is a process-wide singleton that holds the one ExoPlayer, the loaded audiobook and its position saves. The [plugin](../../apps/mobile-app/android/app/src/main/java/audio/cup/app/MediaPlaybackPlugin.java) of the current page drives it and receives its states; a page that starts while a session runs takes the session over or closes it.
- **The service borrows the player.** On the first Play, always a tap in Cup's visible UI, the engine hands its player to [`MediaPlaybackService`](../../apps/mobile-app/android/app/src/main/java/audio/cup/app/MediaPlaybackService.java) and starts it; `load` and seeks before that prepare nothing and start nothing. When the service stops, it releases the player, and the engine treats a stop it did not cause as the end of the session.
- **Only the page or a native stop ends a session.** Destroying the activity, its WebView or its plugin does not. The native stops are the listener's (a swipe from recents of a session that does not want to play, Close, dismissing the notification after the grace) and the URLs' (a paused session's expiry, a refused track URL); each reports a closed reason the page reads.

## Considered options

- **The plugin owns the player.** Rejected: the player would die with the activity's bridge, so a swipe from recents or a renderer loss would end playback, and a relaunched page could not take a running session over.
- **The service owns the player.** Rejected: the service exists only from the first Play, which Android requires to come from the foreground, so the page's `load` before it would have nothing to load into, and a closed or stopped service would leave the page without a player.

## Consequences

- The engine, the service and the native-backed player share the session's rules, so a change to one is checked against the others and the mobile E2E suite's lifecycle cases; the [mobile app guide](../../apps/mobile-app/README.md#native-playback-rules) lists those rules.
- The engine outlives every page, so it must forget a page's plugin when the next one attaches and report states to that one only.
