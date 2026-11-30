# Registry

Registry account provisioning and deletion need the Supabase and Resend settings its [providers](src/providers/) declare. Provisioning always checks the provider identity before activation; integration tests supply a local identity provider. Deletion notice tests send to a [Resend stub](../../qa/resend-stub/src/resend-stub.ts) started per test, and a [holding `ACCOUNTS` double](test/holding-accounts.ts) pins calls that land on the coordinator while it awaits an account. The [stuck-conversion tests](test/stuck-conversions.test.ts) run Sentry-wrapped account and grant test objects against a [Sentry stub](../../qa/sentry-stub/README.md) started for the file.

This library owns the singleton `RegistryDurableObject`: provider identity mapping, account provisioning, grant inventory, grant and account usage projections, conversion ownership, ingress rate limits, and durable account deletion coordination and notifications. Account and grant objects keep their owner-specific conversion state and accounting. Integration tests here exercise all three Durable Object classes together.

The shared `REGISTRY` binding resolves the existing singleton name `registry`. [Conversion ownership](../../docs/architecture/durable-object-storage.md#registry) lives in `conversion_owners`. The undeployed unified baseline contains no `conversion_grants` table or compatibility lookup; the legacy table is dropped during the transition.

## Preserve deployed storage

The account registry was never deployed. Its coordination tables are folded into the existing grant registry's database. The [Worker configuration](../../apps/cloudflare-worker/wrangler.jsonc) retains deployed `v1` and adds a `renamed_classes` migration from `ConversionGrantRegistryDurableObject` to `RegistryDurableObject`. Cloudflare [rename migrations](https://developers.cloudflare.com/durable-objects/reference/durable-object-class-migrations-legacy/#rename-migration) preserve the source class's stored data. Do not create a new namespace for the renamed class or change the singleton name.

The [SQLite transition](src/storage/sqlite-migrations.ts) atomically preserves legacy grant inventory from registry schema version 3, discards old conversion mappings, applies the unified baseline, and records the Drizzle journal. This follows the grant-only retention boundary the [grant migration guide](../conversion-grants/README.md#schemas-and-migration-baselines) describes. The account coordination tables and `conversion_owners` are part of the undeployed unified baseline. Applied grant-object migrations remain unchanged in conversion-grants.

## Account deletion and providers

[ADR 0109](../../docs/adr/0109-coordinate-account-deletion-from-the-registry.md) puts account deletion in the registry's [deletion coordinator](src/account-deletion/deletion-coordinator.ts); [account deletion](../../docs/architecture/account-deletion.md) describes the flow. Rules the code relies on:

- Before allocating an account, the registry checks with Supabase that the identity still exists, so an expired or deleted identity cannot allocate one ([Supabase identity](src/providers/supabase-identity.ts)). Deleting the identity is a hard delete, and an identity that is already gone counts as deleted.
- [Resend sends](src/providers/resend-email.ts) carry an idempotency key, which Resend deduplicates inside its window, so a notice's intent and send window are stored before the ambiguous call and a retry replays the key only inside that window. Resend refuses requests without a `User-Agent` with 403, so every send sets one. A `Retry-After` given as an HTTP date is anchored at the send's `nowMs`.
- The coordinator takes its outgoing request function as an option, so tests drive local stand-ins. Workers reject `fetch` called as a method of another object, so the default wraps it in a function; passing a bare `fetch` reference breaks provider calls in the Worker.
- The registry removes conversion owners one at a time only for account conversions, so a trial owner is never removed that way ([registry storage](src/storage/registry-sqlite.ts)).
- A deletion's log records carry its opaque IDs, never its subject or email address.

## Usage projections

The registry keeps each account's [usage projection](../../docs/GLOSSARY.md#usage-projection) ([ADR 0113](../../docs/adr/0113-project-account-usage-into-the-registry-from-the-account.md)):

- Provisioning activates an account before pulling its usage, so only active accounts are owed one; repeat sign-ins provision too, and afterwards the account keeps its own projection current. A failed pull during provisioning is left to the alarm.
- The registry arms the backfill on startup when accounts without a projection exist. The backfill runs last in an alarm pass, because it calls account objects that may be slow and the work before it is time-critical; a batch size bounds the account calls per pass, and one unavailable account never stalls the rest.
- Projection columns stay null until the first projection arrives, and the operator's account listing then omits `usage`.
- Account listings use keyset pagination, which keeps pages stable while identities are provisioned between requests.

## Reading older rows

Rows written before a migration, or by rolled-back code after it, stay readable ([ADR 0111](../../docs/adr/0111-keep-durable-object-storage-readable-across-migrations-and-rollbacks.md)):

- A deletion job's `isStuckReported` defaults to false: jobs stored before the stuck check lack it, and code from before the check drops it when it saves a job during a rollback, so the worst case is one more report of the same attempt.
- A deletion notice stored before it carried its type has the type only in its key, `<attemptId>:<type>`, and is read from there.
- Durable Object SQL binds at most 100 parameters per statement (<https://developers.cloudflare.com/durable-objects/platform/limits/>), so [registry storage](src/storage/registry-sqlite.ts) inserts grants in batches sized from that limit inside one storage transaction with the delete, and test fixtures that insert many rows stay below it.
- The migration tests replay migrations against frozen production schemas from commit `c970a6e` in [fixtures](test/fixtures/), kept independently of the generated Drizzle schemas, and run migrations in one transaction with enforced foreign keys, as the Durable Object migrator does.

## Database migrations

Schemas: [grant inventory, conversion ownership, and account coordination](src/storage/registry-sqlite-schema.ts), and [rate limits](src/storage/rate-limit-schema.ts). See the [database diagrams](../../docs/architecture/durable-object-storage.md#registry) and [generated migrations](drizzle/registry/).

After editing schemas, generate and verify migrations:

```sh
pnpm --filter @cup/registry migrations:generate --name describe_change
pnpm --filter @cup/registry test
pnpm gate:review
```

Once deployed, append migrations instead of rewriting the baseline. Drizzle Kit rebuilds a table to add a constrained column and copies the new column from the old table, which lacks it; list only the existing columns in the copy, as the [account usage projection](drizzle/registry/0001_account_usage_projection.sql) does. Tests verify schema snapshots and bundled SQL, legacy preservation and migration replay, ownership conflicts, and account provisioning and deletion alongside trial grants.

If a rebase leaves two branches' migrations with the same number, follow [Renumber a migration after a rebase](../accounts/README.md#renumber-a-migration-after-a-rebase) with `@cup/registry`.

## Tests

The integration tests run the Durable Objects in a Wrangler harness through the test objects of [`test/worker.ts`](test/worker.ts), whose Workflow dispatch is accepted but never runs, so tests settle conversions and segments themselves. Preparation and synthesis themselves are not covered here.

- An alarm the platform fires is only counted: tests run each alarm pass explicitly (`reconcileForTest()`), so a pass never races the test. A rejection does not reach the test through the harness, so the test objects return the message of the error a pass threw.
- Wrangler masks the messages of rejected RPC calls, so a rejection check comes with an assertion on persisted state ([`accounts.test.ts`](test/accounts.test.ts)).
- While the deletion coordinator awaits an account RPC, its input gate is open and another call, such as a restore delivery, can land in between. The [holding `ACCOUNTS` double](test/holding-accounts.ts) holds a chosen account call until the test releases it, so that interleaving happens the same way every time; production code knows nothing of it.
- Sentry sends at the end of each invocation. A test shows that a pass which sends nothing has flushed by following it with a pass that reports another event and waiting for that event ([`stuck-conversions.test.ts`](test/stuck-conversions.test.ts)); a test that waits for the warnings of two passes can rely on the second pass's arriving after the first's.
- Sentry's Dedupe integration drops an immediate repeat of the same event, so a test that expects repeated reports makes every repeat follow a different event, such as two stuck attempts or deletions marked apart ([`deletion-coordinator.test.ts`](test/deletion-coordinator.test.ts)).
