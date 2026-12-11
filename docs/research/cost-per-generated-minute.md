# What one generated minute of narration costs Cup

Researched on 2026-12-11 for [#587](https://github.com/cup-audio/cup/issues/587) on the map [#582](https://github.com/cup-audio/cup/issues/582). No paid API calls were made and no evals were run; usage figures come from the code and from an earlier research run's recorded provider counters.

## Answer

One generated minute, meaning one minute of stored, charged audio, costs Cup about **$0.035 at the Standard prices that take effect on 2027-01-01** (range **$0.022–$0.048**). At the prices in force until 2026-12-31 it is about **$0.018** (range $0.011–$0.025). Google doubles every Gemini 3.8 price on 2027-01-01, so a plan launched from now on should be priced on the 2027 figures.

Speech synthesis is about 85% of the cost. Narration content selection is most of the rest; Cloudflare hosting (Browser Rendering, Workers, Workflows, Durable Objects, R2) is below $0.001 per minute.

The map's example, €5 a month for 300 minutes, is about €0.017 per minute, below the central 2027 cost of about $10.50 for 300 fully used minutes. It is not above cost even at the 2026 prices, and app store commissions come on top.

## What a conversion calls

From the code on `main` at `abb0712`:

| Step | Provider and model | Where |
| --- | --- | --- |
| Source preparation: each source page loaded twice, without and with JavaScript, then a cover image fetched in its own session | Cloudflare Browser Rendering (`BROWSER` binding) | [prepare-source-material](../../libs/prepare-source-material/src/prepare-source-material.ts), [load-cover-image.ts](../../libs/prepare-source-material/src/load-cover-image.ts), [conversion architecture](../architecture/conversion.md) |
| Narration content selection: annotated source HTML in chunks of at most 24,000 characters or 200 elements, one tool call per chunk, reasoning effort low, at most 4,096 output tokens | Google AI Studio `gemini-3.8-flash` through Cloudflare AI Gateway | [gemini-completion.ts](../../libs/narration-source-analysis/src/gemini-completion.ts), [production-narration-content-selection.ts](../../libs/narration-source-analysis/src/production-narration-content-selection.ts), [narration-content-selection.ts](../../libs/narration-source-analysis/src/narration-content-selection.ts) |
| Narration language detection: once per conversion, title plus at most 8,000 characters of text, reasoning effort low, at most 1,024 output tokens | Google AI Studio `gemini-3.8-flash` through AI Gateway | [production-narration-language-detection.ts](../../libs/narration-source-analysis/src/production-narration-language-detection.ts), [narration-language-detection.ts](../../libs/narration-source-analysis/src/narration-language-detection.ts) |
| Speech synthesis: one request per synchronization unit (at most 2,000 characters), speech policy 6 | Google AI Studio `gemini-3.8-flash-lite-tts`, voice Charon, through AI Gateway's Interactions API | [speech-synthesis-config.ts](../../libs/audiobook-production/src/speech-synthesis-config.ts), [synthesize-gemini-audio.ts](../../libs/audiobook-production/src/synthesize-gemini-audio.ts) |
| Time-stretch ×1.05 with Sonic, MP3 encoding at 128 kbps, both in the Worker | Workers CPU | [produce-audio-segment.ts](../../libs/audiobook-production/src/produce-audio-segment.ts), [audio-format.ts](../../libs/audiobook-production/src/audio-format.ts) |
| Orchestration: one preparation workflow per conversion, one segment workflow per synchronization unit | Cloudflare Workflows | [wrangler.jsonc](../../apps/cloudflare-worker/wrangler.jsonc), [run-audio-segment-workflow.ts](../../libs/create-audiobook-from-url-workflow/src/run-audio-segment-workflow.ts) |
| Owners, duration ledger, registry | Durable Objects (SQLite) | [wrangler.jsonc](../../apps/cloudflare-worker/wrangler.jsonc) |
| Manifest, narration source material, one MP3 per segment | R2 Standard | [r2-storage.md](../architecture/r2-storage.md) |

ElevenLabs `eleven_v3` remains a known speech configuration but is not the deployment's `SPEECH_CONFIG`; it is priced below only for comparison. Requests reach Google with a key stored in AI Gateway ([ADR 0008](../adr/0008-synthesize-the-whole-narration-document.md)), so Google bills Cup directly and AI Gateway's Unified Billing fee does not apply.

## Prices

| Item | Price through 2026-12-31 | Price from 2027-01-01 | Source, date |
| --- | --- | --- | --- |
| `gemini-3.8-flash-lite-tts` text input, Standard | $0.50 / 1M tokens | $1.00 / 1M tokens | [AI Studio pricing](https://aistudio.google.com/docs/pricing), no date on page, fetched 2026-12-11 |
| `gemini-3.8-flash-lite-tts` audio output, Standard | $6.00 / 1M tokens | $12.00 / 1M tokens | same |
| `gemini-3.8-flash-lite-tts` Batch or Flex | in $0.25, out $3.00 / 1M | in $0.50, out $6.00 / 1M | same |
| `gemini-3.8-flash` input, Standard | $0.75 / 1M tokens | $1.50 / 1M tokens | same |
| `gemini-3.8-flash` output including thinking, Standard | $3.75 / 1M tokens | $7.50 / 1M tokens | same |
| Audio token rate | 32 tokens per second, stated for audio input only | | [AI Studio tokens](https://aistudio.google.com/docs/tokens), no date on page, fetched 2026-12-11 |
| ElevenLabs v3 | $0.08 / 1,000 characters | | [ElevenLabs API pricing](https://elevenlabs.io/pricing/api), no date on page, fetched 2026-12-11 |
| Browser Rendering | 10 browser-hours a month included, then $0.09 / hour | | [Browser Rendering pricing](https://developers.cloudflare.com/browser-rendering/pricing/), modified 2026-11-20 |
| Workers Paid | $5 / month; 10M requests then $0.30 / M; 30M CPU ms then $0.02 / M | | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), 2026-12-08 |
| Workflows | as Workers, plus 500k steps then $0.80 / 100k; 1 GB-month then $0.20 / GB-month | | [Workflows pricing](https://developers.cloudflare.com/workflows/reference/pricing/), 2026-12-08 |
| Durable Objects | 1M requests then $0.15 / M; 400k GB-s then $12.50 / M GB-s; 50M rows written then $1.00 / M | | [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), 2026-11-13 |
| R2 Standard | $0.0185 / GB-month (10 GB free); Class A $4.50 / M; Class B $0.36 / M; no egress fee | | [R2 pricing](https://developers.cloudflare.com/r2/pricing/), 2026-12-08 |
| AI Gateway | core features free | | [AI Gateway pricing](https://developers.cloudflare.com/ai-gateway/reference/pricing/), 2026-11-02 |

The Google pages moved from `ai.google.dev/gemini-api/docs/*` to `aistudio.google.com/docs/*`; both are Google's own.

## Assumptions

- **A generated minute is a minute of stored audio**, the unit the duration ledger charges ([ADR 0003](../adr/0003-charge-for-accessible-generated-narration.md)). Speech policy 6 time-stretches provider audio by ×1.05 ([ADR 0023](../adr/0023-time-stretch-narration-audio-after-synthesis-with-sonic.md)), so one stored minute needs 63 seconds of provider audio.
- **Characters per minute.** The ticket's brief named ADR 0003's 80 ms per character, but [ADR 0022](../adr/0022-reserve-70-milliseconds-of-audio-per-narration-text-character.md) replaced it with a 70 ms reservation and measured about 62 ms per character at today's pace. This research uses 62 ms, about 970 narration characters per minute (80 ms would give 750). Gemini TTS bills audio output per second of audio, so this choice moves only the text-priced items: content selection, language detection, and the ElevenLabs comparison.
- **Audio output tokens per second.** Google states no rate for generated audio. The [Gemini 3.8 TTS comparison](https://github.com/cup-audio/cup/blob/research/gemini-3.8-tts-comparison/docs/research/gemini-3.8-tts-comparison.md) recorded provider counters on 2026-09-30: Flash-Lite returned 8,360 audio output tokens and 2,127 input tokens (832 text, 1,295 labelled audio) for 217.6 s of audio from 3,504 characters, that is **38.4 output tokens** and 9.8 input tokens per second. That run's write-up used Google's then-published 25 tokens per second; today's tokens page says 32 for audio input. The central figure uses the measured 38.4, the low figure 25. All input tokens are charged at the text rate.
- **Content-selection input** is the annotated source HTML. Across the seven eval cases ([cases](../../libs/narration-source-analysis/test/evals/cases/)) the source HTML is 2.2 to 13.3 times the narrated characters (blogs about 2–4, Wikipedia 8–13). At about 3.5 HTML characters per token, plus a system prompt of about 600 tokens per chunk, that is about 700 to 4,000 input tokens per minute, about 1,500 central. Output, IDs plus low-effort reasoning, is assumed at 150 to 800 tokens per minute, 300 central. No live usage record was consulted; grant outcomes store content-selection provider usage and would firm this up.
- **Language detection** costs at most about $0.003 per conversion at 2026 prices ($0.006 from 2027), spread over the conversion's minutes: a 10-minute article (about 10,000 characters) carries $0.0003 per minute, a 3-minute one $0.001.
- **Browser Rendering** is assumed at 20 to 90 browser-seconds per conversion over three sessions, $0.0005 to $0.0023 per conversion beyond the free 10 hours.
- **Workers, Workflows, Durable Objects, R2**: about 2 to 3 segments per minute, each a workflow of a few steps; 1 to 3 CPU-seconds per minute for stretching and encoding; about 1 MB of MP3 per minute at 128 kbps. That is under $0.0005 per minute, and R2 storage adds about $0.00002 per stored minute per month for as long as the audio is kept. Fixed monthly costs (Workers Paid $5, Supabase, Resend, Sentry, store and developer accounts) are not per-minute and are left out.
- **Retries.** A transient failure retried inside a step, or a workflow step retry (AI steps allow 2), may be billed again. The high case adds 10% to synthesis and uses the 2.2–13.3 ratio's upper end. Failed segments release their reservation, so Cup pays for audio it never charges.
- Standard tier only. The code sends ordinary synchronous requests; Batch or Flex would halve the Gemini prices but do not fit on-demand synthesis.

## Cost per generated minute

| Item | 2026 prices, low / central / high | 2027 prices, low / central / high |
| --- | --- | --- |
| Speech synthesis, audio output (1,575 / 2,420 / 2,420 tokens) | $0.0095 / $0.0145 / $0.0160 | $0.0189 / $0.0290 / $0.0320 |
| Speech synthesis, input (about 620 tokens) | $0.0003 | $0.0006 |
| Narration content selection | $0.0011 / $0.0023 / $0.0060 | $0.0022 / $0.0045 / $0.0120 |
| Narration language detection | $0.0003 / $0.0003 / $0.0010 | $0.0006 / $0.0006 / $0.0020 |
| Browser Rendering | $0.0001 / $0.0001 / $0.0008 | same |
| Workers, Workflows, Durable Objects, R2 | $0.0002 / $0.0003 / $0.0005 | same |
| **Total** | **$0.011 / $0.018 / $0.025** | **$0.022 / $0.035 / $0.048** |

For comparison, ElevenLabs `eleven_v3` at $0.08 per 1,000 characters would be about $0.068 per minute for speech alone, using the 14.2 characters per second its comparison run measured.

### What this means for a plan

| Plan minutes | Central cost at 2027 prices | Range |
| --- | --- | --- |
| 30 welcome minutes | $1.05 | $0.66–$1.44 |
| 300 | $10.50 | $6.60–$14.40 |
| 600 | $21.00 | $13.20–$28.80 |

These assume every allowance minute is used; unused minutes cost nothing to produce. Store commissions (Apple and Google take 15% or 30% of in-app subscriptions) and VAT reduce what Cup receives from a plan price and are not covered here.

## Open points

- Google does not publish an output token rate for generated audio; the 38.4 tokens per second comes from one 12-request run in September 2026. Google's billing export or the AI Studio usage page for a known month would confirm it.
- Content-selection usage is estimated from HTML size, not measured. Grant outcomes already record it; reading a few of them would narrow the 2.2–13.3 ratio to Cup's actual sources.
- Whether Google bills failed or blocked synthesis requests was not established.
