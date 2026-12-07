# Telemetry for Cloudflare Workers

Sentry's options and privacy hooks for the Worker, its Durable Objects and its Workflows, and the telemetry tunnel's handler, on `@sentry/cloudflare`. The [observability page](../../docs/architecture/observability.md) describes what the Worker sends and why.

## Use

[`createWorkerSentryOptions(env, component)`](src/worker-sentry-options.ts) returns the options for one entry point; pass it as the options callback of Sentry's wrapper, as the [Worker entry](../../apps/cloudflare-worker/src/index.ts) does. `component` is a `WorkerComponent`, which becomes the `cup.component` tag of errors and attribute of logs and spans. Sentry calls the callback on every invocation with the entry point's environment, which needs `LOCAL_DEVELOPMENT`, `SENTRY_DSN` and the `CF_VERSION_METADATA` binding.

The on/off rule: Sentry is off when `LOCAL_DEVELOPMENT` is `"true"` and `SENTRY_DSN` is empty, on when `LOCAL_DEVELOPMENT` is anything else and `SENTRY_DSN` is set, and the callback throws on the two contradictions. The options trace every invocation except `GET /api/health`, which Sentry's uptime monitor checks ([sampling](../../docs/architecture/observability.md#sampling)). Cup code captures with `captureException` from `@sentry/core` directly; apart from the stuck checks, this library wraps no Sentry API.

