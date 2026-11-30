# Coordinate account deletion from the registry, apart from the account being erased

Account deletion removes the account's data, its Supabase identity and its routes, and sends notices by email. Account erasure deletes the account Durable Object's own rows, so the account cannot own work that must outlive its erasure, such as deleting the identity, removing the identity mapping or sending the completion notice. The account lifecycle work introduced the registry's deletion coordinator and the account's lifecycle outbox, and [cup-audio/cup#37](https://github.com/cup-audio/cup/pull/37) and [cup-audio/cup#45](https://github.com/cup-audio/cup/pull/45) moved its Resend and Supabase calls into providers. This decision was recorded from code comments on 2026-11-23 ([ADR 0037](0037-ban-code-comments-and-ratchet-the-ones-left.md)). [Account deletion](../architecture/account-deletion.md) describes the flow.

## Decision

- **The registry owns the deletion.** The registry's [deletion coordinator](../../libs/registry/src/account-deletion/deletion-coordinator.ts) stores each deletion attempt and owns its cleanup and notification intent independently of the account being erased, and its durable alarm drives every retry.
- **The account delivers through an outbox.** The account's [lifecycle](../../libs/accounts/src/storage/account-lifecycle.ts) makes its local transitions atomically together with the intent to deliver them; delivery to the registry is a persisted, replayable outbox.
- **Identity deletion and storage cleanup retry independently.** An identity-provider outage must not block Cup storage cleanup, and the identity mapping is removed only after both succeed.

## Considered options

- **Let the account object coordinate its own deletion.** Rejected: erasure deletes the rows that would hold the remaining intent, so the identity deletion and completion notice could be lost.

## Consequences

- Stored deletion attempts in the account never reach `erased`, because erasure deletes their rows; the registry's attempt is the record of completion.
- The coordinator awaits account and provider calls with its input gate open, so it continues from the stored job, not its in-memory copy, and a restore accepted meanwhile supersedes a failed attempt.
