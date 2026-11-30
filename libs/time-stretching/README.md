# Time stretching

This library speeds narration audio up or down without changing its pitch, with Sonic compiled to WebAssembly from downloaded sources and called through a small [C bridge](native/sonic-bridge.c). [ADR 0023](../../docs/adr/0023-time-stretch-narration-audio-after-synthesis-with-sonic.md) records why narration is time-stretched after synthesis; [`time-stretching.ts`](src/time-stretching.ts) is the interface.

## Build the time stretcher

[`build-time-stretcher.sh`](scripts/build-time-stretcher.sh) builds `src/time-stretcher.wasm` by the same rules as the [MP3 encoder's build](../mp3-encoding/README.md#build-the-encoder). Only the library and the bridge are compiled: no command-line frontend, WAV file support or spectrogram, and no threads or filesystem in the module. The [security test](test/time-stretcher-security.test.ts) pins its import list.

## Bridge and wrapper rules

- The bridge and [`time-stretching.ts`](src/time-stretching.ts) share one fixed PCM buffer capacity per stretcher; change both in the same change. The bridge validates a raw handle before dereferencing it, and the wrapper never exposes adjacent WebAssembly memory if the bridge overruns its capacity.
- Sonic silently clamps values outside its supported ranges (`SONIC_MIN_*` and `SONIC_MAX_*` in `sonic.h`); the bridge and the wrapper reject them instead, so audio is never stretched by a factor other than the one asked for.
- The bridge sets Sonic's quality mode, as the `sonic -q` CLI flag does, which disables its speed-up heuristics. Output duration is the input duration divided by the speed factor.
- Sonic holds back the last two of its longest pitch periods (`SONIC_MIN_PITCH` in `sonic.h`; 738 samples at 24 kHz) until it is flushed, and its flush squeezes them and fades them into silence, which cut up to about 13 ms off a segment's end. The wrapper therefore pads each segment with silence covering two such periods of output, scaled by a speed-up, still flushes, and trims the output back to the segment's stretched length. Sonic removes whole pitch periods, so a stretched tail's content may still fall up to 15% short.
- The [tests](test/time-stretching.test.ts) check that pitch is kept by counting zero crossings of a 220 Hz tone (440 per second; a resampling speed-up would give 462), and locate content by 1 ms blocks that cross zero at least twice, which a 1,500 Hz tone does and a 220 Hz tone does not.
