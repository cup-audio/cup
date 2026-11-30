# Keep each owner's duration allowance in a shared append-only ledger

Accounts and conversion grants both own a duration allowance of generated audio, reserve it for a narration document ([ADR 0008](0008-synthesize-the-whole-narration-document.md)), and charge each segment's encoded duration ([ADR 0003](0003-charge-for-accessible-generated-narration.md)). [cup-audio/cup#17](https://github.com/cup-audio/cup/pull/17) moved both owners onto one shared [duration ledger](../../libs/duration-ledger/README.md), [cup-audio/cup#20](https://github.com/cup-audio/cup/pull/20) projected its usage into the registry, and [cup-audio/cup#488](https://github.com/cup-audio/cup/pull/488) exposed its events to the operator. This decision was recorded from code comments on 2026-11-23 ([ADR 0037](0037-ban-code-comments-and-ratchet-the-ones-left.md)).

## Decision

- **Append-only events are the record; the balance is a cache.** An owner's allowance, reservations and encoded-duration charges are append-only ledger events, never updated or removed before the whole owner is erased. A balance row caches their sums so that checks stay cheap, and `inspectAccounting` verifies it against the events.
- **Only ledger operations change duration.** Owners never write allowance, reserved or spent duration as fields of their own records; the grant, for example, saves its record and conversions while every duration change goes through the ledger.
- **One definition, one copy per owner.** Both owners use the same tables and code, and each owner's Durable Object keeps its own copy, created by its own migrations; only the referenced conversion table differs.
- **Events keep their cause.** Segment events carry the conversion ID as their cause and keep it after the conversion is deleted; grant and adjustment events carry the welcome version or the operator's reason.

## Considered options

- **Mutable balance columns on each owner.** Rejected: a charge or release could not be traced back to its conversion, and a retried settlement could not be told apart from a new one.

## Consequences

- The event count is the ledger's revision, which orders [usage projections](0113-project-account-usage-into-the-registry-from-the-account.md).
- Operator inspection can trace every reservation and charge to its conversion, also after the conversion is deleted.
- Changing an owner's duration outside ledger operations leaves the cached balance and the events disagreeing.
