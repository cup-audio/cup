# Conversion contracts

Runtime-independent conversion concepts shared by accounts, conversion grants, the workflow, and listener API contracts: conversion phases and failures, conversion ownership, audiobook references, measurements, and duration balances.

The root export contains schemas, types, [preparation workflow payload validation](src/preparation-workflow-params.ts), and [artifact-prefix construction and recognition](src/artifact-prefix.ts). Account artifacts share an account root for deletion and have separate conversion prefixes; trial conversions retain their existing storage layout. Workflow, production, delivery, and cleanup callers use these helpers. The [duration accounting](src/duration-accounting.ts) module, also re-exported from the root, contains the segment-usage shape, duration estimation, and the prepared-conversion status derived from segment states. Both owners persist their duration allowance in the [duration ledger](../duration-ledger/README.md); grant allowance defaults remain in conversion-grants and the account welcome allowance in accounts. This library has no Cloudflare or database dependency.

## Segment workflow dispatch

[Dispatch and reconciliation](src/index.ts) of segment Workflows follow [ADR 0101](../../docs/adr/0101-reconcile-reserved-segment-workflows-from-the-owners-alarm-and-never-release-on-an-ambiguous-result.md):

- Each segment has a deterministic Workflow ID, so a failed `create`, which may have succeeded before its response was lost, is followed by a lookup of that ID, and an errored or terminated instance found there is restarted.
- Owners dispatch under their concurrency gate, so explicit retries cannot restart each other's instances.
- One dispatch has at most 25 creation requests in flight. This bounds concurrency only: creations are not paced and owners do not coordinate, so a dispatch can hit the Workflows limit on instance creations per second; the refused creation fails the dispatch, which the caller retries and the owner's alarm completes.
- The attempt count a segment Workflow reports with its outcome is absent after a replay of the run, and otherwise a positive safe integer.
