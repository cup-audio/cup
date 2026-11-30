# Charge for accessible generated narration

Cup measures usage as generated audio duration, the common unit for account allowances, trial allowances and future paid plans. It replaced conversion-count allowances because conversions vary widely in size. Duration is deducted for audio the listener can access, whether or not they play it; provider failures and automatic retries add no charge. The policy was decided in 2026 and adapted when synthesis moved to the whole narration document ([ADR 0008](0008-synthesize-the-whole-narration-document.md)).

## Decision

- **Generated audio duration is the charging authority.** It is measured in milliseconds from the completed encoded audio of each audio segment. A stored segment is billable only once the listener can access it.
- **Reserve before synthesis, settle per segment.** Synthesis first reserves its estimated duration from the available allowance, so concurrent requests cannot spend the same allowance. The estimate rate is in [ADR 0022](0022-reserve-70-milliseconds-of-audio-per-narration-text-character.md). Each segment settles against its actual duration when it is produced. A request whose full estimate cannot be reserved is refused; Cup never reserves only the remaining balance for a request it knows is too large, and never splits narration to fit a balance.
- **Overruns are capped, and balances never go negative.** When settled segments exceed what remains, they are still delivered, the deduction is capped at the unspent allowance, and Cup absorbs the excess, including estimation overruns across concurrent segments. Zero available duration blocks further synthesis.
- **Show only the available duration.** Listeners see the exact available duration in minutes and seconds, after active reservations are subtracted. There is no separate reserved figure.
- **Reuse is free; new audio is charged.** Replaying or fetching existing audio, refreshing and retrying requests consume nothing again. Explicit re-synthesis is charged when its new audio becomes accessible.
- **Allowances.** A new signed-in account gets 30 minutes once. A trial grant defaults to 120 minutes shared by every user and conversion it authorizes, configurable per grant. Trial conversions consume no account allowance.
- **Expiry and revocation stop new reservations only.** Already reserved synthesis finishes and settles normally.
- **No automated refunds.** Temporary playback outages are fixed by restoring access, not by refunds. Permanent audio loss caused by Cup is refunded or replaced manually, and deleting a user refunds nothing.
- **Cup absorbs the cost of source preparation and narration content selection.** These steps consume no allowance; operational limits constrain repeated attempts.

## Considered options

- **Conversion-count allowances**, the policy before this one: a failed conversion restored its slot. Dropped: conversions vary in size, and accessible audio has value even when the whole audiobook never becomes ready.
- **A fixed backend cap on concurrent segment generation.** Rejected: every request already needs a reservation from the shared balance, which bounds spending.
- **Charging only for audio that is listened to**, through progressive, player-controlled synthesis with a bounded lookahead, where Pause stopped further synthesis and a cancellation control was planned. Dropped in favour of whole-document synthesis; [ADR 0008](0008-synthesize-the-whole-narration-document.md) explains why.

## Consequences

- A conversion can consume allowance even when the whole audiobook never becomes ready, because settled segments stay stored and charged.
- Conservative estimates block some requests that would have fit, and leave occasional allowance unused; the measured actual duration still decides the charge.
- Subscriptions, purchasing credits and payment processing are not decided.
