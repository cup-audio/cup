# Accounts

This library owns private account conversion history, duration accounting, lifecycle transitions, and artifact-write fencing. `AccountDurableObject` keeps its existing class name and binding. The [shared registry](../registry/README.md) owns account identity mapping, provisioning, and deletion coordination.

`AccountDurableObject` dispatches both workflows, reaches the registry only through a [narrow registry RPC interface](src/durable-object/account-registry.ts), and uses the audio bucket for artifact reconciliation and account erasure; its [environment type](src/durable-object/account-durable-object.ts) lists the bindings. Integration tests in [registry](../registry/README.md) exercise account behavior against the real registry and trial grant objects.

The [account contracts](src/domain/account-contracts.ts), exported as `@cup/accounts/contracts`, define the runtime schemas for what the account returns to inspection. The [operator API contracts](../operator-api.routes/src/contracts.ts) compose these schemas instead of copying them.

Shared conversion schemas and duration calculations live in [conversion-contracts](../conversion-contracts/README.md), and the duration ledger shared with conversion grants lives in [duration-ledger](../duration-ledger/README.md). The welcome allowance, lifecycle transitions, and writer reconciliation stay together here because they enforce account invariants. See [account deletion](../../docs/architecture/account-deletion.md) for the cross-object protocol.

## Alarm and dispatch

The account persists intent and lets its alarm finish the work ([ADR 0114](../../docs/adr/0114-reconcile-account-conversions-and-deletions-in-the-account-alarm.md)); [conversion deletion](../../docs/architecture/conversion-deletion.md) states the deletion invariants. Rules the [account object](src/durable-object/account-durable-object.ts) relies on:

- A ready outcome that reserves the whole narration document arms the alarm, and so does the account before it dispatches segments, so the alarm completes a dispatch that fails partway.
- Segment dispatch runs inside `blockConcurrencyWhile`, so concurrent retries do not restart each other's instances. A throw inside that gate would reset the object, so a dispatch failure is carried out of the gate first.
- Recording a phase checks the execution and writes the phase in one synchronous call, so a fenced execution cannot record a phase in between.
- When starting the preparation Workflow fails, the account restarts the existing instance; that also covers the brief interval between recording a failure and platform termination. A failed preparation dispatch keeps its intent for the alarm.
- An alarm pass terminates the Workflows of deleted conversions first: ahead of cleanup, which deletes the segment rows that step reads, and ahead of every step that can throw. A pass for a `deleting` account stops before conversion cleanup, because account erasure sweeps the whole account.
- A deleted conversion's termination attempt is recorded before it runs and returns the segment sequences whose Workflows may still run, so an alarm that dies partway through a long conversion does not start over. `get()` throws for an instance that does not exist, and an instance whose status cannot be read counts as unfinished.
- Every artifact write is registered before R2 receives it, and only acknowledged writes drain, so deletion waits for acknowledged production writes; a running writer may still land a put. Writer prefixes may nest below the conversion prefix, such as an execution's. `writers()` lists only undrained writers, while operator inspection accepts every stored state.
- Marked conversions are cleaned up oldest marker first, and the last step deletes their rows in one transaction, the marked row last because the other rows reference it; ledger history stays, since segments reference only their reservation operations.

## Usage projection

The account pushes its [usage projection](../../docs/GLOSSARY.md#usage-projection) to the registry ([ADR 0113](../../docs/adr/0113-project-account-usage-into-the-registry-from-the-account.md)):

- While the registry lags the ledger, the account arms its alarm without postponing an earlier one.
- Operators list accounts right after adjusting them, so an operator adjustment pushes the projection at once instead of waiting for the alarm.
- The migration that added the confirmed revision copies only existing columns, so every account starts unconfirmed and publishes on its next alarm or registry pull.

## Database migrations

| Store   | Schema                                                 | Migrations                             |
| ------- | ------------------------------------------------------ | -------------------------------------- |
| Account | [Account schema](src/storage/account-sqlite-schema.ts) | [Account migrations](drizzle/account/) |

The account database includes the [rate-limit table](src/storage/rate-limit-schema.ts) from the [rolling limits library](../rolling-limits/README.md). Each Durable Object blocks incoming work until its generated Drizzle migrations finish. Account databases use a fresh baseline; production grant and registry storage retain their own legacy transitions.

After editing a schema, generate migrations from the repository root:

```sh
pnpm --filter @cup/accounts migrations:generate --name describe_change
pnpm --filter @cup/accounts test
pnpm gate:review
```

Review generated SQL, snapshots, journals, and Worker bundles together. Add migrations after a baseline is deployed instead of rewriting applied history. Drizzle Kit cannot rename tables or columns non-interactively and does not carry data through rebuilt tables; for such a change, pass `--custom` to the generator, write SQL that moves the existing rows, and test it against data written by the previous migrations. The generator records the current schema as the custom migration's snapshot. Foreign keys stay enforced inside the migration transaction, so rebuilding a referenced table means rebuilding the tables that reference it too, as the [ledger alignment](drizzle/account/0005_align_duration_ledger_schema.sql) does. When Drizzle Kit rebuilds a table to add a constrained column, it also copies the new column from the old table, which lacks it; list only the existing columns in the copy, as the [usage confirmation](drizzle/account/0006_registry_usage_projection.sql) does. Tests verify schema-to-snapshot and bundle-to-SQL agreement while registry integration tests cover account accounting, dispatch, deletion, fencing, and shared ownership.

### Reading older rows

Rows written before a migration, or by rolled-back code after it, stay readable ([ADR 0111](../../docs/adr/0111-keep-durable-object-storage-readable-across-migrations-and-rollbacks.md)):

- A conversion row without a stage start, written by code from before migration 0011, reads the way that migration backfilled the rows it found.
- A stored `execution-failed` outcome, which the account alarm recorded until it took the conversion grant's category, reads as `workflow-platform` ([account contracts](src/domain/account-contracts.ts)).
- A conversion's narration language is null when its audiobook has none or was prepared before narration languages were recorded.
- A conversion can have more artifact writers than SQLite binds parameters, so [artifact writers](src/storage/account-artifact-writers.ts) delete drained writers with one statement per writer.

### Renumber a migration after a rebase

Drizzle numbers migrations sequentially, so two branches that each add a migration conflict on the same number. Keep the default branch's migrations and give the rebased branch's migration the next free number. Migration tests find migrations by tag name and derive counts from the generated migrations, so they need no edits after renumbering. The steps use `@cup/accounts`; substitute the package of the affected store.

1. While resolving the conflict, keep the default branch's version of the journal (`drizzle/<store>/meta/_journal.json`), the snapshots, and the Worker bundle under `src/migrations/`.
2. Save any hand-written SQL from the branch's migration file, then delete that file.
3. Generate the migration again under the next free number. For a hand-written migration, pass `--custom`:

   ```sh
   pnpm --filter @cup/accounts migrations:generate --custom --name describe_change
   ```

   For a generated migration, omit `--custom`; Drizzle Kit regenerates its SQL from the schema.

4. For a hand-written migration, copy the saved SQL into the new file, then rerun the generator to rebuild the Worker bundle from the SQL files. It should report no schema changes:

   ```sh
   pnpm --filter @cup/accounts migrations:generate
   ```

5. Check that the journal has no entry for the old number and that the new snapshot's `prevId` matches the previous snapshot's `id`.
6. Update links to the migration's SQL file, such as those in this README, and run the validation commands above.
