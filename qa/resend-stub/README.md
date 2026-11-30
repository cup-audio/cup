# Resend stub

Tests that exercise Resend use this stub (`@cup/resend-stub`): a local stand-in for `POST /emails` that models Resend’s request checks and idempotency and lets a test script, hang, or hold the next answer. Start one per test with `useResendStub` from [`src/resend-stub.ts`](src/resend-stub.ts), passing `onTestFinished` from the test's own context, so concurrent tests each close their own stub. Closing it closes every connection first, since a hung or held request would otherwise keep `close()` waiting.

## Modeled behaviour

The stub follows Resend's documentation as read on 2026-10-20:

- A request without a `User-Agent` header is refused with 403 ([API introduction](https://resend.com/docs/api-reference/introduction)). `fetch` always sends one, so the stub's test and the live contract test send that request through `node:http` and `node:https`.
- An idempotency key holds 1 to 256 characters and lasts 24 hours. A replay with the same body returns the original response without sending again, a replay with a modified body answers `409 invalid_idempotent_request`, and a replay while the first request is in progress answers `409 concurrent_idempotent_requests` ([idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys)).
- Errors have the shape `{ statusCode, name, message }` ([errors](https://resend.com/docs/api-reference/errors)).

Where the documentation is silent, the stub picks one reading: the 24 hours count from the first request, an expired key sends again, "modified" compares parsed JSON, and a refused request leaves no trace on its key.

A held request models a send whose response is lost. Without a scripted response it runs through the idempotency ledger: its key is in flight while it is held, and the email is sent on release even when the client has given up by then. With a scripted response it is answered that way on release and sends nothing. A held replay checks the ledger again on release, because the first request may have finished meanwhile. A client that gave up gets no answer.

## Live contract test

`pnpm test:resend-live` (in [`test-live/`](test-live/), with its own Vitest config) is the opt-in contract test that checks the stub’s model against the real Resend API. It needs `RESEND_API_KEY` (`RESEND_FROM` defaults to `Cup <no-reply@cup.audio>`) and sends real emails to `delivered@resend.dev`, so it is part of no validation command and only the operator runs it; agents never run it. Its [config](vitest.live.config.ts) never retries, because a retry would send more real email and could hide a contract mismatch.
