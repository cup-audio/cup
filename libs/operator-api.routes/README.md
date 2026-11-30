# Operator API contracts

This package defines the operator API's routes, request and response schemas, and error codes. The [API definitions](../../docs/architecture/README.md#api-definitions) describe how the server and the operator CLI use them.

## OpenAPI snapshot

The [OpenAPI test](test/openapi.test.ts) generates the operator API's OpenAPI document with `createOperatorOpenApiDocument` and compares it with the committed [snapshot](test/__snapshots__/openapi.json), which oxfmt leaves unformatted because the test compares it as written. The document is not exported to a build output. The test also checks contract-wide rules, such as the shared error schema and the `400 invalid-input` response, from which account inspection is exempt.

After an intended contract change, update the snapshot and review its diff:

```sh
pnpm --filter '@cup/operator-api.routes' test -u
```

## Error codes

`ERROR_CODE` in the [contracts](src/contracts.ts) lists every code an operator API error response can carry, including the codes of server-wide middleware. The server's `jsonError` accepts only these codes and the listener API's codes. When you add a code, also add it to `ERROR_CODE` in the [operator client](../operator-api.client/src/rpc-error.ts); the client fails to compile until both lists match.

## Contract rules

- Every operator mutation must carry `Content-Type: application/json` (the `/api/operator/*` middleware in the [API server](../api-server/src/api-server.ts)), so bodyless mutations send an empty JSON object.
- Account inspection registers its own validation hook and answers an invalid account ID with `404 account-unavailable`, like an unknown account. Deleting a conversion whose account is being deleted answers the same.
- The ledger cursor has at most 15 digits, so every valid cursor is a safe integer.
- An account listing's `usage` is absent until the registry has received the account's first [usage projection](../../docs/GLOSSARY.md#usage-projection).