[`captureAlarmFailure(pass)`](src/alarm-failure.ts) runs one pass of a Durable Object alarm, captures the error the pass throws and rethrows it, so the platform retries the alarm; every Durable Object's `alarm()` runs through it. [`captureStoppedWorkflow(workflow)`](src/stopped-workflow.ts) captures a preparation or segment Workflow instance that an owner's alarm found stopped without recording its own failure, and returns the event ID for a trial's `diagnosticReference`.
[`reportStuckConversions(candidates, owner, nowMs)`](src/stuck-conversion.ts) is the stuck-conversion check that the account and conversion grant alarms run: it derives each candidate's conversion stage, sends one Sentry event for each candidate past its stage's threshold and returns the reported conversion IDs, which the owner stores so that it reports each stage once ([stuck checks](../../docs/architecture/observability-operations.md#stuck-checks)). [`reportStuckConversionDeletions(candidates, nowMs)`](src/stuck-conversion-deletion.ts) does the same for the account alarm's marked conversions. Both run the loop of [`reportStuckCases(cases, nowMs, check)`](src/stuck-check.ts), which the registry's deletion coordinator uses for stuck account deletions; each check holds its own threshold.

The options include the server `beforeSend` and `beforeSendSpan` from [`server-before-send.ts`](src/server-before-send.ts). `beforeSend` drops the events Sentry's Workflow and Durable Object wrappers and its Hono instrumentation capture on their own ([capture rule](../../docs/architecture/observability.md#capture-rule)). The options leave out Sentry's Dedupe integration and add [`forgetWrapperCapturesIntegration`](src/forget-wrapper-captures.ts), so a wrapper's dropped capture of an error never keeps Cup's own capture of it from reaching Sentry. The hooks null the IP address, drop the [IP headers](src/client-ip-headers.ts), which the tunnel removes too, and the time zone, mask URLs with `@cup/telemetry.core`, and keep error messages only for Cup's own errors, by the rule of [`@cup/errors`](../errors/README.md). The options also set `beforeSendLog` from `@cup/telemetry.core`, which drops records below `info`.

[`logEvent(event, message, { attributes, error })`](src/log-event.ts) writes one log record of the [catalogue](../telemetry.core/src/log-events.ts) through `Sentry.logger`, at the event's fixed severity, with the event name as `event.name`. Pass details as `attributes` under `TELEMETRY_ATTRIBUTES` keys or semantic-convention names, never an email address, and a caught error as `error`: the record then carries its root cause as `exception.*` and the wrapper types as `cup.exception.chain`. It leaves out `undefined` attributes, which the SDK would send as empty strings, and picks `Sentry.logger`'s function from a map, because oxlint's `import/namespace` rule cannot check a computed member of a namespace import. Without an active Sentry client, as in local development and tests, it writes nothing. Tests of code that logs mock `logEvent` with `vi.mock` and assert on its calls, in a package that runs its test files isolated, as the [module mock isolation check](../../qa/workspace-checks/README.md#module-mock-isolation-check) requires.

[`logPreparationSettled`](src/conversion-outcomes.ts) and `logAudioSegmentSettled` write the [conversion outcome records](../../docs/architecture/observability-operations.md#conversion-durations) for both conversion owners; `logAudioSegmentSettled` also writes `conversion-synthesis-settled` when the segment was the conversion's last reserved one.

[`setConversionScope({ conversionId, owner, sequence })`](src/conversion-scope.ts) puts the conversion's keys on the current invocation's isolation scope, so Sentry sends them as tags on errors and as attributes on spans and logs; call it once per entry point, as soon as it knows the conversion. `withConversionScope(context, callback)` does the same in a fork of the scope, for one iteration of an alarm that works through several conversions. The [observability page](../../docs/architecture/observability.md#correlation) lists the entry points.

## Options

The [Worker options](src/worker-sentry-options.ts) set every option that matters explicitly, because the SDK's defaults are permissive:

- **Local development passes no `dsn`**, only `enabled: false`, because the SDK would otherwise fall back to `env.SENTRY_DSN` on its own.
- **The release is set to `CF_VERSION_METADATA.id`**, because the SDK derives it from that binding for every entry point but the Workflows.
- **`cup.component` is both a tag and an attribute**, because logs and streamed spans take no tags. Tags are strings, while attributes keep a number's type.
- **Every `dataCollection` key is set**, because an omitted key falls back to the SDK's permissive default; an SDK upgrade that adds a key needs a deliberate value. URL query parameters are collected and then masked, so non-credential parameters stay readable.
- **Trace headers go to no third party**, and an incoming trace continues only from Cup's own organisation (`strictTraceContinuation`).
- **Trace context crosses RPC only to `ACCOUNTS`, `CONVERSION_GRANTS` and `REGISTRY`.** Sentry appends it to every RPC call on a listed binding as a trailing argument, which only a Sentry-wrapped receiver strips again, so a binding joins `rpcTracePropagationBindings` only once the [Worker entry](../../apps/cloudflare-worker/src/index.ts) wraps its class.
- **No metrics**: `beforeSendMetric` drops every one; Cup sends none.

## Capturing once

Cup captures each failure once at its own boundary ([capture rule](../../docs/architecture/observability.md#capture-rule)), so the options undo what Sentry's wrappers do on their own:

- **Dedupe is off.** Every Durable Object and Workflow of an isolate shares one cached client, and Dedupe drops an event equal to the one before it, which can be a wrapper capture that `beforeSend` drops later, such as the Durable Object wrapper's capture of an error that the RPC caller then captures.
- **Cup's captures clear Sentry's captured marker.** Sentry never captures an error marked `__sentry_captured__` again. The Durable Object wrapper marks the error an RPC method throws, and the RPC call copies the mark onto the error the caller receives; the Workflow wrapper marks a step's last failed attempt, which the run captures again. The mark Cup's own capture sets stays, so the capture Sentry's Hono instrumentation makes after `onError` captured the error sends nothing. The production build gets that instrumentation from Sentry's Vite plugin, which the Worker integration tests leave out, so [`forget-wrapper-captures.test.ts`](test/forget-wrapper-captures.test.ts) covers it.
- **An alarm captures its own failure**, because `beforeSend` drops every Durable Object wrapper capture, unable to tell an alarm's from an RPC method's.
- **Foreign errors lose their extra data.** `extraErrorDataIntegration` files an error's own properties under its name; `beforeSend` drops them for a foreign error and, for Cup's own, drops only the copy of `cause` and the `cupError` brand. Sentry's linked-errors integration lists the exception values innermost first, main error last, which is how `beforeSend` pairs them with the cause chain.

## Telemetry tunnel

[`handleTelemetryTunnelRequest(request, { tunnelDsns, country })`](src/telemetry-tunnel.ts) forwards a client SDK's envelope to Sentry; the [API server](../../libs/api-server/src/api-server.ts) calls it for `POST /_/e` with the `SENTRY_TUNNEL_DSNS` var and `request.cf.country`. It answers a DSN outside `tunnelDsns` with a 403 and a body that is no envelope with a 400, removes the client IP headers, and stamps the country on `event` and `transaction` items ([envelope rewrite](src/tunnel-envelope.ts)). The [observability page](../../docs/architecture/observability-clients.md#telemetry-tunnel) describes the rules, and [ADR 0097](../../docs/adr/0097-forward-client-telemetry-through-cups-own-tunnel-to-allowlisted-dsns-with-only-the-country.md) why the tunnel exists.

- **Envelope format.** It follows [Sentry's envelope docs](https://develop.sentry.dev/sdk/data-model/envelopes/) as read on 2026-11-16: a JSON header line, then items, each a JSON item header line and a payload that is `length` bytes long when the item header declares a length and runs to the next newline otherwise.
- **Only items with a user change.** `event` and `transaction` items carry the `user` from which Sentry reads `user.geo`; each gets the country as Cloudflare reports it (`XX` and `T1` included) and the length header of its new payload. Every other item, `span` included, keeps its bytes.
- **The forwarded request carries a `Content-Length`**, because `handleTunnelRequest` answers a request without one with a 411.
- **Sentry's rate-limit headers come back.** The answer keeps only `Content-Type`, `Retry-After` and `X-Sentry-Rate-Limits`, the headers the client SDK reads for its rate limits.

## Tests

The unit tests cover the on/off table, the hooks and the envelope rewrite; the [Worker integration tests](../../apps/cloudflare-worker/test/telemetry-tunnel.test.ts) cover the tunnel against the Sentry stub. [`worker-sentry-pipeline.test.ts`](test/worker-sentry-pipeline.test.ts) runs the options through the real SDK against the [Sentry stub](../../qa/sentry-stub/README.md), for the wrapped foreign error that no Worker request path produces today; [`log-event.test.ts`](test/log-event.test.ts) does the same for a warning log with its root cause and exception chain.

Only this library and packages that depend on it may depend on `@sentry/cloudflare` ([SDK family check](../../qa/workspace-checks/README.md#sentry-sdk-family-check)); take `@sentry/cloudflare` and `@sentry/core` from the `sentry-server` catalog.
