# Audiobook production

This library synthesizes, time-stretches and encodes audio segments, and stores audiobook manifests, cover images, source material and segments in R2. [R2 storage](../../docs/architecture/r2-storage.md) describes the stored objects and [conversion](../../docs/architecture/conversion.md) the flow around them.

## Audio segments

- A segment's byte length is derived from its settled duration ([ADR 0087](../../docs/adr/0087-derive-segment-byte-lengths-from-fixed-size-mp3-frames.md)), so [`audio-format.ts`](src/audio-format.ts) admits only one frame shape.
- LAME's encoder delay and its flush add two frames to every encoded segment, stretched or not ([produce audio segment test](test/produce-audio-segment.test.ts)).
- [Segment metadata](src/audio-segment-storage.ts) is bounded by R2's 8,192-byte object metadata limit (<https://developers.cloudflare.com/r2/platform/limits/>). The narration text is stored as JSON, which keeps the exact input while making line breaks safe for header transport.
- A segment records the manifest's narration language even when synthesis left it out of the request as unspeakable, and reuse compares the language even when it is absent, so a segment synthesized in a narration language is never reused for a conversion without one.

## Speech policies

A conversion synthesizes with the speech configuration its manifest records ([ADR 0088](../../docs/adr/0088-derive-synthesis-from-the-speech-policy-a-stored-manifest-records.md)). The policies in [speech synthesis configuration](src/speech-synthesis-config.ts):

- Policy 3 (Gemini 3.1) sends no narration language and wraps the text in a transcript instruction. Gemini 3.8 reads input verbatim, so only this legacy configuration keeps the workaround (<https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash-lite-tts#migration-guide>).
- Policy 4 sends no narration language. A manifest from before `speechConfig` was recorded reads as policy 4 ([store audiobook](src/store-audiobook.ts)).
- Policy 5 sends the narration language when the model can speak it, and stores the provider audio unstretched.
- Policy 6 sends what policy 5 sends and time-stretches the provider audio by `POLICY_6_SPEED_FACTOR` before encoding.
- Policy 7 was overlap and cut, withdrawn the day it was deployed ([ADR 0028](../../docs/adr/0028-withdraw-overlap-and-cut.md)). Its audiobooks keep loading, and a resumed policy 7 conversion synthesizes as policy 6, which is what policy 7 fell back to whenever a cut check failed. The optional `continuesNarrationBlock` unit field exists only to read its manifests.

`SPEECH_CONFIG` selects the provider for new conversions; switching it means changing that assignment and redeploying. The ElevenLabs configuration uses the voice Lawrence, "Bright and Informative" (`ktkP7Nsj67dw2zcplQYt`), and its PCM endpoint answers `audio/pcm` or `application/octet-stream`, not an MP3 container ([ElevenLabs synthesis](src/synthesize-elevenlabs-audio.ts)).

## Narration language speakability

Gemini accepts a well-formed tag for a language its speech model does not list, so Cup checks speakability itself ([narration language speakability](src/narration-language-speakability.ts)):

- A speech configuration's model speaks the narration language, cannot speak it, or ignores it altogether, as ElevenLabs does. An unspeakable narration language stays the audiobook's narration language and is left out of the request.
- A Gemini model without registered languages throws, so a model change cannot silently make every language unspeakable; changing the model means registering its languages.
- The [Gemini request](src/synthesize-gemini-audio.ts) gives the text an unspoken style naming the language without its region ("German" for `de-AT`). The style, not the language parameter alone, makes a names-only segment such as a byline sound like the narration language ([cup-audio/cup#193](https://github.com/cup-audio/cup/issues/193)).

The registered languages are canonical BCP 47 language subtags; Google lists them by name only (<https://ai.google.dev/gemini-api/docs/speech-generation#languages>, read on 2026-11-09), so re-reading the list means mapping names to subtags by hand. Several names share a subtag, and `Intl` canonicalizes some individual languages to their macrolanguage. The mapping for Gemini 3.8 Flash-Lite TTS:

`ace` Acehnese (Arab script); `af` Afrikaans; `ak` Akan; `am` Amharic; `hy` Armenian; `as` Assamese; `awa` Awadhi; `ban` Balinese; `bn` Bangla; `bjn` Banjar (Latn script); `eu` Basque; `be` Belarusian; `bho` Bhojpuri; `bs` Bosnian; `bug` Buginese; `bg` Bulgarian; `yue` Cantonese; `ca` Catalan; `ceb` Cebuano; `ckb` Central Kurdish; `hne` Chhattisgarhi; `zh` Chinese (Hans and Hant script); `hr` Croatian; `cs` Czech; `da` Danish; `nl` Dutch; `arz` Egyptian Arabic; `en` English; `et` Estonian; `fil` Filipino; `fr` French; `gl` Galician; `lg` Ganda; `ka` Georgian; `de` German; `el` Greek; `gu` Gujarati; `ht` Haitian Creole; `mn` Halh Mongolian; `ha` Hausa; `he` Hebrew; `hi` Hindi; `hu` Hungarian; `is` Icelandic; `ilo` Iloko; `id` Indonesian; `fa` Iranian Persian and Persian (Afghanistan); `it` Italian; `ja` Japanese; `jv` Javanese; `kam` Kamba; `kn` Kannada; `ks` Kashmiri (Arab and Deva script); `kk` Kazakh; `km` Khmer; `ki` Kikuyu; `rw` Kinyarwanda; `kg` Kongo; `ko` Korean; `ky` Kyrgyz; `lo` Lao; `ln` Lingala; `mk` Macedonian; `mag` Magahi; `mai` Maithili; `ml` Malayalam; `mt` Maltese; `mni` Manipuri; `mr` Marathi; `min` Minangkabau (Arab script); `lus` Mizo; `ne` Nepali (individual language); `fuv` Nigerian Fulfulde; `az` North Azerbaijani; `nso` Northern Sotho; `uz` Northern Uzbek; `nb` Norwegian Bokmål; `nn` Norwegian Nynorsk; `ny` Nyanja; `or` Odia (individual language); `pl` Polish; `pt` Portuguese; `pa` Punjabi; `ro` Romanian; `ru` Russian; `sat` Santali; `sr` Serbian; `si` Sinhala; `sk` Slovak; `azb` South Azerbaijani; `pbt` Southern Pashto; `es` Spanish; `ar` Standard Arabic (Arab and Latn script); `lv` Standard Latvian; `ms` Standard Malay; `ta` Tamil; `te` Telugu; `tr` Turkish; `vi` Vietnamese.
