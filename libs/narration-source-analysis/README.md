# Narration source analysis

This library asks a model about the narration source material: [narration content selection](src/narration-content-selection.ts) ([ADR 0002](../../docs/adr/0002-use-gemini-for-narration-content-selection.md)) and [narration language detection](src/narration-language-detection.ts). The [evals](test/evals/README.md) measure both.

## Model calls

Both go through one [completion](src/completion.ts): one forced tool call per request, made by the [Gemini completion](src/gemini-completion.ts) through AI Gateway.

- Requests carry no sampling parameters such as `temperature`, because Gemini rejects them on upcoming models; the [content selection test](test/narration-content-selection.test.ts) fails if `temperature` comes back.
- The Cloudflare token travels only as `cf-aig-authorization`; the gateway supplies the stored Google credential, so the Cloudflare token never reaches Google.
- Both production callers use reasoning effort `low`; `gemini-3.8-flash` rejects `minimal` with HTTP 400.
- OpenAI-compatible completion tokens already include reasoning tokens, so usage never adds them twice.

## Narration language detection

[Conversion](../../docs/architecture/conversion.md#narration-language) describes detection, its fallbacks and the German and English region rules. Beyond that:

- The declared language is `<html lang>`, else `og:locale` with its underscore converted to BCP 47 first.
- BCP 47 admits 5–8 letter language subtags, so a name such as "German" parses as the tag `german`. Only a 2–3 letter subtag that `Intl` can name counts as a language, and the ISO 639 special codes (`und`, `mul`, `mis`, `zxx`) name none.
- A language gets a region preference only with evidence that its regional variants sound wrong. A preferred narration language is only a language and a region, so a fallback to the declared language drops its script, variants and extensions.
- Whether the speech model can speak the result is [audiobook production's](../audiobook-production/README.md#narration-language-speakability) concern.

[Source element selection](src/source-element-selection.ts) reads `<template>` content the way [source preparation](../prepare-source-material/README.md#source-pages) does.
