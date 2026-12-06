# Cloudflare Worker

## Commands

| Task            | Command                                                  |
| --------------- | -------------------------------------------------------- |
| Develop locally | `pnpm --filter '@cup/cloudflare-worker' run dev`         |
| Build           | `pnpm --filter '@cup/cloudflare-worker' run turbo:build` |
| Lint            | `pnpm --filter '@cup/cloudflare-worker' run turbo:lint`  |
| Test            | `pnpm --filter '@cup/cloudflare-worker' run test`        |

- Deploy only when the user explicitly requests it.

## Integration tests

- Test whole-Worker behavior here: routing, custom-domain redirects, headers on real responses, web app serving, and requests that must reach real Durable Object bindings. Test request handling with injected dependencies in `libs/api-server/test` instead.
- Start the Worker with `const worker = await useWorker({ onTestFinished })` from `test/use-worker.ts`, passing `onTestFinished` from the test's own context. Each call starts a fresh instance of the production entry (`test/worker.ts` re-exports `src/index.ts`) with empty Durable Object, R2, and Workflow storage, and closes it when that test finishes, so tests in a file run concurrently (`vitest.config.ts`). Because every concurrent test holds a Worker runtime of its own, the config runs 2 test files at a time instead of one per CPU core: on a 10-core Mac mini with 16 GB, the default 9 files at a time filled memory in the review gate's Test step and tests timed out, and even alone the suite took 33 s against 11 s at 2 ([ADR 0116](../../docs/adr/0116-fit-every-gate-into-a-16-gb-mac-with-a-4-gb-docker-vm.md)). Override vars or secrets per test with `useWorker({ onTestFinished, vars, secrets })`.
- Send requests with `worker.fetch(url)`; an absolute URL sets the hostname the Worker sees, such as `https://www.cup-audio.com/` for a redirect or `http://localhost/` for the development operator token.

### Test configuration

- `test/wrangler.test.jsonc` mirrors the production bindings without `AI` (Workers AI) and `BROWSER` (Browser Run), so code that would call them fails instead of costing money. Its Supabase, Cloudflare Access, and Resend URLs point at an unreachable local port, and `useWorker()` supplies dummy values for every required secret. Keep tests away from conversions, sign-in, and account deletion, which reach those providers; account-deletion notices are tested against the Resend stub in `libs/registry/test`. The exception is [`test/conversion-failures.test.ts`](test/conversion-failures.test.ts), which runs the conversion Workflows only as far as the missing `BROWSER` and `AI` bindings let them, and shapes their steps with `worker.introspectWorkflow()` (no retry delays, mocked step results).
- The config lives in `test/` so that Wrangler does not load this package's `.env.local`. It serves the small fixture in `test/assets/` instead of the built web app.
- Wrangler refuses to start the test Worker when a Durable Object or Workflow class that the test config binds is missing from the production entry's exports, so every test checks those exports.
- The test config declares the SQLite classes in one migration, the result production reached, because a fresh test runtime needs no history; production's deployed migrations are history that Cloudflare refuses to see changed.
- Wrangler's declarations make `experimental_readRawConfig()` return `any`, so [`test/wrangler-configs.ts`](test/wrangler-configs.ts) parses the config through a loose zod schema of the parts the tests read.
- `test/wrangler-config.test.ts` pins the production `wrangler.jsonc` and checks that the test config binds the same resources. Update it deliberately when production configuration changes; never rewrite deployed migrations.

### Sentry

- Sentry runs in the integration tests as in production (`LOCAL_DEVELOPMENT` is `"false"`), sending to the discard port. To assert what reaches Sentry, start a [Sentry stub](../../qa/sentry-stub/README.md) and pass its DSN as `useWorker({ onTestFinished, sentryDsn: stub.dsn("cup-worker") })`, as [`test/sentry.test.ts`](test/sentry.test.ts) does. The telemetry tunnel forwards nothing unless a test allowlists a stub DSN with `vars: { SENTRY_TUNNEL_DSNS: stub.dsn("cup-app") }`, as [`test/telemetry-tunnel.test.ts`](test/telemetry-tunnel.test.ts) does.
- Sentry flushes through `waitUntil` after the handler returns, so tests wait on spans: a request's `http.server` span goes in the flush at the end of its invocation, with any error event it captured. To assert that an unsampled request, such as the health check, sent nothing, make a traced request after it and wait for that span ([`test/sentry.test.ts`](test/sentry.test.ts)).

## Cloudflare documentation

Before decisions about Cloudflare runtime behavior, configuration, compatibility, limits, quotas, or design, follow the [Cloudflare documentation guidance](../../docs/agents/cloudflare.md).
