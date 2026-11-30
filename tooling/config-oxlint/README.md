# Cup oxlint configuration

[`oxlint-base.js`](oxlint-base.js) is the repository's oxlint configuration on top of `@patricktree-stack/config-oxlint`; the root [`oxlint.config.ts`](../../oxlint.config.ts) and every package's `oxlint.config.ts` extend it.

- The oxlint VS Code extension reads the `maxWarnings` and `typeAware` options only from the root configuration of the folder opened in VS Code, and setting them in a package's `oxlint.config.ts` breaks the extension ("The `options.typeAware` option is only supported in the root config"). The root `oxlint.config.ts` exists for the extension; packages pass `--type-aware --max-warnings 0` in their lint scripts instead.
- A package configuration or override that sets `no-restricted-imports` replaces the repository's options instead of merging with them. Set it through `restrictImports(...patterns)`, which returns the repository's paths and patterns ahead of the given ones; a package that sets the rule directly silently drops the repository's restrictions.
