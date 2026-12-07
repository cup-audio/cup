# Workspace checks

Tests for invariants that span every workspace package. Every [validation gate](../../AGENTS.md#validation-gates) runs them with the other package tests; run them alone with `pnpm --filter @cup/workspace-checks test`. Turbo never caches them, because they read files in every other package, outside this package's cache inputs.

## Package export check

The [package export test](test/package-exports.test.ts) lists the workspace projects with `pnpm ls --recursive --json --depth -1`, reads each `package.json`, and applies the [rule](src/package-exports.ts) to every project except the repository root and `.patricktree-stack`:

- In `apps/` and `libs/`, a subpath export whose target lies in `src/` is production code, unless the target is a `*.fake.ts` test double. Re-export production code from `.`, or list the subpath with its reason under `cup.subpathExportExceptions` in the same `package.json`.
- An entry in `cup.subpathExportExceptions` that no production subpath export needs fails the check, so stale exceptions do not accumulate.
- A `.` export whose file re-exports other files of the package must be `src/index.ts`.

The check reads a conditional export target only through its `default` condition; extend the supported shape when a package needs another.

Packages in `tooling/` and `qa/` hold no production code, so the check accepts any of their subpath exports. The [system overview](../../docs/architecture/README.md#responsibilities-and-code-boundaries) explains why the rule exists.

## Sentry SDK family check

Sentry's server SDK (`@sentry/cloudflare`) and its client SDK (`@sentry/capacitor` with `@sentry/react`) move on different majors, each with its own `@sentry/core`. The [SDK family test](test/sentry-sdk-families.test.ts) reads every package's dependencies, dev dependencies and peer dependencies and applies the [rule](src/sentry-sdk-families.ts):

- Only `@cup/telemetry.cloudflare` and packages that depend on it may depend on `@sentry/cloudflare`. Other server code that only captures, such as the API server, uses `@sentry/core` from the `sentry-server` catalog.
- Only `@cup/telemetry.browser`, `@cup/web-app` and `@cup/mobile-app` may depend on a client SDK (`@sentry/browser`, `@sentry/capacitor`, `@sentry/react`). The mobile app runs no Sentry code; it declares `@sentry/capacitor` so that `cap sync` adds the SDK's native plugin to the shells.
- No package depends on both families. A Sentry package belongs to the family of its SDK, or of its catalog (`catalog:sentry-server` or `catalog:sentry-client`) for a shared package such as `@sentry/core`. `@sentry/cli`, a build tool, belongs to neither.

The check reads declared dependencies, not import statements: pnpm's strict layout lets a package import only what it declares.

Each family upgrades as a whole: `@sentry/cloudflare` depends on exactly its own `@sentry/core` version, and `@sentry/capacitor` pins its `@sentry/browser` and `@sentry/core` and peers on exactly one `@sentry/react`, so the client family moves only with a `@sentry/capacitor` release.

## Package files check

The [package files test](test/package-files.test.ts) fails when the root `package.json` or any workspace project's `package.json` sets `files`. Cup publishes no package, so the field only drifts from the real layout.

## Module mock isolation check

The shared Vitest configuration runs test files without isolation, so test files that share a worker share loaded modules: a `vi.mock` or `vi.doMock` has no effect in a file once another file in its worker loaded the real module, and the mocks of one file reach modules that another file loads later. Which files share a worker depends on the Mac's core count, so such tests pass on one Mac and fail in a different order on every run on another. The [module mock isolation test](test/module-mock-isolation.test.ts) applies the [rule](src/module-mock-isolation.ts) to every workspace project: when a JavaScript or TypeScript file of a package calls `vi.mock` or `vi.doMock`, each Vitest configuration at the package root (`vitest.config.*` and `vitest.<name>.config.*`) must run test files isolated, whichever files it includes, so that a mock in a setup file counts too.

- The rule parses each file with TypeScript and counts only calls on an identifier named `vi`, so `vi.mocked` and mock calls quoted in strings do not count. The test reads the files Git tracks or would track.
- The test imports each Vitest configuration of a package that mocks modules and hands the rule its `test` options. An unset `test.isolate` counts as isolated, Vitest's default; a configuration that defines `test.projects` fails the check until the rule learns to read each project's isolation.
- Isolation cost nothing measurable in the [API server](../../libs/api-server/AGENTS.md) and the [conversion workflows](../../libs/create-audiobook-from-url-workflow/README.md#tests), whose pages record the timings.

## Workspace configuration

[`pnpm-workspace.yaml`](../../pnpm-workspace.yaml) holds the rest of the repository-wide rules:

- `allowBuilds` keeps install scripts off unless a package needs one. `@sentry/capacitor`'s only checks that the sibling SDK versions match, which the `sentry-client` catalog pins; `@sentry/cli`'s downloads its binary only when the optional platform package is missing. The mobile E2E suite installs its Appium drivers on its first run, never at install time, and WebdriverIO's desktop browser drivers (edgedriver, geckodriver) are never used.
- A `.patricktree-stack` project joins the workspace only when this repository uses it.
- `eslint-plugin-react-you-might-not-need-an-effect` declares eslint as a peer dependency, which oxlint does not need, so a package extension makes it optional.
- `vitest-evals` requires Vitest 5, so the catalog keeps Vitest and its coverage provider on it.
