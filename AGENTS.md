# Agent Instructions

## Documentation

Before working on the project, read the [glossary](docs/GLOSSARY.md) and the [wiki schema](docs/agents/domain.md), then the architecture pages and ADRs relevant to the task from the [documentation index](docs/README.md). Update affected documentation and diagrams in the same change as the implementation. Before changing, renaming, or removing a domain concept or cross-component behavior, find every page that describes it by the [documentation search procedure](docs/agents/documentation-search.md).

## Setup

Use pnpm. A checkout or worktree without dependencies, a failing `pnpm install` or `pnpm env:check`, or missing Worker types (`worker-configuration.d.ts`): follow [Set up a checkout](docs/checkout-setup.md). A new Mac: [Set up a Mac](docs/mac-setup.md).

## Validation

Git hooks run no validation, so deciding when to validate is up to you. Prefer the narrowest check that covers a change while iterating, such as one package's tests, lint, or typecheck, or `pnpm docs:check` for documentation-only edits. The only hook is pre-push, which rejects pushed commits that move a submodule pointer backwards (see the [submodule check](.patricktree-stack/tooling/submodule-check/README.md)).

### Validation gates

A validation gate is a root script that runs a fixed list of checks at one moment of the [pull request flow](#pull-request-flow). Each gate runs every check of the gate before it, then its own. The [gate runner](tooling/validation-gates/README.md) holds each gate's [steps](tooling/validation-gates/README.md#step-order) and [prerequisites](tooling/validation-gates/README.md#prerequisites).

| Gate   | Command            | Adds                                                                                                                                                                |
| ------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review | `pnpm gate:review` | Static checks, build, lint, every package test (web app component tests included), source-material E2E, and the paid narration evals when their library is affected |
| Merge  | `pnpm gate:merge`  | App E2E                                                                                                                                                             |
| Deploy | `pnpm gate:deploy` | Mobile E2E, Android then iOS                                                                                                                                        |

A gate stops at its first failing step and, pass or fail, prints a Markdown summary; post that summary verbatim as the evidence. A Turbo cache hit counts as a pass, an E2E suite shown as `passed (replayed)` included, so no step passes `--force` ([ADR 0024](docs/adr/0024-replay-e2e-suite-passes-from-the-turbo-cache-with-a-toolchain-key.md)). When a failure also reproduces on `origin/main`, `main` is broken: fix it in its own pull request, not in the pull request that hit it.

### Pull request flow

The flow is agent discipline: only squash merges are allowed, `main` has no branch protection, and pull requests are opened as `patricktree`, so GitHub cannot record the operator's approval.

1. **Review.** Run the review gate on the branch's current commit, post the passing run's summary as a pull request comment, publish it with `pnpm gate:publish review`, and then ask the operator for review. A change to what a listener sees also gets visual evidence ([pull request artifacts](docs/agents/pull-request-artifacts.md)). During review, rebase onto `main` only to resolve conflicts.
2. **Approval.** Approval is the operator's go-ahead in your agent session or an approving pull request comment from `patricktree`, and nothing else.
3. **Merge.** Fetch `origin/main`, rebase onto it, and run the merge gate on the rebased head. If `main` moves after the gate passes, squash-merge anyway as long as GitHub reports no conflict; on a conflict, fetch, rebase, resolve it, and rerun the merge gate. Post every merge gate run's summary, pass or fail, as a pull request comment, and publish it with `pnpm gate:publish merge`.
4. **Fixes after approval.** A fix that can change behaviour goes back to the operator with a pull request comment saying what changed and why. Push behaviour-preserving fixes (formatting, lint autofixes, regenerated files, refreshed screenshot baselines for a rendering-only difference) without another review, and list them in the passing merge gate run's comment.
5. **Deploy.** Merging deploys nothing; the deploy is the manual step in the [production configuration guide](docs/production-configuration.md#deploy). Run the deploy gate in the main checkout on exactly the `main` commit being deployed, and deploy that commit. A failure blocks the deploy, and its fix goes through a new pull request and this whole flow. Post the deploy gate's summary in the Linear comment that moves the issue to production QA ([issue tracker](docs/agents/issue-tracker.md#from-backlog-to-map-or-spec)).

### Test suites

- Tests are never retried: leave Vitest `retry` and Playwright `retries` at their default of 0 in configs and individual tests (an explicit 0 is fine), and fix a flaky test instead of retrying it.
- Test suites can run concurrently in several checkouts. Each run starts its own servers on ports the operating system assigns and never attaches to a server that is already running, so keep fixed ports and `reuseExistingServer` out of test configuration. The one exception is the [shared Playwright Server container](.patricktree-stack/tooling/config-playwright/README.md#shared-playwright-server-container).
- Heavy suites, such as the E2E suites and the web app component tests, run one at a time on the Mac under the [runtime verification lock](tooling/runtime-verification-lock/README.md): every entry point of a heavy suite takes it, and so does a gate before a heavy step ([ADR 0115](docs/adr/0115-run-one-heavy-test-suite-at-a-time-under-a-runtime-verification-lock.md)). Waiting for the lock is expected: a waiting run prints which command in which checkout holds it, so let it wait, and leave taking the lock to the scripts. Because no other heavy suite competes with it, a timeout in a heavy suite is a real failure to diagnose, not a reason to rerun.
- Tests that exercise Resend use the [Resend stub](qa/resend-stub/README.md), and tests that exercise Sentry the [Sentry stub](qa/sentry-stub/README.md). Only the operator runs the Resend live contract test, `pnpm test:resend-live`, since it sends real email; nothing outside production sends to the real Sentry ([on/off rules](docs/architecture/observability.md#nothing-is-sent-outside-production)).
- Running, updating or debugging an E2E suite: [app E2E](qa/e2e/README.md), [source-material E2E](libs/prepare-source-material/test-e2e/fixtures/README.md), [mobile E2E](qa/mobile-e2e/README.md).

## Generated files

When you commit a new kind of generated file, mark its path `linguist-generated=true` in `.gitattributes`. GitHub then collapses it in pull request diffs, and agent code reviews leave it out of the diff they read (`git diff -- . ':(exclude,attr:linguist-generated=true)'`).

## References

- Creating, reading, triaging or moving an issue or spec: [issue tracker](docs/agents/issue-tracker.md) (Linear for the backlog, GitHub Issues for specifications, tickets and wayfinder maps) and [triage labels](docs/agents/triage-labels.md).
- Adding, updating or editing an agent skill: [Agent skills](docs/agents/skills.md).
- Editing a package: read its `AGENTS.md` first when it has one, such as [`libs/conversion-grants/AGENTS.md`](libs/conversion-grants/AGENTS.md) for that library's source folders and import directions.
