# API server

[`createApiServer`](src/api-server.ts) is the Worker's only HTTP edge: it serves the web app's assets, the listener and operator APIs and the telemetry tunnel, and calls the Durable Objects that own accounts, grants and the registry. The [agent instructions](AGENTS.md) describe its folders and import directions; [authentication](../../docs/architecture/authentication.md), [observability](../../docs/architecture/observability.md) and the [telemetry tunnel](../../docs/architecture/observability-clients.md#telemetry-tunnel) describe the surrounding behaviour. These are the rules the middleware and handlers rely on.

## Request trust and ownership

- The [ingress identity](src/http/ingress-identity.ts) never trusts caller-supplied forwarding headers.
- [Account authentication](src/http/account-auth.ts) verifies access tokens locally; Cup's lifecycle checks stay authoritative for account access. Only Google identities are accepted, plus the [local test account](../../docs/architecture/authentication.md#local-test-account) when one is configured, and fresh authentication counts only the sign-in method of the identity's own provider. `GOOGLE_WEB_CLIENT_ID` is empty only in local development without a Google client, which disables Google sign-in.
- The account Durable Object's RPCs trust their caller, so the API authenticates and resolves ownership before calling them. The ownership middleware admits a request for the owner alone, so a handler behind it may sign media URLs for that owner. Deleting an account conversion acts only on the caller's own account, so another account's conversion or a trial conversion is not found.
- The position route authorizes its own credentials and checks ownership itself (`authorizePositionSave`), so the ownership middleware lets it through ([signed position URL](../../docs/architecture/authentication.md#signed-position-url)).
- Signed tokens rebuild the principal in a fixed key order, so equal principals always encode to the same token, which the day-long cover cache depends on ([ADR 0108](../../docs/adr/0108-authorize-media-and-position-requests-with-stateless-signed-urls.md)). Registering exactly the media routes `allowedMethodsForApiPath` lists lets other paths under `/api/files/` answer 404 instead of 401.

## Cross-site requests

- The conversion request guard rejects browser requests with `Sec-Fetch-Site: cross-site`; native HTTP clients may omit Fetch Metadata, so its absence is allowed.
- It also requires `X-Create-Audiobook-From-URL-Request: 1`, which a cross-origin browser request cannot send without a CORS preflight. Removing either check reopens cross-site conversion requests.

## Hostnames and assets

- [Domain routing](src/http/domain-routing.ts) redirects former and alternate hostnames to the canonical domain, so historical links keep working. The redirect omits the fragment, so the browser carries a trial credential in the fragment over to the canonical domain itself.
- `/index.html` answers 404: the shell is internal, and the assets also include Vite's development modules.
- An asset response's headers are immutable, so the handler returns a copy, on which the secure-headers and `Cache-Control` middleware set their headers.

## Errors and telemetry

- The trace ID middleware runs first, so every error body carries the request's Sentry trace ID, including one that a later middleware throws and `onError` answers. Without Sentry's request wrapper, as in tests that call the app directly, the scope's propagation context still holds a trace ID. Add new middleware after it.
- Hono's own 4xx, such as its JSON validator's `HTTPException` for a malformed body, is the client's fault: it keeps its status and opens no issue.
- Hono hands every other error to `onError` instead of rethrowing it, so Sentry's handler wrapper never sees it; `onError` captures it, Sentry's Hono instrumentation then sends no second event ([capture rule](../../docs/architecture/observability.md#capture-rule)), and a handler that catches an error itself must capture it too.
- The operator-mutation log record carries no operator email, since no log record carries an email address.
- Workers type `cf` as incoming or outgoing request properties, which leaves `country` unknown, so the tunnel handler checks it at runtime.

## Narration track and audiobook files

[Delivery](src/http/serve-audiobook.ts) follows [delivery and lifecycle](../../docs/architecture/conversion.md#delivery-and-lifecycle): the track's layout comes from the settled durations alone ([ADR 0087](../../docs/adr/0087-derive-segment-byte-lengths-from-fixed-size-mp3-frames.md)), and the cover image and narration source material are read only through the references the manifest records, so an object left by an earlier preparation attempt is never served.

- Request authorization runs before any read, and HEAD and conditional requests read nothing from R2. Hono answers HEAD with the first matching route, the GET route.
- The track's strong ETag changes with the conversion or any settled duration. `If-None-Match` uses the weak comparison and may list several tags or `*`; a stale `If-Range` gets the whole current track rather than a range of another version.
- The first part is read before the headers are sent, so a missing object yields an error status instead of a truncated success. Each further part is read with a ranged R2 `get` only once the client has consumed the previous one, so a cancelled request stops reading.
- A part whose object is missing, or whose size differs from its derived length, is a fault for the operator: it opens a Sentry issue and writes an error log record with the sizes.
- Workers send a generic stream chunked and ignore a `Content-Length` set for it, so the body is a `FixedLengthStream`. Node, which runs the unit tests, has none and keeps the header as set.
- Segment starts are the running sums of the settled durations; the constant decoder delay at each join is not corrected for, so players see small drift at joins.
- Preparation never starts the audio segment production and audiobook assembly phases, since synthesis runs per segment after it, so the [listener responses](src/http/listener-responses.ts) map those phases to no listener phase.

## Operator access

Only the Worker's production default export wires the Cloudflare Access validation, which must not accept the development operator token on a public hostname; this package's tests inject the [operator access](src/http/operator-access.ts) check. The Worker's [`operator-api.test.ts`](../../apps/cloudflare-worker/test/operator-api.test.ts) checks that the development token works on localhost and not on the canonical domain.
