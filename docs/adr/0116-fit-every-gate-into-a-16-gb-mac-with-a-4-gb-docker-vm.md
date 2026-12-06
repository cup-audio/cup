# Fit every gate into a 16 GB Mac with a 4 GB Docker VM

Cup has no CI: every gate runs on the operator's Mac ([ADR 0020](0020-validate-in-three-local-gates-that-trust-the-turbo-cache.md)). The suites were tuned on an Apple M4 Max with 36 GB, where the deploy gate took memory it could not have on a Mac mini M4 with 16 GB: Docker Desktop's VM held 8.3 GB, the Android emulator 12 GB and the iOS simulator about 10 GB, and they ran at the same time ([research](https://github.com/cup-audio/cup/tree/research/runtime-verification-contention/docs/research/runtime-verification-contention)). So every gate must pass on a 16 GB Mac with Docker Desktop's memory limit at 4 GB, and the suites are sized for that on every Mac, not per machine. This was decided with the operator on 2026-12-06.

## Decision

- **Docker Desktop runs with a 4 GB memory limit.** The VM keeps the memory it has used and never gives it back to macOS, so its limit is what the gate costs the Mac for as long as Docker runs: about 4.9 GB at a 4 GB limit, plus about 0.85 GB for Docker Desktop's own processes.
- **The web app component tests run 4 workers, with a WebKit browser per test** ([#567](https://github.com/cup-audio/cup/pull/567)). WebKit keeps the web process of a page that registered a service worker, which every component test does through MSW, alive about 10 seconds after its context closes; closing the browser ends it at once. At 4 workers the suite peaked at 2.95 GB in the 4 GB VM and swapped 0.14 GB, and took 4.1 min instead of 3.0 min at 8 workers. At 8 workers the VM's swap filled and a test failed ([web app runtime](../../apps/web-app/README.md#runtime)).
- **App E2E runs 4 workers.** Each worker drives a browser in the VM and starts a test Worker on the Mac per test. On 2026-12-06 all 84 tests passed at 4 workers in 1.5 min, against 1.3 min at 8; the VM peaked at 3.1 GB (3.5 GB at 8), and the suite's processes on the Mac at 8.7 GB of summed RSS (11.5 GB at 8) ([app E2E runtime](../../qa/e2e/README.md#runtime)). With about 5.8 GB for Docker and 4 to 5 GB for macOS, that is more than 16 GB, so whether app E2E at 4 workers fits is open until the gates have run on the Mac mini, once the other changes are in.
- **Mobile E2E runs Android, then iOS**, never both at once ([ADR 0117](0117-replay-mobile-e2e-passes-per-platform-and-run-the-platforms-one-after-the-other.md)). The emulator alone holds 12 GB and the simulator about 10 GB, so together they do not fit 16 GB. The deploy gate's two mobile steps take the sum of both platforms, about 14.6 min against 10.4 min in parallel on 2026-12-03.
- **The same settings on every Mac.** A Mac with more memory runs the same worker counts and the same order, so a pass on the 36 GB Mac says the gate fits the 16 GB one, and no setting runs only on the Mac that has the memory for it.
- **The Playwright Server keeps `--network host`.** It already fits: the suites passed in the 4 GB VM with the host network.

## Considered options

- **8 workers in a 4 GB VM, swapping.** Rejected: at 8 workers the component tests filled the VM's swap and a test failed, and a timeout under swap is no more a real failure than one under contention ([ADR 0115](0115-run-one-heavy-test-suite-at-a-time-under-a-runtime-verification-lock.md)).
- **A bigger Docker VM.** Rejected: the VM never returns memory, so each gigabyte of its limit is a gigabyte the emulator, the simulator and macOS lose for as long as Docker runs.
- **apple/container with `exposeNetwork` in place of Docker Desktop** ([#564](https://github.com/cup-audio/cup/pull/564), [patricktree-stack#6](https://github.com/patricktree/patricktree-stack/pull/6)). Its VM goes away when the container stops, so the memory returns between suites. Rejected: the component tests also passed at 4 workers in Docker Desktop's 4 GB VM, 2.85 GB in apple/container against 3.41 GB in Docker Desktop with `exposeNetwork`, so the switch is not needed to fit, and it would change how every Playwright suite reaches the Mac.
- **Worker counts and platform order per Mac**, by its memory. Rejected: the 36 GB Mac would then never run what the 16 GB Mac runs, so its passes would say nothing about the smaller one, and the faster runs would save about 1 minute per merge gate and 4 per deploy gate.

## Consequences

- The review gate's component tests take about 1 minute longer, the merge gate's app E2E about 0.2 min, and the deploy gate's mobile steps about 4 minutes longer than in parallel.
- A Mac with Docker Desktop running keeps about 5.8 GB for Docker, whether a suite runs or not.
- Each running app E2E test costs the Mac about 1.75 GB, most of it its own `wrangler dev` with an esbuild bundling the Worker again. If the Mac mini needs less, that per-test cost is the place to cut before the worker count.
- Memory, not CPU, now sets the worker counts. A suite that grows past these numbers is measured again in a 4 GB VM before it gets more workers.
