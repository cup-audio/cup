# Derive synthesis from the speech configuration a stored manifest records

A conversion keeps synthesizing segments long after it was prepared, through retries and resumed runs, and a retry reuses a segment already stored at its key. Meanwhile the speech policy changed several times: the narration language arrived with policy 5 ([cup-audio/cup#220](https://github.com/cup-audio/cup/pull/220)), the Sonic time-stretch with policy 6 ([cup-audio/cup#281](https://github.com/cup-audio/cup/pull/281), [ADR 0023](0023-time-stretch-narration-audio-after-synthesis-with-sonic.md)), and overlap and cut came and went as policy 7 ([cup-audio/cup#352](https://github.com/cup-audio/cup/pull/352), [ADR 0028](0028-withdraw-overlap-and-cut.md)). This decision was recorded from code comments on 2026-11-23 ([ADR 0037](0037-ban-code-comments-and-ratchet-the-ones-left.md)).

## Decision

- **The stored speech configuration decides synthesis.** A conversion synthesizes every segment with the model, voice and speech policy its manifest records, never the current deployment default (`SPEECH_CONFIG` in [speech synthesis configuration](../../libs/audiobook-production/src/speech-synthesis-config.ts)). A stored segment's synthesis identity is likewise read from its own metadata, and a stored segment is reused only when its synthesis metadata matches: the speech configuration field by field, and the narration language.
- **The narration pace is keyed by policy.** `getSpeedFactor` derives the pace from the provider and policy version rather than from a configuration field or the current default, so a stored manifest or segment needs no further metadata to tell its pace, and policy 6 manifests keep their pace after a later policy becomes the deployment configuration.
- **Every policy a stored manifest may record stays in the code.** [Audiobook production](../../libs/audiobook-production/README.md#speech-policies) lists what each one sends.

## Considered options

- **Synthesize remaining segments with the current default.** Rejected: one audiobook would mix voices, paces and language handling, and stored segments could no longer be matched to the configuration that produced them.
- **Record the pace as its own manifest field.** Not chosen: manifests written before the field existed would need a migration, while the policy version already identifies the pace.

## Consequences

- Retiring a speech policy's code requires that no stored manifest or segment records it any more.
- A new speech policy that changes the pace extends `getSpeedFactor` by policy, never by the current deployment configuration; the [speech configuration test](../../libs/audiobook-production/test/speech-synthesis-config.test.ts) spells policy 6 out rather than taking it from `GEMINI_SPEECH_CONFIG`.
