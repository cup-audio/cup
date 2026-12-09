# Create-audiobook-from-URL workflows

This library runs preparation and segment synthesis as Cloudflare Workflows. [Conversion](../../docs/architecture/conversion.md) describes the flow, and [observability](../../docs/architecture/observability.md#capture-rule) the capture rule the runs follow. The engine stores each step's result under the step's name, replays recorded steps after a restart while rerunning the code between them, retries failed steps, and rebuilds a failed step's error; the rules below follow from that.

## Steps

- **A step's name is its storage key.** [`phase-step-name.ts`](src/phase-step-name.ts) names a step after its conversion phase and what it does, and Sentry names the step's span after it. Renaming a step makes an instance running during the deploy run that step again, so give a step whose result changes shape a new name (as the step that segments the narration source material is named apart from the one that returned the whole narration document) and treat any rename as a deploy-time change.
- **Step results stay small.** Cover image bytes are stored inside their step, because a step result cannot carry them.
- **Code between steps reruns on replay.** A log record is written in a step of its own that never retries and never rejects, so a replay reuses it instead of writing it again; the narration language warnings share one such step. A content limit is recorded by the `content-limit` warning inside a step that never retries.
- **Failure capture is the last thing in the step that records the failure**, so only a run whose owner recorded the failure (for a segment, the step that released the reservation) reports it, under an event ID chosen beforehand that the outcome carries as its diagnostic reference.
- **Attempts.** Each synthesis step counts the run's attempts so far: its own plus those the steps before a rate-limit wait returned. A release after a final failure reports the count of the step that ran last; after a replay, which skips step callbacks, it reports none.

## Keeping a step's own error

The engine rebuilds a failed step's error without own properties or `cause`, which drops a `CupError`'s brand and the exception chain, so telemetry would treat Cup's own error as foreign and drop its message. [`keep-step-errors.ts`](src/keep-step-errors.ts) wraps both runs' `step.do` so the run captures the error the callback threw, and `originalStepError` finds it from the rebuilt one.

- `step.do` still rejects with the rebuilt error, so everything but telemetry is unchanged, such as a failed segment's explanation, which the engine prefixes with `NonRetryableError:` and a space.
- The original lives in the run's memory only: after an engine restart, the replay skips the failed callback and has only the rebuilt error, which reaches Sentry as foreign. A foreign error the callback threw stays foreign either way.
- Only the latest attempt's error counts: an earlier attempt that timed out can still throw while a later one runs, and a last attempt that timed out threw nothing of its own.
- `do` takes its callback second or third, after an optional config, with an optional rollback after it; the wrapper calls it through `Reflect` because no overload of `do` takes the arguments as one list.

## Preparation

[Preparation](src/run-prepare-audiobook-workflow.ts):

- The cover image step opens its own browser session after source preparation closed the first, so it is self-contained and safe to retry; its one retry covers a browser launch or connection that failed transiently. Its load starts beside narration content selection and is awaited only before the manifest is stored; it is assigned once source preparation has finished, never rejects, and a refusal does not throw. A failing preparation lets a running cover image step finish first, so it cannot write into the conversion's prefix while the owner cleans up.
- A source URL that is not an HTML page is an expected outcome that a retry cannot change: the source preparation step returns its media type rather than throwing, so the step is not retried, and the run then fails as `unsupported-content-type` with the `unsupported-content-type` warning, written in the step that creates the failed outcome. The step's result stays the source material otherwise, so a run replaying a result recorded before this outcome existed reads it unchanged.
- Narration language detection runs in one retryable step that never rejects: exhausted retries or an unusable answer fall back to the declared language or none, logged as a fallback.
- A preparation run that cannot record its failure stops, and the owner's alarm captures the stopped Workflow. Segments are dispatched only after the ready outcome, which reserved every segment or none; insufficient duration leaves nothing to dispatch, and the owner's alarm dispatches if the dispatch step fails.

## Segment synthesis

[Segment synthesis](src/run-audio-segment-workflow.ts):

- One stable Workflow identity per unit serializes its synthesis and retries across all players. Reservations are taken for the whole document by the owner; a segment only checks its own. [Conversion execution](src/conversion-execution.ts) captures ownership and epoch, while the owner RPCs and the artifact writer enforce them.
- Loading the narration is inside the segment's `try`, so a segment whose narration cannot be loaded fails finally, released and captured, instead of staying reserved for the alarm to restart. Only the loaded manifest decides the narration language, so retries keep the stored one.
- A provider rate limit clears only after its per-minute window, and the whole document is dispatched at once, so a burst can exceed it; the step waits out the window instead of failing the segment.

## Tests

- The [provider failure tests](test/provider-failure.test.ts) mock `captureException` and `logEvent`; the Worker's failure tests check what reaches the Sentry stub, and the capture helper is tested against the stub in `@cup/telemetry.cloudflare`.
- Those mocks, with the ones of the `cloudflare:` modules, are why the [Vitest config](vitest.config.ts) runs each test file isolated, as the [module mock isolation check](../../qa/workspace-checks/README.md#module-mock-isolation-check) requires. Without isolation, they held only because the cookie tests load no workflow module: on 2026-12-07, a third test file that loaded the preparation workflow and ran first in the same worker made 10 of the 43 provider failure tests fail. Isolation cost nothing measurable: the suite took a median of 3.97 s with it and 4.02 s without over five runs each on a 10-core Mac mini that day.
- Wrangler's RPC transport can hide the original rejection, so tests of a failing segment check its storage effects instead.
- Whole conversions against Durable Objects in a Wrangler harness outlast Vitest's 5 s default under a full parallel run, so the [Vitest config](vitest.config.ts) raises the timeout to 20 s.
