# Prepare source material

This library loads a publisher's source page in a browser and turns it into the source material, source title, source subtitle, declared language and cover image declaration that preparation continues with. [Conversion](../../docs/architecture/conversion.md#preparation) describes the visible headline, screen-reader-only content, source subtitle and [cover image](../../docs/architecture/conversion.md#cover-image) rules; the [recorded source pages](test-e2e/fixtures/README.md) replay real publishers in the source-material E2E suite. Publisher pages are untrusted: the library keeps only what a page's bytes and the recorded fixtures prove.

## Source pages

- [Source preparation](src/prepare-source-material.ts) keeps the static load unless the rendered load has more than `BETTER_SOURCE_MATERIAL_TEXT_FACTOR` (1.1) times its text, because rendering often adds small dynamic counters and page chrome. Each load detects its own source subtitle, and the declared language comes from the kept load, so both always belong to the kept HTML.
- Each load reads the content type of the last main-frame navigation response before waiting for page content, and throws `UnsupportedContentTypeError` with the media type when a successful response is not HTML. It listens for the response because Chromium turns a PDF navigation into a download, so `goto` throws without returning one. Source preparation throws that error, not the aggregate of both loads, so the workflow can tell it apart.
- The cover image declaration comes from the rendered load whichever load is kept; `SOURCE_PAGE_JAVASCRIPT_MODES` runs it last.
- The browser serializes the functions that mark the visible headline and screen-reader-only content into the page, so they must stay self-contained. Visually hidden headings keep a one-pixel box, so a visible headline must be larger. An element with `display: contents` has no box of its own, so only its children are measured; a zero-size wrapper of an absolutely positioned label shows its content, while `.sr-only` variants all clip it through `overflow`, `clip` or `clip-path`.
- The loaded `bodyHtml` lacks the head and cleanup drops body scripts, so metadata descriptions are read from the head and body before cleanup.
- Open Graph uses `property`, while Twitter cards and many publishers use `name` for either; the [HTML tree helpers](src/html-tree.ts) read both.
- parse5 keeps a `<template>`'s content in a separate document fragment, so every walk goes through one child-element helper that treats it alike.
- Source-page cookies are validated without exposing cookie values in errors ([source-page cookies](../create-audiobook-from-url-workflow/src/source-page-cookies.ts)).

## Source subtitle

[Source subtitle detection](src/source-subtitle.ts):

- Each `class`, `itemprop` or `data-*` word that marks a candidate or its wrapper is proven by a recorded source page; add a word only with a fixture that needs it.
- A block whose words beside digits are all English or German month and weekday names and their abbreviations, clock words or English ordinal suffixes is a date. So is a block holding nothing but `<time>` elements and separators, while a standfirst that mentions a date in an inline `<time>` stays a candidate.
- Declared descriptions come from the `description` of each top-level and `@graph` JSON-LD entity, since nested entities describe others; malformed JSON-LD declares nothing.

## Cover images

- Only metadata declarations are read. Each candidate keeps the alternative text declared for it, and an unusable declaration, such as an embedded image, falls through to the next. A page can declare several `og:image`s, and only the first one's structured properties (`og:image:secure_url`, `og:image:alt`) are read, so a later image's never describe it. The secure variant is preferred and names the same image.
- A declaration travels in a workflow step result, so its size stays bounded.
- [Cover image loading](src/load-cover-image.ts) requests the image as a browser navigation, so it carries the browser's network identity, the source page as referrer and the cookies configured for its host. A navigation asks for a document by default, so it sends an image `Accept` header for publishers that negotiate.
- The navigation resolves at commit with the body unread, so an oversized image is refused by its declared length before the browser buffers it; the declared length is optional and unverified, so the read body is checked again.
- An animated image is kept as it is; a surface decides how to show it.
- A refusal is an expected outcome that retrying cannot change and is returned; transport failures and timeouts throw.
