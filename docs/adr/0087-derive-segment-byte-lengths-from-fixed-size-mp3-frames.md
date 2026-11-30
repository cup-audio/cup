# Derive segment byte lengths from fixed-size MP3 frames

The listener API serves one narration track joined from the stored audio segments ([ADR 0011](0011-serve-one-narration-track-and-play-it-with-one-audio-element.md), [cup-audio/cup#73](https://github.com/cup-audio/cup/pull/73)), so it must know each segment's byte length without reading the segments. The owner's duration ledger already records each segment's settled duration. This decision was recorded from code comments on 2026-11-23 ([ADR 0037](0037-ban-code-comments-and-ratchet-the-ones-left.md)).

## Decision

A segment's byte length is derived from its settled duration and stored nowhere: [`getSegmentByteLength`](../../libs/audiobook-production/src/audio-format.ts) computes `actual_milliseconds` × 16. The derivation holds because the segment format admits only one frame shape: `analyzeMp3` accepts only unpadded MPEG-2 Layer III frames in `AUDIO_FORMAT`, each exactly 384 bytes and 24 ms long; it rejects any other bitrate, sample rate (only MPEG-2 encodes 24 kHz, so this also rejects other MPEG versions) and a padded frame, so every frame has the same length. The [audio format tests](../../libs/audiobook-production/test/audio-format.test.ts) reject a 112 kbps frame (336 bytes) and a padded one (385 bytes).

## Considered options

- **Record each segment's byte length** with its settled duration or in its R2 metadata. The track layout would then need a second stored value per segment that must agree with the first, while the fixed frame shape makes it redundant.
- **Read the segments' sizes from R2** when serving the track. HEAD, range and conditional requests would cost an R2 call per segment.

## Consequences

- Any change to the segment encoding (bitrate, sample rate, padding, MPEG version) must start recording segment byte lengths, because the derivation no longer holds for the tracks stored before it.
- The narration track checks each part's object size against the derived length and treats a mismatch as a fault for the operator ([API server guide](../../libs/api-server/README.md#narration-track-and-audiobook-files)).
