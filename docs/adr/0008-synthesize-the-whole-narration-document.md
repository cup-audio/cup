# Synthesize the whole narration document

A conversion first prepares the narration document without generating speech, then synthesizes audio for the whole document. Progressive, player-controlled synthesis left an audiobook's total duration unknown until every segment had been listened to, so a consistent playback progress, in the app and in the Android and iOS media controls, was very difficult to show. On 2026-10-11 the user chose to generate audio for the whole narration document as part of the conversion, favouring simplicity and exact progress over paying only for audio that is listened to. [Conversion architecture](../architecture/conversion.md) describes the implementation.

## Decision

- **Preparation ends before speech.** Preparation publishes the source title and the narration document, which keeps a small safe subset of the source's structure and opens with the source title as its first spoken unit. The listener can read it before any audio exists.
- **One audio segment per synchronization unit.** Each synchronization unit is one narration chunk and one independently stored MP3, coarse and paragraph-oriented: a heading stays with the paragraph that follows it, and an oversized paragraph may span several units. Segments are synthesized, stored, settled and retried one by one; the listener hears them as one narration track ([ADR 0011](0011-serve-one-narration-track-and-play-it-with-one-audio-element.md)).
- **Synthesis starts automatically once preparation publishes the narration document.** The player never requests or schedules synthesis.
- **Reserve the whole document in one all-or-nothing step**, using the estimate of [ADR 0022](0022-reserve-70-milliseconds-of-audio-per-narration-text-character.md) for every segment still lacking audio. If the whole document does not fit the available duration, nothing is generated. This is not a failed conversion: the document stays readable, the reader is told the needed and available durations, and a retry repeats the check.
- **Dispatch every segment at once without a concurrency ceiling.** Rate-limit responses from the speech provider wait and retry long enough to outlast a per-minute limit rather than failing the segment.
- **Conversion status describes the whole conversion:** pending, synthesizing, ready or failed, with insufficient duration as its own state. The document can be read while synthesizing, with progress shown as completed segments out of the total.
- **A failed segment releases only its own reservation.** Completed segments stay stored and charged, and Retry synthesizes the failed ones again.
- **Synthesis continues, and is charged, when the reader leaves.** There is no cancellation control.
- **Expiry or revocation of a grant** lets already reserved synthesis finish and blocks the new reservation a retry needs.
- **The saved listening position is a synchronization unit and an offset within its audio**; the whole-audiobook position is derived. [Playback](../architecture/playback.md#listening-positions) describes where it is saved.
- **No exports.** The standalone MP3 download and EPUB 3 export were removed; Cup's own reader is the only way to listen.

## Considered options

- **Progressive, player-controlled synthesis**, the earlier design. Play started synthesis of the current unit and requested missing units within a speech synthesis lookahead of about 60 seconds; seeking prioritized the destination unit; Pause stopped synthesis ahead; each player scheduled its own requests. A later refinement also synthesized the selected unit while paused, to cut startup delay. Dropped because the total duration stayed unknown, the timeline shifted as segments arrived, and three players kept their own scheduling logic.
- **Keep progressive synthesis and show progress from estimated durations.** Rejected: the estimate differs from encoded audio, so the timeline would shift as segments arrive.
- **A canonical audiobook with one assembled MP3 track and full-track synchronization cues**, with EPUB 3 Media Overlays and a standalone MP3 as derived exports. This was the first design. Dropped for independently available audio segments; the 250-millisecond seek tolerance it set for cues still guided the [segment join research](https://github.com/cup-audio/cup/blob/research/join-segment-mp3s/docs/research/join-segment-mp3s.md).
- **A fixed concurrency ceiling per conversion.** Rejected: the provider limit is shared by the whole Google project, which a per-conversion ceiling does not protect, and it would slow ordinary articles.

## Consequences

- Submitting a source URL spends allowance for the whole article before the user has seen its text, and regardless of how much is listened to.
- The conservative estimate blocks some documents that would have fit the available duration.
- Listening starts after the slowest segment rather than the first. With full parallelism this is roughly one segment's synthesis time for ordinary articles.
- Provider limits bound the burst. On 2026-10-11 the AI Studio dashboard showed Tier 3 limits for Gemini 3.8 Flash Lite TTS of 1,000 requests per minute, 1 million input tokens per minute, and no daily request limit, for the project displayed there. Requests reach Google through a key stored in AI Gateway, so that key's project limits apply; whether the displayed project owns the stored key was not verified.
