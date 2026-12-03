# Runtime verification contention

Measured on 2026-12-03 in [this Amp thread](https://ampcode.com/threads/T-01a23b18-3cd4-767c-b93b-6cb8d18af02f). Research branch, never merged.

## Question

Agent threads in several checkouts run heavy runtime verifications on the same Mac at once: the web app component tests, app E2E, source-material E2E and mobile E2E on Android and iOS. The Mac gets overloaded, runs abort on timeouts, and the threads rerun their suites, competing for the Mac again. How heavy is each suite on its own, what happens when they overlap, and how should runs be coordinated?

## Setup

- Apple M4 Max, 14 cores (10 performance, 4 efficiency), 36 GB memory, macOS 27.2.1. Docker 29.10.1, whose VM had 14 CPUs and 8 GB. Main checkout at `72d59f06`.
- Before measuring, six orphaned `wrangler dev` trees of `qa/test-worker` from killed E2E runs in this checkout and two worktrees were stopped: 52 processes, 2 to 12 days old, using about 0.3 cores and 3.1 GB. Their parents had exited and launchd had adopted them; nothing cleans up leftover test Workers the way the mobile suite removes [leftover devices](../../../qa/mobile-e2e/docs/isolation.md#leftover-devices). The one Playwright Server container was removed too.
- Each suite ran through its package script, outside Turbo, so nothing replayed from the cache; the workspace build was cached. The other packages' unit tests ran as `turbo run turbo:test --filter=!@cup/web-app --force --only`.
- The Playwright-based suites and the other unit tests ran three times each, the mobile variants once each, with 20 s between runs. The Mac was otherwise idle apart from the usual desktop apps (VS Code, a browser).
- [`scripts/sample.py`](scripts/sample.py) read `top` once a second: CPU busy, memory, compressor and swap, and every process's CPU and memory, grouped into categories by process name and parent chain (Docker VM, Android emulator, iOS simulator, `xcodebuild`, esbuild, workerd, Node, Gradle, macOS, other). [`scripts/run.sh`](scripts/run.sh) wrapped one run with the sampler; [`scripts/all.sh`](scripts/all.sh) and [`scripts/all2.sh`](scripts/all2.sh) ran the sequence (the first was stopped after the first Android run, and the second ran one run of each remaining mobile variant, because one Android run took 9.5 minutes). [`scripts/analyze.py`](scripts/analyze.py) produced [`summary.txt`](summary.txt) from the raw samples in [`runs/`](runs/), and [`scripts/build_view.py`](scripts/build_view.py) the chart page [`profile.html`](profile.html). The scripts still point at the scratch folder `.amp/in/profiling` they ran from.

## Result

"Cores" is the whole Mac's busy CPU in cores out of 14. Wall time and the means are averaged over the runs; p95 is the worst run's.

| Suite | Runs | Wall | CPU-seconds | Mean cores | p95 cores | Time at ≥ 90 % CPU | Main consumer |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Idle Mac | 1 | 60 s | 58 | 1.0 | 1.3 | 0 s | desktop apps |
| Web app component tests | 3 | 155 s (154–157) | 1,867 | 12.1 | 13.5 | 61 s | Docker VM, 9.3 cores |
| App E2E | 3 | 61 s (60–61) | 756 | 12.5 | 14.0 | 48 s | Docker VM, 4.7 cores |
| Unit tests, other packages | 3 | 23 s (20–25) | 276 | 12.3 | 14.0 | 17 s | esbuild, 2.6 cores |
| Source-material E2E | 3 | 4 s | 18 | 4.8 | 7.5 | 0 s | Docker VM, 2.6 cores |
| Android mobile E2E | 1 | 572 s | 2,505 | 4.4 | 10.3 | 10 s | emulator, 3.1 cores, 12.0 GB |
| iOS mobile E2E | 1 | 310 s | 2,074 | 6.7 | 10.9 | 8 s | simulator, 2.4 cores, 9.9 GB |
| Mobile E2E, both platforms | 1 | 626 s, failed | 4,353 | 7.0 | 14.0 | 102 s | emulator and simulator |
| App E2E started 90 s into mobile E2E | 1 | 688 s | 5,321 | 7.7 | 14.0 | 171 s | emulator and simulator |

1. **Three suites each keep about 12 of 14 cores busy on their own:** the web app component tests, app E2E and the other packages' unit tests. Two of them at once cannot both get the CPU they use.
2. **Mobile E2E uses less CPU but most of the memory.** The emulator holds 12.0 GB and the simulator 9.9 GB, on top of the 8.3 GB Docker's VM keeps resident even when idle. With both platforms, booting and building saturate the CPU for about the first 2 minutes.
3. **Overlap runs out of memory before CPU.** With app E2E started during mobile E2E, every suite passed, but app E2E took 2.0 min instead of 1.0 min, Android 686 s instead of 572 s and iOS 366 s instead of 306 s (Vitest durations). The compressor reached 20 GB and macOS swapped out 413,689 pages of 16 KB, about 6.3 GB. No solo run of a Docker or mobile suite swapped out anything; the first unit test run swapped out 85,080 pages, with the compressor at 18 GB.
4. **The mobile suite has grown.** Android took 572 s, against 165 s on 2026-11-13 ([deploy gate runtime](../../../tooling/validation-gates/README.md#deploy-gate-runtime)); `test/android/playback.test.ts` alone took 458 s. iOS took 306 s against 244 s. Android now runs 27 tests in 8 files, against 10 after the cuts of 2026-11-12, and iOS 14 against 11; most of the growth is the native player's playback tests, added on 2026-11-17, whose locked listen alone takes 128 s.
5. **One Android test failed once**, in the run with both platforms: the swipe-from-recents test in `playback.test.ts` ("The launcher kept Cup's card after 3 complete swipes"). It failed after iOS had finished, with the CPU mostly idle, and passed in the two other Android runs, so it looks like the known flake ([`research/android-swipe-from-recents-flake`](https://github.com/cup-audio/cup/tree/research/android-swipe-from-recents-flake)) rather than load.

## Limits

- One sample a second from `top`; a suite's very short peaks can fall between samples. A few samples where `top` reported an impossible per-process value were left out of the category split, not of the totals.
- Categories come from process names and parent chains, so they are approximate; "other" includes the desktop apps that were open.
- Mobile variants ran once each, so their numbers carry no spread.
- Memory is resident size as `top` reports it; shared pages count once per process.

## Options discussed

### A runtime verification lock

Admit one heavy suite at a time on the Mac, and let the others wait their turn. The mechanism is a lock held across processes and checkouts: a directory in a fixed per-user location, created atomically with `mkdir`, holding its holder's process ID, taken over when the holder is dead. That is the lock [`withLock` in `qa/mobile-e2e/src/host.ts`](../../../qa/mobile-e2e/src/host.ts) already uses, so it would move to a shared tooling package. "Lease" was rejected as the name, since a lease expires on a clock; this lock is held until its run ends.

- Every heavy entry point takes it, so direct runs such as `pnpm test:e2e:app` are covered too. Mobile E2E holds one lock for both platforms.
- A gate takes it before calling Turbo and passes it to the suite through the environment. Otherwise two agents testing the same inputs would both miss the cache and run the suite one after the other; with the lock first, the second reaches Turbo after the first has written its pass and replays it.
- A waiting run prints who holds the lock, since when, from which checkout, so agents read the wait as queueing, not a hang.
- A rule for agents: with the lock, a timeout is a real failure to diagnose, not a reason to rerun, as with the existing rule that tests are never retried.
- Exclusive first. A weighted lock, where each suite asks for its measured share of CPU and memory, is the upgrade if queues get long. The numbers above say memory needs a weight as well as CPU.

### Vercel CI

[Vercel CI](https://vercel.com/docs/ci/configuration) (beta) runs Turbo tasks tagged `ci` on their own machines, 2 CPUs and 4 GB by default and up to 32 CPUs with `ci:cpus:<n>`, on x86_64 Amazon Linux or Ubuntu only, triggered only by a push to GitHub. It is the Turborepo counterpart of [Nx Cloud's distributed task execution](https://nx.dev/docs/features/ci-features/distribute-task-execution#control-where-tasks-run); plain Turborepo cannot run a task on another machine, and its `concurrency` limits only one `turbo run`, not separate runs on one Mac.

- It could take the Playwright suites off the Mac. Open: whether Docker is available for the shared Playwright Server container, whether screenshot baselines rendered on arm64 match x86_64, and the Cloudflare credentials as CI secrets.
- It cannot run iOS, and nothing says it can run an Android emulator, so mobile E2E stays on a Mac either way.
- It reverses the no-CI decision of [ADR 0020](../../adr/0020-validate-in-three-local-gates-that-trust-the-turbo-cache.md).

Nx's vocabulary maps onto the Mac: `parallelism: false` is the exclusive lock, scheduling constraints (`cannot-run-with`) a finer lock, packing budgets a weighted lock, and Atomizer's per-file E2E tasks a later way to rerun less.

### A second Mac

A Mac mini M4 with 16 GB and 256 GB is coming. From the numbers above, it can hold one heavy suite at a time and only one mobile platform at a time (emulator 12.0 GB, simulator 9.9 GB, Docker VM 8.3 GB), and its disk needs regular cleanup of Xcode, Android SDK, Docker and Turbo caches.

- **Second runner for agent threads**: each Mac runs its own threads and has its own lock.
- **Dedicated test machine built on Turborepo**: an agent pushes a branch; a GitHub Actions self-hosted runner on the Mini, which takes one job at a time and so queues by itself, runs the heavy Turbo tasks for that commit and writes the passes to a shared Turbo remote cache; the gate on the MacBook then replays them as `passed (replayed)`. Replays carry over only when both Macs compute the same toolchain keys ([ADR 0024](../../adr/0024-replay-e2e-suite-passes-from-the-turbo-cache-with-a-toolchain-key.md), [ADR 0026](../../adr/0026-replay-mobile-e2e-passes-per-platform-and-run-both-platforms-in-parallel.md)), that is the same Xcode, Android SDK, Java and Playwright Server image. Failures do not travel through the cache, so the job must publish reports and traces itself, and screenshot baseline updates must come back as commits. A self-hosted runner can run code from pull requests by strangers on a public repository. This is CI on a Mac and would supersede ADR 0020.
- Both need a shared Turbo remote cache for passes to replay across the two Macs.

### Screenshot baselines are not a Turbo output

`apps/web-app/snapshots/` is in no task's `outputs`, and that is correct. The baselines are committed files the component tests read, so `$TURBO_DEFAULT$` makes them inputs of `turbo:test`. A test run never writes them successfully: a missing baseline is written and fails the test, which Turbo does not cache, and `pnpm screenshots:update` runs Playwright outside Turbo. As outputs, a cache hit would overwrite the committed baselines in the checkout.
