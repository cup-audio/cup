# Pull request artifacts

A pull request artifact is a Markdown or HTML document attached to a pull request, in its **Artifacts** tab, and tied to one commit ([GitHub's guide](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/adding-artifacts-to-a-pull-request), verified 2026-12-16). Cup's agents publish two kinds: validation gate runs and visual evidence. Artifacts are in GitHub's public preview: a reader sees the tab only with the **Pull Request Artifacts** feature preview turned on under their profile picture, and the API may change. So the pull request comments the [pull request flow](../../AGENTS.md#pull-request-flow) asks for stay the record of each gate run, and an artifact is the reviewer's view of the latest one ([ADR 0020](../adr/0020-validate-in-three-local-gates-that-trust-the-turbo-cache.md)).

Publishing writes shared content on GitHub. Before publishing, read every file you send and leave out secrets, tokens, real listener data and anything from `.env.local`.

## Gate runs

Every gate run records its summary and commit in the checkout, and `pnpm gate:publish review` or `pnpm gate:publish merge` publishes the last recorded run to the branch's open pull request as the artifact `review-gate` or `merge-gate`, tied to the commit the gate ran on. Publish right after posting the same summary as a comment, pass or fail wherever the flow asks for the comment. The [gate runner](../../tooling/validation-gates/README.md#publish-a-run) says what it refuses. Publishing under the same name adds a version to the artifact whenever the summary or commit changed, so earlier runs stay in its history; publishing the same run again adds none (verified 2026-12-16 on [#594](https://github.com/cup-audio/cup/pull/594)).

## Visual evidence

When a change alters what a listener sees, publish screenshots of it as the artifact `visual-evidence`, so the reviewer can judge the change without running it. For a change to an existing screen, show it before and after; for a new screen, after. Take the screenshots from the running app or the [UI gallery](../../apps/web-app/ui-gallery/README.md), at the viewports the change affects, keep them out of the repository, and describe each one in a short Markdown report:

```sh
gh pr-artifact publish PULL-REQUEST-URL --name visual-evidence --body-file report.md --attach before.png --attach after.png
```

The report references each file by a relative path, such as `![Recents before](./before.png)`, and `--attach` uploads it; images up to 10 MB and videos up to 100 MB are accepted. Republishing after a new push replaces the artifact's content and ties it to the new head. A refreshed screenshot baseline is not visual evidence on its own: the baseline diff already shows it.

## Setup

`pnpm gate:publish` needs only `gh` signed in with the `repo` scope. Visual evidence needs GitHub's CLI extension, installed once per Mac with `gh extension install github/gh-pr-artifact` ([Set up a Mac](../mac-setup.md#prepare-the-checkout)).
