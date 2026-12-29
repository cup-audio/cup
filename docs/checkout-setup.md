# Set up a checkout

A fresh checkout or worktree needs the shared tooling submodule, its dependencies and two env files with Cloudflare credentials before anything builds. At session start, Claude Code runs the install steps through [`.claude/hooks/session-start.sh`](../.claude/hooks/session-start.sh) unless the checkout already has its dependencies and both env files. At every session start, [`.claude/hooks/disable-zsh-nomatch.sh`](../.claude/hooks/disable-zsh-nomatch.sh) also turns off zsh's NOMATCH option for the Bash tool through `$CLAUDE_ENV_FILE`, so a glob that matches nothing, such as grep's `--include=*.md`, reaches the command unchanged, as in bash, instead of aborting it ([test](../tooling/env-setup/test/disable-zsh-nomatch.test.ts)). A new Mac first needs the tools, keys and logins in [Set up a Mac](mac-setup.md).

## Install

Initialize the shared tooling submodule before installing dependencies:

```sh
git submodule update --init --recursive
pnpm install
```

If the submodule is missing, the preinstall check initializes it and fails; retry `pnpm install`, because pnpm scanned the workspace before the submodule's packages existed.

## Cloudflare credentials

Cloudflare credentials are required for application development, including AI calls. The postinstall check fails until `apps/cloudflare-worker/.env.local` and `libs/narration-source-analysis/.env.evals` contain matching `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_KEY` values. In a linked worktree, postinstall creates missing files from the main checkout's `apps/cloudflare-worker/.env.local`. In a main checkout, configure them after the initial installation attempt and retry:

```sh
node tooling/env-setup/src/cli.ts setup --from /absolute/path/to/existing.env
pnpm install
```

Use an existing credentials file or another checkout’s env file as the source. Alternatively, export `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_KEY` and run setup without `--from`. Setup preserves existing files; both files are ignored by Git. Use Node for this bootstrap step because pnpm can trigger installation before setup.

`pnpm env:check` checks that both files are configured, match, and hold no `SENTRY_AUTH_TOKEN` (the Sentry upload token lives only in `~/.sentryclirc`); postinstall and every [validation gate](../AGENTS.md#validation-gates) also run it. This checks local configuration without making paid API calls.

## Android upload keystore

In a linked worktree, postinstall also copies the Android upload keystore from the main checkout when the main checkout has one and the worktree doesn't. The key is optional: only the operator's Android release builds need it, and neither `env:check` nor any validation gate looks for it ([release builds](../apps/mobile-app/docs/release.md)).

## Worker types

Worker types (`worker-configuration.d.ts`) are generated, not committed: postinstall writes them, and so does the task that [declaration builds](declaration-builds.md) describes. If your editor reports missing Worker types, run `pnpm cf-typegen`.

## Connect to Linear over MCP (optional)

Open the repository root in your client. If Linear is already connected, skip this setup.

- **Codex** (`.codex/config.toml`): Trust the checkout, then run `codex mcp login linear` from the repository root.
- **Claude Code** (`.mcp.json`): Approve the project server when prompted, then run `/mcp` and select `linear`.
- **Pi Roam** (`.pi/mcp.json`): In the project's **Settings → mcp.json**, enable **The project's file**. Review the file first: project MCP files can also start local programs.

Sign in with your own Linear account and authorize access to `cup-audio`. To check the connection, ask your assistant to list the five most recent issues for team `CUP`.
