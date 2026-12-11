# UI gallery

The gallery renders the web app's stories for exploration and for the [component tests](../README.md#component-tests-and-visual-coverage), which mount them in Chromium and WebKit through the Docker Playwright Server. These rules keep its stories and tests deterministic in both engines.

## Gallery page

- [`main.tsx`](main.tsx) starts the mock service worker only in the story canvas (`?canvas`). A test that blocks service workers therefore mounts its story on the index, and a mounted story replaces the index: the index renders only after every story module has loaded, which can finish after the mount.
- In a thumbnail frame, every `focus` call passes `preventScroll`, so a story that focuses an element, such as one opening a dialog, does not scroll the thumbnail grid to its frame.
- Resetting a story remounts its frame instead of changing the frame's `src`, which would add a history entry, so that going back would navigate only the frame.
- Hiding the thumbnail strip hides it instead of unmounting it, so showing it again does not reload its frames.

## Development server

- `dev:gallery` runs Vite's experimental full bundle mode (`experimental.bundledDev`), which serves the gallery as one bundle instead of one request per module: about 3,100 requests per page load dropped to under 400, and the visible thumbnails rendered in half the time (measured on 2026-12-02 with Vite 8.3.8). An edit reloads the page.
- In the development server the gallery page is the only entry. The build adds one entry per source module for the component tests, and in full bundle mode those entries made the page fail with plugin-react's "can't detect preamble" error.
- Full bundle mode serves only the bundle and `public/`, so [`vite.config.ts`](vite.config.ts) serves the mock service worker that `msw init` copies into this directory.
- The web app's own development server stays unbundled: in full bundle mode, its first reload moved components into a shared chunk that runs before the entry sets up React Refresh, so every later page load failed with the same error.

## Stories

- A story module creates at most one router, and an account story creates one per mount that starts at the story's path ([account fixtures](../src/ui-gallery/account-fixtures.tsx)). TanStack Router initializes route objects in place, and navigating a router that an earlier story mounted lets that story's still mounted tree react to it.
- A cold-start account story loads every route's code before mounting, and the [landing page story](../src/routes/index.story.tsx) loads its router before mounting, because a route chunk can arrive later than a test's lookup waits. Under a full parallel run, lookups that wait for a route to render, such as in the [Recents story](../src/routes/_shell.recent.story.tsx), wait longer than the default second.
- A native share test keeps the gallery's own mount: the share plugins hand the URL to share intake, and a cold start then opens home, so the page, and with it the pending URL, must stay loaded where the `mount` fixture would load a new one.
- A narration track's URL stays the same across responses for one audiobook, as a stored track's would, and its fragment names the audiobook, so a test tells tracks apart by the audio element's `src` ([`narration-track.ts`](../src/ui-gallery/narration-track.ts)).

## Test techniques

- The player host never attaches its audio element to the document. The [reader test](../src/routes/_shell.audiobooks.$conversionId.test.ts) keeps the first audio element created, which is the host's, since Strict Mode runs state initializers twice and keeps the first result.
- A cancelled animation, such as one a restarted view transition replaces, rejects `finished` with an `AbortError`, so the [Recents test](../src/routes/_shell.recent.test.ts) waits until no animation is still running instead of awaiting the first set.
- The [view transition recorder](../src/test-utils/view-transition-recorder.ts) records whether the bar's named element is `position: sticky`, because iOS Safari cuts the snapshot of a sticky element, and whether the document has a snapshot of its own, which would draw stuck bars too low.
- [`component-test.ts`](../src/test-utils/component-test.ts) types `toHaveScreenshot` as the page's overload: `expect` of a `Locator | Page` is a union of page and locator assertions, whose overloaded methods TypeScript cannot call, and the page's options are a superset of the locator's.
- An account story with `sessionRemovalFails` makes `localStorage` refuse to remove the stored session by giving that one object a prototype whose `removeItem` throws for the session key ([account fixtures](../src/ui-gallery/account-fixtures.tsx)). Assigning `removeItem` on the object would store an item named `removeItem`, because `Storage` turns property writes into items, and patching `Storage.prototype` would break `sessionStorage` too.
