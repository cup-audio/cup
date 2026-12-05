# Run the Playwright Server container with Apple container instead of Docker

The browser suites (web app component tests, app E2E, source-material E2E, fidelity check) run their browsers in the shared Playwright Server container from [`config-playwright`](../../.patricktree-stack/tooling/config-playwright/README.md), so screenshots match across machines. Until this decision, Docker Desktop ran it with host networking. Docker Desktop's VM holds its memory, 8.2 GB measured on 2026-12-04, for as long as Docker runs, also through the mobile E2E step, which needs the Android emulator (about 12 GB) and the iOS simulator (about 10 GB) at the same time ([ADR 0115](0115-run-one-heavy-test-suite-at-a-time-under-a-runtime-verification-lock.md)). Cup's checks are to move to a 16 GB Mac mini. Apple's [`container`](https://github.com/apple/container) runs each container in its own lightweight VM that exists only while the container runs. The operator decided the switch in [this Amp thread](https://ampcode.com/threads/T-01a240e7-1b6c-7250-8bd2-294e119f6c37), which also compared OrbStack, Colima, Lima, Rancher Desktop and Podman.

## Decision

- **Apple `container` runs the Playwright Server container**: global setup, the image build, the [toolchain key](../../tooling/toolchain-key/README.md) and the gates' prerequisite (`container system status`) call the `container` CLI. Image, tag, container name and idle timeout are unchanged, and so are the screenshot baselines with their `-docker` suffix, since the browsers are the same Linux builds.
- **No host networking**, which `container` does not offer. The container gets its own IP address on `container`'s default network, and the tests connect to the server there. The browsers reach the pages test runs serve on the Mac's `127.0.0.1` through Playwright's tunnel, `exposeNetwork: "<loopback>"`, which the shared configuration now sets for every suite, app E2E included.
- **The container's VM gets all host CPUs and 8 GB.** With 8 CPUs (4 GB), 18 of 1034 web app component tests failed, all in WebKit, and the run took 7.5 minutes; with 4 GB and all CPUs, failures came back. While it runs, the VM holds its whole 8.4 GB, as Docker Desktop's does; it frees it when the container stops.
- **No image pull before app E2E.** `test:e2e:app` and `test:e2e:update` no longer pull the base image first. `container image pull` of an image already present downloads again, slowly and at times broke off, and the image build pulls the version-pinned base image when it is missing.

Measured on 2026-12-04 on the Apple M4 Max (14 cores, 36 GB) at `7fc1e98e`, one suite at a time:

| Suite                                | Docker Desktop                       | Apple `container`                   |
| ------------------------------------ | ------------------------------------ | ----------------------------------- |
| App E2E, 5 runs                      | 2 clean, 7 failed tests, 64 to 115 s | 2 clean, 8 failed tests, 70 to 90 s |
| Web app component tests (1034 tests) | 1 failed, 2.6 min                    | 0 failed, 2.5 min                   |
| Source-material E2E (14 tests)       | not measured                         | 14 passed, 4.7 s                    |

All app E2E failures but one, on both runtimes, are in `accounts.test.ts`; `navigation.test.ts:12` failed once under `container` only. The tunnel that made 7 of 60 app E2E runs fail under Docker Desktop on 2026-11-09 ([web app README](../../apps/web-app/README.md#component-tests-and-visual-coverage)) showed no such failures here.

## Considered options

- **OrbStack.** Its host networking reaches the Mac's `127.0.0.1` in both directions and it returns idle memory, so no test change would be needed. Rejected: cup is commercial, so it needs a paid licence, and it needs a logged-in user to run.
- **Colima, Lima, Rancher Desktop, Podman.** Rejected: their host networking is the VM's, so the container cannot reach the Mac's `127.0.0.1`, and they would need the same tunnel without freeing memory when idle.
- **Keep Docker Desktop.** Rejected for the memory above.
- **A relay in the container** from `127.0.0.1:<port>` to the Mac's address on `container`'s network, with the test servers also listening there, instead of the tunnel. Deferred: it needs known ports and a bind address for each test server; it is the fallback if the tunnel turns out to be flaky.

## Consequences

- Every machine that runs the browser suites needs `container` (`brew install container`, then `container system start`), and the gates check it. `pnpm dev:services` still needs Docker for the local Supabase stack, as do the [MP3 encoder](../../libs/mp3-encoding/README.md) and time-stretcher build scripts.
- The container stops 10 minutes after its last client, so in the deploy gate its 8.4 GB stays held through the start of the mobile E2E step; stopping it after app E2E is open.
- Other repositories that use `config-playwright` switch to `container` when they bump their `patricktree-stack` pointer.
