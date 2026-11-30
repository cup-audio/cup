# Rolling limits

This library enforces rolling-window rate limits inside a Durable Object's SQLite database. Accounts, conversion grants, and the registry each keep their own `rate_events` table from the [shared schema](src/rate-limit-schema.ts) and enforce their limits through the same [limiter](src/rolling-limits.ts), which prunes expired rows in SQL. Each store separates its limits by bucket name.

The window rolls rather than resetting at fixed boundaries, because a fixed-window counter lets a client spend a whole allowance at the end of one window and again at the start of the next. The price is one stored row per accepted event until it expires: every `consume` first deletes expired rows, and the registry's alarm also deletes them at `nextAlarm`. Counting and inserting run in one synchronous Durable Object transaction, so concurrent requests cannot both take the last slot. A refused call returns the seconds until the oldest counted event leaves the window.

Owner schemas re-export `rateEvents`, so each owner's migrations create the table. The [Wrangler config](wrangler.test.jsonc) only generates the Durable Object runtime types the limiter compiles against, and no Worker runs it; every task that typechecks waits for `turbo:cf-typegen`, since those types are not committed. See the [database diagrams](../../docs/architecture/durable-object-storage.md).
