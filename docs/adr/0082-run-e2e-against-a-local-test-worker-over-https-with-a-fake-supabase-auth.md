# Run E2E suites against a local test Worker over HTTPS with a fake Supabase Auth

The web and mobile E2E suites need the real Worker and a real sign-in flow, but no Google traffic, no real speech provider and no mail, and every test must run in isolation from the others and from other checkouts. The test Worker harness and its fake auth provider came with the app E2E suite in WebKit ([#198](https://github.com/cup-audio/cup/pull/198)) and the mobile E2E suite ([#211](https://github.com/cup-audio/cup/pull/211)), and grew with iOS sign-in through a system browser sheet ([#227](https://github.com/cup-audio/cup/pull/227)) and session refresh.

## Decision

- Each test starts its own [test Worker](../../qa/test-worker/README.md) and its own [fake auth provider](../../qa/test-worker/src/auth-provider.ts) on ports the operating system assigns.
- The fake auth provider is the suites' identity boundary: real PKCE, a Google ID token exchange with Supabase's nonce check, the test account's password sign-in, signed access tokens and JWKS, with no Google traffic. It mirrors Supabase Auth wherever the app depends on Supabase's behaviour: a session's sign-in method across refreshes, single-use refresh tokens with Supabase's reuse interval, and Supabase's error bodies in both API versions.
- In the web suite the Worker and the fake auth provider serve HTTPS with a certificate signed for the run, as production does: the grant session cookie carries the `__Secure-` prefix, which WebKit stores only from an HTTPS response, even on a loopback address, and WebKit blocks an HTTPS page from calling HTTP.

## Considered options

- The local Supabase stack that local development runs (`pnpm dev:services`). Rejected: it listens on the fixed ports of [`supabase/config.toml`](../../supabase/config.toml), one stack per machine, which the rule of one isolated server per test on operating-system-assigned ports excludes, and Google sign-in through it still contacts Google.
- Serving the suites over HTTP. Rejected: WebKit would drop the grant session cookie, so WebKit could not run the same journeys as Chromium.

## Consequences

- WebKit runs the same journeys as Chromium, cookies included, at the cost of a certificate per run and `NODE_EXTRA_CA_CERTS` for the tests' own requests ([browsers and HTTPS](../../qa/e2e/README.md#browsers-and-https)).
- A change in Supabase's session, refresh-token or error behaviour must be mirrored in the fake provider by hand; its own tests in [`qa/test-worker/test`](../../qa/test-worker/test/) pin what it mirrors.
