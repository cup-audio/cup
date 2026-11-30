# Forward client telemetry through Cup's own tunnel to allowlisted DSNs, with only the listener's country

The web app and the shells' JS send their telemetry to Sentry. Sent directly, it would expose the listener's IP address to Sentry and be dropped by ad blockers that block Sentry's hosts. It was decided with the observability spec [cup-audio/cup#403](https://github.com/cup-audio/cup/issues/403) for Linear CUP-37 and implemented in [cup-audio/cup#422](https://github.com/cup-audio/cup/pull/422).

## Decision

- **The clients send all JS telemetry through a [telemetry tunnel](../GLOSSARY.md#telemetry-tunnel) on Cup's own domain**, at `/_/e` on the Worker's API origin, outside `/api/*`, so blockers of Sentry's hosts don't drop it.
- **It is no open proxy.** It forwards only envelopes for a DSN on the Worker var `SENTRY_TUNNEL_DSNS`, in production exactly the `cup-app` DSN, and refuses every other. Cup checks the allowlist itself, because Sentry's `handleTunnelRequest` also accepts the DSN of the Worker's own Sentry client.
- **Sentry never sees the listener's IP address.** The tunnel removes the headers that carry it before forwarding, because `handleTunnelRequest` would pass the first one it finds on to Sentry.
- **Only the listener's country reaches Sentry.** The tunnel sets `user.geo` of every event and transaction to the country Cloudflare reports for the request, replacing whatever location the client sent, and removes it when Cloudflare reports none.

## Considered options

- **Sending straight to Sentry.** Ad blockers would drop part of the telemetry, and Sentry would receive every listener's IP address; its organisation setting would only keep the address from being stored.
- **Relying on `handleTunnelRequest`'s own allowlist.** It accepts the Worker's own DSN too, so the tunnel would forward envelopes for `cup-worker` from anyone.

## Consequences

- Client telemetry depends on the Worker being up.
- Shell releases in the stores send to `/_/e` on their API origin, so the Worker keeps serving that path as long as such releases are in use.
- Allowing another project's DSN needs a change to `SENTRY_TUNNEL_DSNS`; the Worker's own DSN stays refused.
- The [client observability page](../architecture/observability-clients.md#telemetry-tunnel) and the [`@cup/telemetry.cloudflare` guide](../../libs/telemetry.cloudflare/README.md#telemetry-tunnel) describe the envelope handling.
