# Agent skills

## Vendored skills

Third-party agent skills are vendored with the skills CLI (`pnpm dlx skills add`): their files live in `.agents/skills/`, `.claude/skills/` holds symlinks to them for Claude Code, and [`skills-lock.json`](../../skills-lock.json) pins each one to an upstream commit; `pnpm dlx skills update --project` moves them to newer commits.

The vendored files stay as upstream wrote them, so oxfmt, markdownlint and Knip skip `.agents/**`, markdownlint also skips the symlinks it would follow under `.claude/skills/` (its [configuration](../../.markdownlint-cli2.mjs) reads their names from `skills-lock.json`), and [`.gitattributes`](../../.gitattributes) marks them generated. Their example code is not part of this monorepo.

## Repository skills

The repository's own skills, such as `/delete-comment`, are plain directories in `.claude/skills/` and are checked like any other file.
