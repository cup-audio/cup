# MP3 encoding

This library encodes narration PCM to MP3 with LAME, compiled to WebAssembly from downloaded sources and called through a small [C bridge](native/lame-bridge.c). [`encodePcmAsMp3`](src/mp3-encoding.ts) is its interface.

## Build the encoder

[`build-encoder.sh`](scripts/build-encoder.sh) builds `src/mp3-encoder.wasm`. The [time stretcher's build](../time-stretching/README.md#build-the-time-stretcher) follows the same rules:

- **Reproducible or nothing.** Every external input is pinned by content (source archive checksum, Emscripten image digest), never by a mutable version or tag, and the output is pinned too, so toolchain or build-environment drift fails the build. The module is the only repository write, and only when it is byte-for-byte the pinned output. Updating LAME or the toolchain means updating the input and output checksums together.
- **Nothing escapes before every check passes.** The script aborts on a failed command or unset variable, keeps downloads and build output in the directory `mktemp` returned (the only recursive cleanup target), and verifies the archive before `tar` parses it.
- **The build container treats the downloaded code as untrusted.** Sources are downloaded on the host so the container can run without network access, and its `docker run` flags take away capabilities, privilege escalation, a writable image, host devices, setuid and root; it gets no Docker socket, credentials, host environment or repository root, and only the temporary build directory is writable. An anonymous Emscripten cache volume lets LTO generate its assets without a host mount. `--platform` fixes architecture-dependent output.
- **Only the surface the bridge needs.** Frontends, decoding, analyzer hooks, GUI integration and stdio are excluded, and a `pkg-config` shim answers the configure version probe but rejects dependency lookups. The module is initialization-only, with no command entry point, optimized and stripped; the [security test](test/mp3-encoder-security.test.ts) pins its import list.

## Bridge rules

- The bridge's buffer capacities must equal those in [`mp3-encoding.ts`](src/mp3-encoding.ts); change both in the same change. The output buffer is LAME's documented sufficient size, 1.25 × samples + 7,200 bytes.
- JavaScript passes raw numeric handles, so the bridge validates a handle before dereferencing it, and it never exposes adjacent WebAssembly memory even if LAME overruns its output-size contract.
- LAME's encoder delay and flush add two frames to every encoded segment; the [segment byte length](../audiobook-production/README.md#audio-segments) accounts for them.
