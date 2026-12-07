# Validation gates

This package is the runner behind `pnpm gate:review`, `pnpm gate:merge` and `pnpm gate:deploy`. The [validation section of AGENTS.md](../../AGENTS.md#validation-gates) describes the gates, the pull request flow and the evidence to post; this page holds each gate's prerequisites and steps and covers how the runner works.

## How gates compose

Each gate's prerequisites and steps are data in [`src/gates.ts`](src/gates.ts); [Prerequisites](#prerequisites) says what each gate needs. A prerequisite is a named check that returns what is missing, if anything; a step is a named command run from the repository root without a shell, with an optional check that skips it and gives the reason. A later gate spreads its predecessor's `prerequisites` and `steps` and appends its own, so each gate includes every check of the gate before it.

## Prerequisites

Every gate needs Docker running, with Docker Desktop's memory limit at 4 GB ([ADR 0116](../../docs/adr/0116-fit-every-gate-into-a-16-gb-mac-with-a-4-gb-docker-vm.md)) and its host networking on, which the shared Playwright Server's `--network host` needs; a gate checks both, the limit through `docker info` and host networking in Docker Desktop's `settings-store.json`. Every gate also needs internet access, which it does not check, `uvx` and GitHub CLI authentication for zizmor, and the Android SDK with Java 21 for the Android app's JVM unit tests, which the Test step runs through Gradle (`pnpm --filter @cup/mobile-app jvm:check` checks both). The deploy gate also needs Android Studio with Java 21 and Xcode for the [mobile E2E suite](../../qa/mobile-e2e/README.md#prerequisites), and refuses to run unless the checkout is on `main`, `HEAD` equals a freshly fetched `origin/main`, and no tracked file has changes; ignored files such as `.env.local` do not count. [Set up a Mac](../../docs/mac-setup.md) installs everything a gate needs.

## Step order

| Gate   | Steps, in order                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review | Env check, submodule check (commits not yet on a remote-tracking branch, and staged pointers, against `origin/main`), format check, docs check, [comment ratchet](../comment-ratchet/README.md) check, Turbo boundaries, Build, Lint, Test (every package's tests, the web app component tests and the Android app's JVM unit tests included), Knip, brand-assets check, zizmor, source-material E2E, narration evals |
| Merge  | The review gate's steps, then app E2E (`pnpm test:e2e:app`)                                                                                                                                                                                                                                                                                                                                                           |
| Deploy | The merge gate's steps, then mobile E2E on Android (`pnpm test:e2e:mobile:android`), then mobile E2E on iOS (`pnpm test:e2e:mobile:ios`)                                                                                                                                                                                                                                                                              |

The narration evals make paid AI calls, so the review gate runs them only when `turbo ls --affected` lists `@cup/narration-source-analysis`, that is when the library or a package it depends on changed relative to the last fetched `origin/main`, and skips them otherwise. They always run fresh; besides this step, only `pnpm evals` runs them ([evals](../../libs/narration-source-analysis/test/evals/README.md#run-and-update-evals)).

Knip runs after Build, because it loads the Worker's Vite configuration, which needs the built web app. App E2E runs before mobile E2E, not alongside it. Running the two at the same time was tried on 2026-11-13 ([#311](https://github.com/cup-audio/cup/issues/311)) with the runner starting both steps at once, and rejected: it was neither stable nor faster. In two uncached deploy gates the CPU was 97 % and 99 % busy while both ran, against 68 % for mobile E2E alone; app E2E's 8 workers took 2 min 30 s and 2 min 20 s instead of 55 s and failed on timeouts (1 and 5 tests, all in `accounts.test.ts`), and mobile E2E took 5 min 18 s and 5 min 9 s instead of 4 min 9 s, Android 222 to 234 s instead of 165 s and iOS 305 to 314 s instead of 244 s. So the two steps together took longer than in sequence, 5 min 4 s. Fewer app E2E workers would leave the CPU room, but app E2E alone then takes 83 s at 4 workers to 149 s at 2 ([its runtime](../../qa/e2e/README.md#runtime)), against at most 55 s to save.

A remeasurement on 2026-12-03 ([research](https://github.com/cup-audio/cup/tree/research/runtime-verification-contention/docs/research/runtime-verification-contention)) found memory running out before the CPU. With app E2E started 90 s into mobile E2E, every suite passed, but app E2E took 2.0 min instead of 1.0 min, Android 686 s instead of 570 s and iOS 366 s instead of 306 s; the memory compressor reached 20 GB and macOS swapped out about 6.3 GB. The Android emulator alone holds 12 GB, the iOS simulator 9.9 GB and Docker's VM 8.3 GB of the Mac's 36 GB.

## Deploy gate runtime

Measured on 2026-11-13 ([#311](https://github.com/cup-audio/cup/issues/311)) on the Apple M4 Max (14 cores) with nothing else running, against the [baseline](https://github.com/cup-audio/cup/issues/296) of 2026-11-12 on `0a9452e2`, before the [faster gates spec](https://github.com/cup-audio/cup/issues/303). Uncached is a fresh clone with an empty Turbo cache; cached is the same commit run again in that clone. The cached baseline, 13 min 29 s, reran every E2E suite.

| Step                                                                                      | Uncached baseline | Uncached 2026-11-13 | Cached 2026-11-13 |
| ----------------------------------------------------------------------------------------- | ----------------- | ------------------- | ----------------- |
| Env, submodule, format and docs checks, Turbo boundaries                                  | 5.4 s             | 3.4 s               | 3.0 s             |
| Build                                                                                     | 20.2 s            | 10.1 s              | 0.1 s             |
| Lint                                                                                      | 6.3 s             | 5.1 s               | 0.1 s             |
| Test                                                                                      | 7 min 40 s        | 2 min 22 s          | 0.6 s             |
| Knip, brand-assets check, zizmor                                                          | 5.1 s             | 4.2 s               | 3.2 s             |
| Source-material E2E                                                                       | 4.2 s             | 4.4 s               | 0.3 s             |
| App E2E                                                                                   | 4 min 51 s        | 54.5 s              | 0.7 s             |
| Mobile E2E (baseline: Android 2 min 20 s, then iOS 5 min 38 s; now both at the same time) | 7 min 58 s        | 4 min 5 s           | 0.3 s             |
| **Total**                                                                                 | **21 min 11 s**   | **7 min 50 s**      | **9.9 s**         |

The narration evals were skipped in every run, since their library was not affected. A cached run replays every Turbo task, the E2E suites included, so its remaining seconds are the checks outside Turbo.

The mobile step has grown since: on 2026-12-03 both platforms in parallel took 10.4 min, mostly Android's playback tests ([mobile E2E runtime](../../qa/mobile-e2e/docs/debugging.md#runtime)). Since 2026-12-06 the gate runs the platforms as two steps, one after the other, Android alone 570 s and iOS alone 306 s on that day, so that every gate fits a 16 GB Mac with Docker Desktop at 4 GB ([ADR 0116](../../docs/adr/0116-fit-every-gate-into-a-16-gb-mac-with-a-4-gb-docker-vm.md)).

## The runtime verification lock

The heavy steps, Test, source-material E2E, app E2E and mobile E2E, run under the [runtime verification lock](../runtime-verification-lock/README.md), so a gate never runs a heavy suite while another run on the Mac does ([ADR 0115](../../docs/adr/0115-run-one-heavy-test-suite-at-a-time-under-a-runtime-verification-lock.md)). A step marks itself with `isHeavy` in [`src/gates.ts`](src/gates.ts). The runner takes the lock before it starts the step's command, which calls Turbo, and passes the lock's token down in `CUP_RUNTIME_VERIFICATION_LOCK`, so the suite inside does not wait for its own gate. Taking it before Turbo, not inside the suite, matters when two agents gate the same inputs: the second reaches Turbo only after the first has written its pass, and replays it. The step's duration counts from when the runner holds the lock, so a wait for another run's suite is not in the summary; the waiting run prints who holds the lock instead. The runner releases the lock when the step ends, so the cheap steps between heavy ones run without it.

## What a run does

1. It describes the commit: the short SHA, marked "with uncommitted changes" when tracked files differ from it, since the gate then ran on other code.
2. It checks every prerequisite at once, before any step starts. The deploy gate's checkout prerequisite fetches `origin` first, and its mobile suite preflight check runs here too, so a missing toolchain fails the gate before the web steps. Any problem fails the run before its first step.
3. It runs the steps in order, each with its output streamed to the terminal, and times each one. The first failing step stops the run, which exits non-zero. A step that runs a cached Turbo task passes when Turbo replays the task. For the E2E suites ([ADR 0024](../../docs/adr/0024-replay-e2e-suite-passes-from-the-turbo-cache-with-a-toolchain-key.md), [ADR 0117](../../docs/adr/0117-replay-mobile-e2e-passes-per-platform-and-run-the-platforms-one-after-the-other.md)), the runner also keeps a copy of the step's streamed output, and when Turbo reports every E2E suite task in it as a `cache hit` (the uncached toolchain-key task and the builds it depends on do not count), the summary's Result reads `passed (replayed)` ([#302](https://github.com/cup-audio/cup/issues/302)). A replayed pass counts as the step's evidence, including the deploy gate's mobile step in the Linear comment that moves an issue to production QA; the summary does not name the run it replays, since Turbo's local cache does not record it, and no gate forces a fresh run. Nor does it run steps at the same time: the deploy gate runs Android and iOS as two steps, so a failed Android stops the gate before iOS.
4. Pass or fail, it prints a Markdown summary as the last output: the gate, the commit, the result, why the run stopped, and each step's duration, with skipped and not-run steps shown as such. The runner never posts anything itself.

An error in the runner's own git or turbo calls, such as a missing `git` or a failing `turbo ls`, fails the run with that error named in the summary instead of crashing: while describing the commit, it stops the run before the prerequisites; while checking a prerequisite, it is that prerequisite's problem; while deciding whether to skip a step, it fails that step.

## Add a step or a gate

Add a step to the gate that first needs it in [`src/gates.ts`](src/gates.ts); later gates include it. For a new gate, define it by spreading its predecessor, add its name to `GATE_NAMES` and `GATES`, and add a `gate:<name>` script to the root `package.json`. In the same change, update [Prerequisites](#prerequisites) and [Step order](#step-order) on this page, and the [validation section of AGENTS.md](../../AGENTS.md#validation-gates) when a gate's command or what it adds changes.

## Validation

The runner has no automated tests; every gate run exercises it. After changing it, run `pnpm --filter @cup/validation-gates lint` and the gates whose steps or prerequisites changed. Run the deploy gate only in the main checkout, or show its refusals in a scratch clone whose `main` equals its `origin/main`.
