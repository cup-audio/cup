# Keep Durable Object storage readable across migrations and rollbacks

The account, conversion grant and registry Durable Objects each keep SQLite storage whose schema is generated with Drizzle ([migration generator](../../tooling/drizzle-migrations/README.md)). Stored rows outlive the code that wrote them, and a deploy can be rolled back to code from before a migration, which then keeps writing rows of the older shape into the migrated tables. These rules came from the account lifecycle work and from [cup-audio/cup#16](https://github.com/cup-audio/cup/pull/16), [#17](https://github.com/cup-audio/cup/pull/17), [#5](https://github.com/cup-audio/cup/pull/5), [#138](https://github.com/cup-audio/cup/pull/138) and [#422](https://github.com/cup-audio/cup/pull/422); this decision was recorded from code comments on 2026-11-23 ([ADR 0037](0037-ban-code-comments-and-ratchet-the-ones-left.md)). [Durable Object storage](../architecture/durable-object-storage.md) describes the schemas.

## Decision

- **Every migration is additive for the code before it.** A migration leaves rows written without its change readable, and the code after it reads such a row the way the migration backfilled the rows it found, because rolled-back code keeps writing them. A new column is therefore nullable or defaulted in the reader, not only in the schema.
- **Readers tolerate every stored shape.** Parsing a stored row or JSON value accepts the older shapes that may still exist, maps retired values to current ones, and restores the exact stored shape where a replay compares fingerprints. These reading shims stay for as long as rows of the older shape can exist.
- **Shared tables reach each store through its own migrations.** The duration ledger and rate-limit tables are shared definitions, but each store's schema re-exports them, so each store's migration history creates and changes its own copy.

The package guides list the shims each store keeps: [accounts](../../libs/accounts/README.md#reading-older-rows), [conversion grants](../../libs/conversion-grants/README.md#reading-older-rows) and [registry](../../libs/registry/README.md#reading-older-rows).

## Considered options

- **Forbid rollbacks across a migration.** Rejected: a rollback is the fastest recovery from a bad deploy, and the Workers platform does not tie a code version to a storage version.
- **Rewrite stored rows to the new shape and drop the old readers.** Rejected: rows written by rolled-back code would reintroduce the old shape after the rewrite.

## Consequences

- A migration that adds a column or a stored field must say how rows without it read, and come with a test that reads such a row.
- Removing a reading shim requires knowing that no row of its shape can remain, including rows written during a rollback.
