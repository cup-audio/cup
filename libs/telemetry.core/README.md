# Telemetry core

Cup's telemetry vocabulary and privacy helpers for every runtime, without a Sentry SDK, so that the Worker's and the clients' telemetry libraries share them. The [observability page](../../docs/architecture/observability.md) describes how they are used.

- [`TELEMETRY_ATTRIBUTES`](src/telemetry-attributes.ts): Cup's own `cup.*` keys, such as `cup.conversion.id` and `cup.component`. Use these constants instead of string literals, and a semantic-convention name where one exists.
- [`LOG_EVENTS`](src/log-events.ts) is the catalogue of log event names, each with its fixed severity (`error` must look, `warn` degraded but handled, `info` lifecycle and outcomes, `debug` never sent); `LOG_ATTRIBUTES` names the event and exception attributes. Add an event here before logging it with `logEvent` from `@cup/telemetry.cloudflare`, and rename one only together with the Sentry saved queries and alerts that use it.
- `beforeSendLog` drops log records below `info` and masks URLs in the message and string attributes.
- [`maskUrl`](src/url-masking.ts) masks the values of the credential query parameters in `MASKED_QUERY_PARAMETERS` (`token`, `key`, `sig`, `signature`, `auth`, `code`, `access_token`) in a URL, a query string or text that contains URLs, and keeps the rest readable, so a signed media URL or an OAuth callback cannot be replayed while its source URL stays readable. A masked value becomes `[Filtered]`, the marker of Sentry's own scrubbers. A parameter matches only at the start of the text or after `?`, `&` or `;`, so `monkey=` never matches `key=`, and its value ends at the next parameter, fragment, whitespace or quote. Every privacy hook uses this one function; a new credential parameter joins `MASKED_QUERY_PARAMETERS`.
- `maskSpanUrls` is a `beforeSendSpan` for streamed spans: it masks the span name and every string attribute.
- `maskEventUrls` is the URL masking that both the client and the server `beforeSend` apply to an error event: its message, its request's URL and query string in any of its three forms, its exception values and its breadcrumbs. `maskBreadcrumbUrls` masks a breadcrumb's message and every string of its data, and is the client's `beforeBreadcrumb`.
- `SEGMENT_FAILURE_CATEGORY` is the `cup.conversion.failure_category` of an audio segment's final failure; a failed preparation is tagged with its conversion failure category.
- [`TELEMETRY_TUNNEL_PATH`](src/telemetry-tunnel-path.ts) is the telemetry tunnel's path, which the client options send to and the API server routes.
- `SIGNED_OUT_USER` is the telemetry user of a listener who is not signed in. Clients set it instead of `setUser(null)`, which would let a native SDK fill in its installation ID.
- [`CUP_WORKER_DSN` and `CUP_APP_DSN`](src/sentry-dsns.ts) are the public DSNs of the two Sentry projects, copied from the Terraform outputs of `terraform/sentry` ([DSN handover](../../terraform/README.md#dsn-handover)). Only production configuration uses them.

## Catalogue

The operator finds failures and outcomes in Sentry by saved queries and alerts on these names, so a name, once used, is permanent: add a new one rather than rename. What each log event means:

| Event                                                                                     | Written when                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `content-limit`                                                                           | A preparation failed because the narration exceeds the conversion's content ceiling.                                                                                                        |
| `unsupported-content-type`                                                                | A preparation failed because the source URL leads to something other than an HTML page, such as a PDF.                                                                                      |
| `narration-language-fallback`                                                             | Narration language detection fell back to the declared language or to none.                                                                                                                 |
| `narration-language-unspeakable`                                                          | The narration language is one the speech model cannot speak.                                                                                                                                |
| `cover-image-unavailable`                                                                 | The declared cover image could not be stored; the audiobook goes without one.                                                                                                               |
| `conversion-workflow-termination-failed`                                                  | A deleted conversion's unfinished Workflow instance could not be terminated; it is tried once.                                                                                              |
| `conversion-dispatch-failed`                                                              | One pass of a preparation dispatch failed; the owner's alarm retries it.                                                                                                                    |
| `usage-projection-failed`                                                                 | The registry did not take an owner's usage projection; the owner's alarm pushes it again.                                                                                                   |
| `conversion-deletion-cleanup-failed`                                                      | One pass of a marked conversion's cleanup failed; the account alarm retries it.                                                                                                             |
| `account-deletion-identity-failed`, `account-deletion-erasure-failed`                     | One pass of an account deletion could not delete the Supabase identity or erase the account; it is retried.                                                                                 |
| `account-deletion-notice-undelivered`                                                     | An account deletion notice ended `failed` or `expired` without being delivered.                                                                                                             |
| `narration-track-segment-mismatch`                                                        | A stored audio segment's size differs from the one its settled duration implies.                                                                                                            |
| `narration-document-mismatch`, `narration-document-render-failure`                        | A rendered narration document disagreed with the stored synchronization units, or failed to load, segment or present, so the listener got the fallback document built from the units alone. |
| `operator-mutation`                                                                       | The operator changed something through the Operator API.                                                                                                                                    |
| `conversion-preparation-settled`, `audio-segment-settled`, `conversion-synthesis-settled` | The [conversion duration records](../../docs/architecture/observability-operations.md#conversion-durations).                                                                                |

The keys whose meaning the name does not tell:

- `cup.owner.kind` is `account` or `grant`; a trial conversion's owner is its conversion grant.
- `cup.conversion.phase` is the conversion phase a conversion last started; `cup.conversion.stage` is `preparation` or `synthesis`, the stage a stuck conversion hangs in.
- `cup.workflow_instance.id` is a Cloudflare Workflow instance ID; a preparation's is its conversion ID.
- `cup.account_deletion.attempt_id` is opaque and distinct from the account ID; `cup.account_deletion.pending` is `identity`, `account` (its fence or erasure) or `both`.
- `cup.narration_document.mismatch_reason` is one of the reasons `NarrationDocumentMismatch` in `@cup/narration-document-creation` lists, and `cup.synchronization_unit.id` the first unit a rendered document got wrong.
- `cup.audio_segment.stored_byte_length` is absent when the segment is missing.
- `cup.renderer.priority_at_exit` is Android's `RenderProcessGoneDetail.rendererPriorityAtExit()`: `waived`, `bound` or `important`.

This library has no runtime dependencies, so a package of either Sentry SDK family can depend on it.
