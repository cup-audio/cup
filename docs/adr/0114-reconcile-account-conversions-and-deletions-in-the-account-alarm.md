# Reconcile account conversions and conversion deletions in the account alarm

The [account Durable Object](../../libs/accounts/src/durable-object/account-durable-object.ts) starts preparation and synthesis Workflows, writes to R2 through artifact writers, and deletes conversions ([ADR 0015](0015-fence-conversion-deletion-with-a-durable-marker-on-the-account-conversion-row.md)). Any of these can stop partway when the object is evicted, a Workflow or R2 call fails, or two requests interleave, and none of these platforms offers a transaction spanning the object's storage and the external call. The rules were introduced with the account lifecycle and the preparation Workflow, whole-document synthesis ([ADR 0008](0008-synthesize-the-whole-narration-document.md)), conversion deletion in [cup-audio/cup#138](https://github.com/cup-audio/cup/pull/138) and the faster deletion response in [cup-audio/cup#166](https://github.com/cup-audio/cup/pull/166) (CUP-48); this decision was recorded from code comments on 2026-11-23 ([ADR 0037](0037-ban-code-comments-and-ratchet-the-ones-left.md)). The [conversion grant](../../libs/conversion-grants/README.md#alarm-and-dispatch) follows the same rules for trial conversions.

## Decision

- **Persist intent, then call out.** Before any call out of the object (starting or restarting a Workflow, dispatching segments, writing to R2, deleting a conversion's data), the account commits the intent that makes the call owed: the pending conversion with its stable ID, the reservations, the deletion marker, the registered artifact writer. A request returns once the intent is committed and the alarm is armed.
- **The alarm finishes what is owed.** Each alarm pass re-arms the alarm before its first external call, so abrupt termination cannot lose intent, then retries everything still owed with the same stable identities. A step that cannot finish leaves its intent in place for the next pass; a step that throws fails the pass, which captures the error and lets the platform retry the alarm.
- **Every step is safe to repeat.** Workflow identities are deterministic, cleanup steps are idempotent, and a step that may already have happened (a Workflow created before its response was lost, a put that may still land) is resolved by looking, not by assuming.

The [accounts guide](../../libs/accounts/README.md#alarm-and-dispatch) lists the rules each step follows, and [conversion deletion](../architecture/conversion-deletion.md) the deletion invariants.

## Considered options

- **Complete the work inside the request.** Rejected: an eviction or failed call partway would leave work neither done nor recorded as owed, and conversion deletion would make the listener wait on every Workflow and R2 call.

## Consequences

- Every new account step that calls out of the Durable Object must leave persisted intent that the alarm can finish, and must be safe to repeat.
- A stuck step keeps the alarm armed indefinitely; the [stuck checks](../architecture/observability-operations.md#stuck-checks) report it rather than giving up.
