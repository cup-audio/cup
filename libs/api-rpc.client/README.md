# API RPC client

This library holds what the [listener client](../listener-api.client/src/rpc-client.ts) and the [operator client](../operator-api.client/src/rpc-client.ts) share: the [response handling](src/rpc-response.ts) that turns every unsuccessful response into a typed `RpcError`, and [base URL](src/base-url.ts) normalization. [API definitions](../../docs/architecture/README.md#api-definitions) describe the contracts and the error envelope.

## Client rules

The clients run in the browser, the mobile shells and the operator CLI, so they are typed from the route packages without bundling their runtime:

- Each route package exports a precomputed Hono client type ([listener](../listener-api.routes/src/hono-client.ts), [operator](../operator-api.routes/src/hono-client.ts)), as Hono advises (<https://hono.dev/docs/guides/rpc#compile-your-code-before-using-it-recommended>).
- Each client wraps `hc` in a `hcWithType` indirection, which keeps the inferred routes and works around TypeScript issue 47663. Base URLs lose one trailing slash so Hono joins API paths onto them cleanly.
- A client imports only the contract's types. Its `ERROR_CODE` repeats the contract's codes as its own value and is declared with `satisfies ErrorCodeConstants<ErrorCode>` (one `SCREAMING_SNAKE_CASE` key per code), so it fails to compile when a code is missing or unknown to the contract.
- Each client package subclasses the shared `RpcError`, so `instanceof` narrows to that client's code type, and the parser keeps Hono's inferred successful payload.
- `retryAfter` is the `Retry-After` header, or 60 seconds when it is absent; `traceId` is absent when the response carried none.
