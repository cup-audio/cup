# Runtime verification lock

This package holds the [runtime verification lock](../../docs/GLOSSARY.md#runtime-verification-lock): a lock for the whole Mac that a heavy test suite holds while it runs, so at most one heavy suite runs at a time and the others wait. [ADR 0115](../../docs/adr/0115-run-one-heavy-test-suite-at-a-time-under-a-runtime-verification-lock.md) records why. The package also holds the directory lock it is built on, which the mobile E2E suite uses for its own setup locks ([isolation](../../qa/mobile-e2e/docs/isolation.md#parallel-platforms)), and the `ps` start time reader both use to tell a live holder from a reused process ID.

## Usage

```sh
runtime-verification-lock <command> [args...]
```

The CLI takes the lock, runs the command with the lock's token in `CUP_RUNTIME_VERIFICATION_LOCK`, and releases the lock when the command exits, also after a failure, SIGINT or SIGTERM. It exits with the command's exit code. Code calls `withRuntimeVerificationLock` from the [`runtime-verification-lock`](src/runtime-verification-lock.ts) export instead; the [validation gate runner](../validation-gates/README.md#the-runtime-verification-lock) does.

## Which runs take it

Every entry point of a heavy suite takes it, so a direct run waits as a gate does:

| Suite                   | Entry points that take the lock                                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Web app component tests | `@cup/web-app`'s `test:components` (and `test:components:update`), and the root `pnpm test`, which runs them with every package's unit tests |
| App E2E                 | `@cup/e2e`'s `test:e2e` (and `test:e2e:update`), and the root `pnpm test:e2e:app`                                                            |
| Source-material E2E     | `@cup/prepare-source-material`'s `test:e2e`, and the root `pnpm test:e2e:source-material`                                                    |
| Mobile E2E              | `@cup/mobile-e2e`'s `test:e2e`, `turbo:e2e:android` and `turbo:e2e:ios`, and the root `pnpm test:e2e:mobile`, `:android` and `:ios`          |

The Playwright UI modes (`test:components:ui`, `test:e2e:ui`) do not take it, since they stay open for as long as someone works in them.

A root script takes the lock before it calls Turbo, so the suite's Turbo task sees the token and does not wait for its own run. The two mobile platform tasks of `pnpm test:e2e:mobile` therefore run in parallel under the one lock their root script holds. Run outside a root script, such as `turbo run turbo:e2e:android turbo:e2e:ios` by hand, each platform task takes the lock itself, and the two run one after the other instead of deadlocking.

The other packages' unit tests take the lock only as part of `pnpm test` and the gates' Test step. Together they kept 12.3 of 14 cores busy, but for 23 s ([research](https://github.com/cup-audio/cup/tree/research/runtime-verification-contention/docs/research/runtime-verification-contention)), and one package's tests run in seconds while an agent iterates; making each such run queue behind a ten-minute mobile E2E run would cost far more than the overlap it prevents.

## How it works

- **Location.** The lock is the directory `~/.cache/cup/runtime-verification.lock`, outside any checkout, so every checkout and worktree of the user shares it.
- **Holder.** `mkdir` creates the directory atomically; its creator then writes `holder.json` with its process ID and start time, a random token, when it took the lock, its checkout and its command.
- **Waiting.** A waiting run checks the lock once a second and prints who holds it (command, checkout, process ID, since when) at once and then every 30 seconds, so an agent reads the wait as queueing, not a hang.
- **Re-entry.** A run whose `CUP_RUNTIME_VERIFICATION_LOCK` equals the token of a live holder runs without taking the lock. Each heavy Turbo task lists the variable in `passThroughEnv`, never in `env`, so it reaches the task without entering the task's hash, and a pass recorded with the lock held replays without it.
- **Release.** The holder removes the directory when its command ends, and on exit, SIGINT, SIGTERM and SIGHUP; it removes it only while the token in it is its own.
- **Takeover.** A holder counts as dead unless `ps` lists its process ID with the recorded start time to the second, because macOS reuses process IDs. A waiter takes over a dead holder's lock under the lock `<lock>.takeover`, reading the holder again under it, so two waiters that both saw the dead holder cannot remove a lock a new holder took in between. A lock directory without `holder.json`, and a takeover lock, older than 10 seconds count as abandoned.

## Validation

Run `pnpm --filter @cup/runtime-verification-lock test` and `lint`. The [tests](test/runtime-verification-lock.test.ts) cover a second run waiting for and naming the holder, re-entry through the environment variable, a token that is not the holder's, takeover of a killed holder and of a holder whose process ID another process reuses, and release on SIGTERM.
