# Durable Object database migrations

All Cup application SQLite access uses Drizzle's Durable Object driver. Edit the table definitions, generate migrations, and validate them before changing the Worker. See [storage ownership](../../docs/architecture/README.md#storage-ownership) for the responsibilities of each object.

## Schemas and migration baselines

| Store            | Schema                                             | Migrations                         |
| ---------------- | -------------------------------------------------- | ---------------------------------- |
| Conversion grant | [Grant schema](src/storage/grant-sqlite-schema.ts) | [Grant migrations](drizzle/grant/) |

The [rate-limit schema](src/storage/rate-limit-schema.ts) re-exports the [shared rate-limit table](../rolling-limits/src/rate-limit-schema.ts), which records conversion start attempts for the rolling start limit.

Account schemas and migrations live in [accounts](../accounts/README.md); grant inventory, conversion ownership, and registry migrations live in [registry](../registry/README.md). Application reads, writes, and synchronous database transactions use Drizzle. Durable Object alarms and transactions spanning asynchronous trial operations continue to use the Cloudflare storage API.

Fresh databases use these baselines directly. Existing production trial stores use a one-time [legacy transition](src/storage/legacy-grant-migrations.ts) from handwritten grant schema version 5. The shared registry handles its own transition from legacy registry schema version 3. It preserves grant IDs, configured allowances, credentials, session signing keys, expiry, revocation, provisioning request IDs, labels, and inventory. It discards conversions, segment usage, start attempts, and conversion ownership routes; each grant regains its full configured allowance. Existing trial links and sessions remain valid under their existing expiry and revocation rules, but old audiobook links become unavailable. This retention boundary was deliberate: it avoided carrying historical conversion and usage data into the Drizzle baseline, at the cost of old audiobook links and the free replay duration accounting had preserved for them; [duration accounting](../../docs/adr/0003-charge-for-accessible-generated-narration.md) applies to conversions created after the transition.

The transition runs lazily before each object's first request or alarm, inside the same SQLite transaction as baseline creation and the Drizzle journal write. Failure rolls back that object's entire transition. Grant and registry transitions can run in either order; both advance snapshot revisions and reset projected usage, and grants schedule reconciliation when their snapshot is unconfirmed. Once migrated, subsequent starts and migration replays preserve new conversions and usage. Unsupported legacy versions or mixed migration histories fail without resetting data.

This transition does not delete R2 artifacts or terminate Cloudflare Workflow instances. Old conversion IDs no longer resolve through the registry, and grant operations requiring their discarded conversion records fail. Before rollout, finish or terminate old running workflows to avoid continuing provider work against discarded conversions. Retained R2 files may be cleaned up separately. Do not reset the Durable Object namespaces: they contain the grant credentials being preserved. Rolling back to the handwritten-migration Worker after this transition is unsupported.

## Alarm and dispatch

The [grant object](src/durable-object/conversion-grant-durable-object.ts) persists intent and lets its alarm finish the work, as the [account does](../accounts/README.md#alarm-and-dispatch) ([ADR 0114](../../docs/adr/0114-reconcile-account-conversions-and-deletions-in-the-account-alarm.md)):

- A start attempt is recorded for the rate limit before grant state is checked, so starts on closed grants count too.
- Segment dispatch runs in the same `blockConcurrencyWhile` gate with the failure carried out of it, and the alarm completes a dispatch that fails partway; a failed preparation dispatch is logged and retried by the alarm.
- A preparation whose dispatch never arrived has no instance, which is expected and not logged. While the platform's answer is ambiguous, the stable identity stays reserved ([ADR 0101](../../docs/adr/0101-reconcile-reserved-segment-workflows-from-the-owners-alarm-and-never-release-on-an-ambiguous-result.md)).
- Recording an outcome must not fail a settlement that already happened, and the registry snapshot is derived, so publishing it is safe to retry indefinitely.
- Reserved work may finish after the grant expires or is revoked, so a grant can always resume it.
- An alarm pass that throws fails, captures the error and lets the platform retry; only the stuck-conversion check reads `nowMs`.

## Reading older rows

Rows written before a migration, or by rolled-back code after it, stay readable ([ADR 0111](../../docs/adr/0111-keep-durable-object-storage-readable-across-migrations-and-rollbacks.md)):

- A conversion row without a stage start, written by code from before migration 0005, reads the way that migration backfilled the rows it found ([grant storage](src/storage/grant-sqlite.ts)).
- Optional outcome fields such as `hasCoverImage` are recorded only when present, and parsing a stored outcome restores its exact shape, so a replayed settlement compares equal with an outcome stored before the field existed ([grant model](src/domain/grant-model.ts)).
- Migration [`0002_shared_rate_events`](drizzle/grant/0002_shared_rate_events.sql) moved existing start attempts into the shared rate-limit table under the bucket and 60-second window of `START_RATE_BUCKET` and `START_RATE_WINDOW_MS` in the [grant Durable Object](src/durable-object/conversion-grant-durable-object.ts), so recent attempts kept counting; changing either constant must account for that.

## Change a schema

From a configured repository checkout with dependencies installed:

1. Edit the appropriate schema, including database constraints and indexes. SQLite text enums provide TypeScript types; add a `check` when the database must reject unsupported values.
2. Run the generator from the repository root:

   ```sh
   pnpm --filter @cup/conversion-grants migrations:generate --name describe_change
   ```

3. Review the generated SQL, snapshots, and journals under `drizzle/`, along with the generated Worker bundles under `src/migrations/`. Keep all of them in the same change. After a baseline has been deployed, add migrations instead of rewriting applied history.
   For renames or changes that must move existing rows, pass `--custom`, write the data-preserving SQL yourself, and test it against data written by the previous migrations; see [account migrations](../accounts/README.md#database-migrations).

4. Run validation:

   ```sh
   pnpm --filter @cup/conversion-grants test
   pnpm gate:review
   ```

If a rebase leaves two branches' migrations with the same number, follow [Renumber a migration after a rebase](../accounts/README.md#renumber-a-migration-after-a-rebase) with `@cup/conversion-grants`.

The [generator](../../tooling/drizzle-migrations/README.md) bundles the SQL and journals for the Worker. The [migration entry point](src/storage/legacy-grant-migrations.ts) uses Drizzle's migrator and its `__drizzle_migrations` journal. Each Durable Object blocks incoming work until its migrations finish. Snapshot versions in grant RPC responses remain separate from the migration journal.

Tests check schema-to-snapshot agreement, bundle-to-SQL agreement, and that the migrations produce the current schema. The [duration ledger adoption](drizzle/grant/0003_adopt_duration_ledger.sql) turns each deployed grant's configured allowance into a ledger grant event and each segment usage row into a reservation with its settlement or release, so allowance, reserved, and spent duration are unchanged. Integration tests and frozen production-schema fixtures in [registry](../registry/README.md) cover grant preservation, accounting, allowance reset, old ownership removal, transactional rollback, and preservation of conversions created after the transition. An unchanged schema produces no new migration when you rerun the generator.
