# Project account usage into the registry from the authoritative account

Operator account listings need every account's duration usage, but each account keeps its duration ledger in its own Durable Object, and listing accounts must not call every account. [cup-audio/cup#20](https://github.com/cup-audio/cup/pull/20) added a [usage projection](../GLOSSARY.md#usage-projection) that the registry keeps beside each identity mapping, and [cup-audio/cup#422](https://github.com/cup-audio/cup/pull/422) refined its alarm handling. This decision was recorded from code comments on 2026-11-23 ([ADR 0037](0037-ban-code-comments-and-ratchet-the-ones-left.md)). [Durable Object storage](../architecture/durable-object-storage.md#registry) describes the stored columns.

## Decision

- **The account is authoritative; the registry keeps a copy.** The projection is derived from the account's [duration ledger](0112-keep-each-owners-duration-allowance-in-a-shared-append-only-ledger.md) and carries its revision. The registry keeps the newest projection it received: an older revision is ignored, and a repeated delivery must match what was stored, so the copy never goes backwards. A projection version increases when a projected field changes meaning.
- **The account pushes until the registry confirms.** The account records the revision the registry last confirmed and pushes whenever the registry lacks the current one; its alarm retries until the registry confirms that or a later revision. The confirmed revision only moves forward, since confirmations can arrive out of order.
- **The registry pulls what it lacks.** It pulls usage for an active account whose projection it lacks, such as a new account, and its alarm backfills accounts that predate projections or whose first pull failed. A pull also confirms the usage at the account.

## Considered options

- **Call every account when listing.** Rejected: a listing would make one Durable Object call per account.

## Consequences

- Operator listings may briefly show older usage until a push or pull lands; the revision keeps them from going backwards.
- A registry outage delays projections but loses nothing: the account's alarm keeps retrying.
- [Accounts](../../libs/accounts/README.md#usage-projection) and [registry](../../libs/registry/README.md#usage-projections) list the scheduling rules.
