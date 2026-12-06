# Run one heavy test suite at a time under a runtime verification lock

Cup has no CI: every check runs on the operator's Mac ([ADR 0020](0020-validate-in-three-local-gates-that-trust-the-turbo-cache.md)), where several agent threads in different checkouts and worktrees run heavy suites at the same time. The Mac got overloaded, suites failed on timeouts, and the agents reran them and competed again. The [runtime verification contention research](https://github.com/cup-audio/cup/tree/research/runtime-verification-contention/docs/research/runtime-verification-contention) of 2026-12-03 measured each suite on the Apple M4 Max (14 cores, 36 GB) and decided the design with the operator in [this Amp thread](https://ampcode.com/threads/T-01a23b18-3cd4-767c-b93b-6cb8d18af02f); [#559](https://github.com/cup-audio/cup/pull/559) implements it in [`tooling/runtime-verification-lock`](../../tooling/runtime-verification-lock/README.md).

## Decision

- **One heavy suite at a time.** A [runtime verification lock](../../tooling/runtime-verification-lock/README.md), one lock for the whole Mac, admits one heavy suite at a time; every other run waits for it. Heavy are the web app component tests (155 s at a mean of 12.1 of 14 cores), app E2E (61 s at 12.5), mobile E2E (Android 570 s with the emulator holding 12 GB, iOS 306 s with the simulator about 10 GB) and source-material E2E (4 s at 4.8 cores). Source-material E2E is short enough that nobody waits long behind it, and holding the lock lets a second gate with the same inputs replay its pass instead of running it again.
- **The mobile suite's directory lock, shared.** The lock is the mobile suite's existing directory lock, moved into the package and reused: a directory `mkdir` creates atomically, in a fixed location per user outside any checkout, holding its holder's process ID and start time, so a dead holder's lock is taken over and a reused process ID is not mistaken for the holder.
- **Every heavy entry point takes it**, so direct runs such as `pnpm test:e2e:app` and `pnpm --filter @cup/web-app test:components` queue like gates do. Each mobile platform's run holds the lock for itself.
- **A gate takes the lock before it calls Turbo** for a heavy step and passes it down through `CUP_RUNTIME_VERIFICATION_LOCK`, which the suite recognizes as its own. Two agents testing the same inputs would otherwise both miss the Turbo cache and run the suite one after the other; with the lock taken first, the second reaches Turbo after the first has written its pass and replays it. The variable is in each heavy task's `passThroughEnv`, not `env`, so cache keys are unchanged.
- **A waiting run says whom it waits for**, the holder's command, checkout and since when, at once and every 30 seconds, so an agent reads the wait as queueing, not a hang.
- **A timeout under the lock is a real failure.** With the lock, a heavy suite no longer competes with another, so a timeout is diagnosed, not rerun, as tests are never retried ([AGENTS.md](../../AGENTS.md#test-suites)).
- **The other packages' unit tests take it only within `pnpm test` and the gates' Test step**, which run them together with the web app component tests. They saturate the CPU (12.3 cores) but for 23 s in total, and one package's tests, run while iterating, finish in seconds; queuing each behind a ten-minute mobile run would cost more than the overlap it prevents.

## Considered options

- **Vercel CI for the Playwright suites.** Rejected for now: it runs Turbo tasks on x86_64 Linux machines on a push, so it reverses ADR 0020, leaves open Docker for the Playwright Server, arm64 against x86_64 screenshot baselines and Cloudflare credentials as CI secrets, and cannot run iOS or, as far as documented, an Android emulator, so mobile E2E would stay on the Mac and still need a lock.
- **A dedicated Mac mini as the test machine**, a self-hosted runner that runs the heavy tasks and shares passes through a Turbo remote cache. Rejected for now: it is CI on a Mac and would supersede ADR 0020, the replays carry over only with identical toolchain keys on both Macs, failures do not travel through the cache, and the 16 GB Mini holds one mobile platform at a time. It can later become a second runner with its own lock.
- **A weighted lock**, where each suite asks for its measured share of CPU and memory. Deferred: the numbers show memory needs a weight as well as CPU, and an exclusive lock is simpler to get right; it is the upgrade if queues get long.
- **Turbo's `concurrency`.** Rejected: it limits the tasks of one `turbo run`, not separate runs from several checkouts on one Mac.
- **A second lock written for this.** Rejected in favour of reusing the mobile suite's lock, which already handled atomic creation and takeover of a dead holder.

## Consequences

- Heavy runs from several agents queue: a run can wait for a whole mobile E2E run, about 10 minutes. Waiting is expected and printed.
- Running both mobile platform tasks through `turbo run` by hand, outside the root script, makes each task take the lock itself, so the platforms run one after the other, as the platform scripts and the deploy gate run them since [ADR 0117](0117-replay-mobile-e2e-passes-per-platform-and-run-the-platforms-one-after-the-other.md); they cannot deadlock.
- The lock's variable passes through Turbo unhashed, so a pass recorded under a gate's lock replays for a direct run and the other way round.
- The lock is per user and per Mac; a second Mac or user runs its own queue.
