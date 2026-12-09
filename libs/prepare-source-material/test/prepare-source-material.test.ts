import { expect, test, vi } from "vitest";

import {
  assertPublicSourceUrl,
  type Browser,
  cleanAudiobookSourceMaterialHtml,
  extractCoverImageDeclaration,
  loadPublicSourcePage,
  prepareLoadedSourcePage,
  prepareSourceMaterial,
  UnsupportedContentTypeError,
} from "#src/prepare-source-material.ts";

const SOURCE_URL = "https://publisher.example/story";
const UNUSED_BROWSER = {
  newPage: () => Promise.reject(new Error("The test source-page loader should be used")),
} satisfies Browser;

test("recursively removes empty elements while preserving meaningful leaf elements", () => {
  const sourcePageHtml = `
    <title>Browser title with site suffix</title>
    <main>
      <ad-container>
        <ad-slot></ad-slot>
      </ad-container>
      <div>
        <span> </span>
      </div>
      <script>document.body.dataset.executed = "true";</script>
      <style>.advertisement { display: none; }</style>
      <noscript>Enable JavaScript to continue</noscript>
      <svg><title>Decorative icon</title></svg>
      <figure><img src="chart.jpg" alt="A chart" /></figure>
      <nav><a href="/section">Section navigation</a></nav>
      <form><input name="email" /><button>Subscribe</button></form>
      <h1>The source title</h1>
      <p>Relevant source text</p>
      <div><img src="cover.jpg" alt="Source cover" /></div>
      <footer>Legal information</footer>
    </main>
  `;
  const html = cleanAudiobookSourceMaterialHtml(sourcePageHtml);
  expect(html).not.toContain("ad-container");
  expect(html).not.toContain("ad-slot");
  expect(html).not.toContain("<span");
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<style");
  expect(html).not.toContain("<noscript");
  expect(html).not.toContain("<svg");
  expect(html).not.toContain("<figure");
  expect(html).not.toContain("<nav");
  expect(html).not.toContain("<form");
  expect(html).not.toContain("<input");
  expect(html).not.toContain("<button");
  expect(html).not.toContain("<footer");
  expect(html).not.toContain("chart.jpg");
  expect(html).toContain("<p>Relevant source text</p>");
  expect(html).toContain('<img src="cover.jpg" alt="Source cover">');
});

test("removes comments and role-based page controls while preserving article attributes", () => {
  const html = cleanAudiobookSourceMaterialHtml(
    '<article class="layout"><!-- tracking --><div role="navigation">Home</div><div role="search">Search</div><p class="body" style="color:red">Read <a href="/source" title="Source">this</a>.</p><template><!-- hidden --><nav>Menu</nav><p>Template text</p></template></article>',
  );

  expect(html).toBe(
    '<article class="layout"><p class="body" style="color:red">Read <a href="/source" title="Source">this</a>.</p><template><p>Template text</p></template></article>',
  );
});

test.each([
  "http://127.0.0.1/source",
  "http://10.1.2.3/source",
  "http://169.254.169.254/latest/meta-data",
  "http://[::1]/source",
  "https://metadata.google.internal/",
  "https://service.local/source",
])("blocks non-public source destination %s", (url) => {
  expect(() => assertPublicSourceUrl(url)).toThrow("not public");
});

test("allows a public HTTPS source destination", () => {
  expect(() => assertPublicSourceUrl(SOURCE_URL)).not.toThrow();
});

test("waits for rendered narration content without requiring an h1", async () => {
  let bodyHtml = '<div id="__next"></div>';
  let documentTitle = "";
  const renderedParagraphs = [
    "The first complete source paragraph contains enough narration text to distinguish it from a loading shell.",
    "The second complete paragraph makes the rendered source ready even though this page intentionally has no level-one heading.",
  ] as const;
  let narrationBlocks: Array<{ textContent: string }> = [{ textContent: "Loading source content" }];
  const contentRoot = {
    querySelector: () => narrationBlocks[0],
    querySelectorAll: () =>
      narrationBlocks.map((block) => ({
        ...block,
        closest: () => null,
      })),
  };
  const browser = {
    newPage: () =>
      Promise.resolve({
        on: () => undefined,
        route: () => Promise.resolve(),
        context: () => ({ addCookies: () => Promise.resolve() }),
        goto: (_url: string, options: { waitUntil: string }) => {
          if (options.waitUntil !== "domcontentloaded") {
            throw new Error("Background requests did not become idle");
          }

          return Promise.resolve({ status: () => 200, url: () => SOURCE_URL });
        },
        evaluate: async () => {},
        waitForFunction: (pageFunction, options) => {
          documentTitle = "Rendered document | Publisher";
          vi.stubGlobal("document", {
            body: contentRoot,
            querySelector: () => null,
            querySelectorAll: () => [contentRoot],
            title: documentTitle,
          });

          try {
            expect(pageFunction(options)).toBe(false);
            narrationBlocks = renderedParagraphs.map((textContent) => ({ textContent }));
            expect(pageFunction(options)).toBe(true);
            bodyHtml = `<main>${renderedParagraphs.map((paragraph) => `<p>${paragraph}</p>`).join("")}</main>`;
            return Promise.resolve();
          } finally {
            vi.unstubAllGlobals();
          }
        },
        locator: () => ({
          innerHTML: () => Promise.resolve(bodyHtml),
          getAttribute: () => Promise.resolve(null),
        }),
        title: () => Promise.resolve(documentTitle),
        close: () => Promise.resolve(),
      }),
  } satisfies Browser;

  await expect(
    loadPublicSourcePage({ browser, javaScriptEnabled: true, url: SOURCE_URL }),
  ).resolves.toEqual({
    bodyHtml:
      "<main><p>The first complete source paragraph contains enough narration text to distinguish it from a loading shell.</p><p>The second complete paragraph makes the rendered source ready even though this page intentionally has no level-one heading.</p></main>",
    documentTitle: "Rendered document | Publisher",
    metadataDescriptions: [],
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });
});

test("takes the source title from the visible headline and cuts the source material there", () => {
  const sourceMaterial = prepareLoadedSourcePage({
    bodyHtml: `<h1 class="hidden">Hidden page heading</h1><main><p class="kicker">Kicker</p><header><a href="/hub">Hub</a><h1 class="title" data-cup-visible-heading>  The visible
      headline </h1><p>Summary line</p></header><p>First paragraph.</p></main>`,
    documentTitle: "Document title | Publisher",
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><header><p>Summary line</p></header><p>First paragraph.</p></main>",
    title: "The visible headline",
  });
});

test("removes every visible headline mark from the source material", () => {
  const { html } = prepareLoadedSourcePage({
    bodyHtml:
      "<main><h1 data-cup-visible-heading>Visible headline</h1><p>First paragraph.</p><h1 data-cup-visible-heading>Later heading</h1><p>Second paragraph.</p></main>",
    documentTitle: "Document title",
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(html).toBe(
    "<main><p>First paragraph.</p><h1>Later heading</h1><p>Second paragraph.</p></main>",
  );
});

test("removes screen-reader-only content from the source material", () => {
  const { html } = prepareLoadedSourcePage({
    bodyHtml:
      '<main><h1 data-cup-visible-heading>Visible headline</h1><p>We paused <a href="/training">internal training⁠<span data-cup-screen-reader-only>(opens in a new window)</span></a> for now.</p></main>',
    documentTitle: "Document title",
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(html).toBe(
    '<main><p>We paused <a href="/training">internal training⁠</a> for now.</p></main>',
  );
});

test("leaves screen-reader-only content out of the source title", () => {
  const { title } = prepareLoadedSourcePage({
    bodyHtml:
      "<main><h1 data-cup-visible-heading>Visible headline<span data-cup-screen-reader-only>, article</span></h1><p>First paragraph.</p></main>",
    documentTitle: "Document title",
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(title).toBe("Visible headline");
});

test("falls back to the document title and cuts nothing without a visible headline", () => {
  const bodyHtml = "<main><p>Kicker</p><h1>Hidden heading</h1><p>First paragraph.</p></main>";

  expect(
    prepareLoadedSourcePage({
      bodyHtml,
      documentTitle: " Document title | Publisher ",
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    }),
  ).toEqual({
    fetchedUrl: SOURCE_URL,
    html: bodyHtml,
    title: "Document title | Publisher",
  });
});

test("detects a source subtitle that equals a metadata description and removes it", () => {
  const sourceMaterial = prepareLoadedSourcePage({
    bodyHtml: `<main><header><h1 data-cup-visible-heading>Source title</h1><div class="lead"><p class="text-lg">  A short
      summary line. </p></div></header><p>First paragraph.</p></main>`,
    documentTitle: "Source title | Publisher",
    metadataDescriptions: ["A teaser", "A short summary line."],
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><p>First paragraph.</p></main>",
    title: "Source title",
    subtitle: "A short summary line.",
  });
});

test.each([
  ["a class word on the candidate", '<p class="hero__summary">Summary line</p>'],
  ["an itemprop word on the candidate", '<p itemprop="description">Summary line</p>'],
  ["a data attribute word on the candidate", '<p data-qa="subheadline">Summary line</p>'],
  ["a camelCase class word on the candidate", '<p class="ArticleSubtitle">Summary line</p>'],
  ["a class word on the wrapper", '<div class="ArtDesc GNDescCopy"><p>Summary line</p></div>'],
])("detects a source subtitle marked by %s", (_description, subtitleHtml) => {
  const sourceMaterial = prepareLoadedSourcePage({
    bodyHtml: `<main><h1 data-cup-visible-heading>Source title</h1>${subtitleHtml}<p>First paragraph.</p></main>`,
    documentTitle: "Source title | Publisher",
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><p>First paragraph.</p></main>",
    title: "Source title",
    subtitle: "Summary line",
  });
});

test.each([
  ["a word that only contains a subtitle word", '<p class="descendant">Teaser line</p>'],
  ["a subtitle word on an attribute that is not inspected", '<p id="summary">Teaser line</p>'],
])("detects no source subtitle for %s", (_description, candidateHtml) => {
  const bodyHtml = `<main><h1 data-cup-visible-heading>Source title</h1>${candidateHtml}<p>First paragraph.</p></main>`;

  expect(
    prepareLoadedSourcePage({
      bodyHtml,
      documentTitle: "Source title",
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    }),
  ).toEqual({
    fetchedUrl: SOURCE_URL,
    html: `<main>${candidateHtml}<p>First paragraph.</p></main>`,
    title: "Source title",
  });
});

test.each([
  ["a block of only a time element", '<time datetime="2026-01-09">Jan 09, 2026</time>'],
  [
    "a block of time elements and separators",
    '<time datetime="2026-01-09">Jan 09, 2026</time> · <time datetime="2026-01-10">Jan 10</time>',
  ],
  ["an English date", "January 9, 2026"],
  ["a German date", "28. Oktober 2026, 09:00"],
  ["a numeric date", "2026-10-28"],
  ["a block starting with By", "By Jane Doe"],
  ["a block starting with Author:", "<span>Author:</span> Jane Doe"],
  [
    "a block of author links",
    '<a href="/authors/jane-doe">Jane Doe</a> and <a rel="author" href="/team/john">John Roe</a>',
  ],
])("skips %s before the source subtitle candidate", (_description, blockHtml) => {
  const sourceMaterial = prepareLoadedSourcePage({
    bodyHtml: `<main><h1 data-cup-visible-heading>Source title</h1><p>${blockHtml}</p><p>Summary line</p><p>First paragraph.</p></main>`,
    documentTitle: "Source title",
    metadataDescriptions: ["Summary line"],
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: `<main><p>${blockHtml}</p><p>First paragraph.</p></main>`,
    title: "Source title",
    subtitle: "Summary line",
  });
});

test("detects a source subtitle that only mentions a date in an inline time element", () => {
  const sourceMaterial = prepareLoadedSourcePage({
    bodyHtml:
      '<main><h1 data-cup-visible-heading>Source title</h1><p class="summary">What changed after the vote on <time datetime="2026-01-09">January 9</time>.</p><p>First paragraph.</p></main>',
    documentTitle: "Source title",
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><p>First paragraph.</p></main>",
    title: "Source title",
    subtitle: "What changed after the vote on January 9.",
  });
});

test.each(["article-author", "byline", "PostDate"])(
  "skips a block whose class names it %s before the source subtitle candidate",
  (className) => {
    const sourceMaterial = prepareLoadedSourcePage({
      bodyHtml: `<main><h1 data-cup-visible-heading>Source title</h1><p class="${className}">Jane Doe, Publisher</p><p class="summary">Summary line</p></main>`,
      documentTitle: "Source title",
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    });

    expect(sourceMaterial.subtitle).toBe("Summary line");
  },
);

test("detects no source subtitle when the candidate repeats the source title", () => {
  const sourceMaterial = prepareLoadedSourcePage({
    bodyHtml:
      '<main><h1 data-cup-visible-heading>Source title</h1><p class="summary">Source  title</p><p>First paragraph.</p></main>',
    documentTitle: "Source title",
    metadataDescriptions: ["Source title"],
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: '<main><p class="summary">Source  title</p><p>First paragraph.</p></main>',
    title: "Source title",
  });
});

test("detects no source subtitle when the metadata description only nearly equals the candidate", () => {
  const sourceMaterial = prepareLoadedSourcePage({
    bodyHtml:
      "<main><h1 data-cup-visible-heading>Source title</h1><p>Polls show tight races, making it hard to tell.</p><p>First paragraph.</p></main>",
    documentTitle: "Source title",
    metadataDescriptions: ["Polls show tight races, making it difficult to tell."],
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(sourceMaterial.subtitle).toBeUndefined();
  expect(sourceMaterial.html).toContain("Polls show tight races");
});

test("tries no further block when the first candidate is not a source subtitle", () => {
  const sourceMaterial = prepareLoadedSourcePage({
    bodyHtml:
      '<main><h1 data-cup-visible-heading>Source title</h1><p id="siteSub">From the free encyclopedia</p><p class="summary">Summary line</p></main>',
    documentTitle: "Source title",
    metadataDescriptions: ["Summary line"],
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: '<main><p id="siteSub">From the free encyclopedia</p><p class="summary">Summary line</p></main>',
    title: "Source title",
  });
});

test("skips a visible headline that names the site and takes the source title from page metadata", () => {
  expect(
    prepareLoadedSourcePage({
      bodyHtml:
        "<header><h1 data-cup-visible-heading>Example Weblog</h1></header><main><p>First paragraph.</p></main>",
      documentTitle: "Post title | Example Weblog",
      metadataTitle: "Post title",
      siteName: "Example Weblog",
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    }),
  ).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><p>First paragraph.</p></main>",
    title: "Post title",
  });
});

test.each([
  '<h1 data-cup-visible-heading><a href="/">Site name</a></h1>',
  '<h1 data-cup-visible-heading><a href="https://publisher.example/?ref=logo">Site name</a></h1>',
  '<a href="/"><h1 data-cup-visible-heading>Site name</h1></a>',
])("skips a visible headline that links to the front page: %s", (siteHeadingHtml) => {
  expect(
    prepareLoadedSourcePage({
      bodyHtml: `<header>${siteHeadingHtml}<a href="/about">About</a></header><main><p>Kicker</p><h1 data-cup-visible-heading>Article headline</h1><p>First paragraph.</p></main>`,
      documentTitle: "Document title",
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    }),
  ).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><p>First paragraph.</p></main>",
    title: "Article headline",
  });
});

test("keeps a visible headline that links to the article itself", () => {
  const { title } = prepareLoadedSourcePage({
    bodyHtml:
      '<main><h1 data-cup-visible-heading><a href="/story">Article headline</a></h1><p>First paragraph.</p></main>',
    documentTitle: "Document title",
    siteName: "Publisher",
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(title).toBe("Article headline");
});

test.each([
  {
    bodyHtml:
      '<main><h1 data-cup-visible-heading><a href="/">Front page headline</a></h1><p>First paragraph.</p></main>',
    fetchedUrl: "https://publisher.example/",
  },
  {
    bodyHtml:
      '<main><a href="/"><h1 data-cup-visible-heading>Front page headline</h1><p>Teaser.</p></a><p>First paragraph.</p></main>',
    fetchedUrl: SOURCE_URL,
  },
])(
  "keeps a visible headline linking to the front page that is not a site heading: $bodyHtml",
  ({ bodyHtml, fetchedUrl }) => {
    const { title } = prepareLoadedSourcePage({
      bodyHtml,
      documentTitle: "Document title",
      fetchedUrl,
      responseStatus: 200,
    });

    expect(title).toBe("Front page headline");
  },
);

test.each([
  ["Post title | Example Weblog", "Post title"],
  ["Example Weblog — Post title", "Post title"],
  ["Post title - with a dash | Example Weblog", "Post title - with a dash"],
  ["Example Weblog", "Example Weblog"],
])(
  "takes the document title %j without the site name as source title without page metadata title",
  (documentTitle, expectedTitle) => {
    const { title } = prepareLoadedSourcePage({
      bodyHtml: "<main><p>First paragraph.</p></main>",
      documentTitle,
      siteName: "Example Weblog",
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    });

    expect(title).toBe(expectedTitle);
  },
);

test("prefers the document title over a page metadata title that names the site", () => {
  const { title } = prepareLoadedSourcePage({
    bodyHtml: "<main><p>First paragraph.</p></main>",
    documentTitle: "Post title | Example’s Weblog",
    metadataTitle: "Example's weblog",
    siteName: "Example’s Weblog",
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(title).toBe("Post title");
});

test("leaves the subtitle field absent when the page has no source subtitle", () => {
  const sourceMaterial = prepareLoadedSourcePage({
    bodyHtml: "<main><h1 data-cup-visible-heading>Source title</h1><p>First paragraph.</p></main>",
    documentTitle: "Source title",
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });

  expect(sourceMaterial).not.toHaveProperty("subtitle");
});

test("detects no source subtitle without a visible headline", () => {
  const bodyHtml = '<main><h1>Hidden heading</h1><p class="summary">Summary line</p></main>';

  expect(
    prepareLoadedSourcePage({
      bodyHtml,
      documentTitle: "Document title",
      metadataDescriptions: ["Summary line"],
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    }),
  ).toEqual({ fetchedUrl: SOURCE_URL, html: bodyHtml, title: "Document title" });
});

test("uses the JavaScript-rendered source page when the static page has no source content", async () => {
  const javaScriptModes: boolean[] = [];

  const sourceMaterial = await prepareSourceMaterial({
    browser: UNUSED_BROWSER,
    url: SOURCE_URL,
    loadSourcePage: async ({ javaScriptEnabled }) => {
      javaScriptModes.push(javaScriptEnabled);

      return javaScriptEnabled
        ? {
            bodyHtml:
              "<main><h1 data-cup-visible-heading>Rendered document</h1><p>Complete source text.</p></main>",
            documentTitle: "Rendered document | Publisher",
            fetchedUrl: SOURCE_URL,
            responseStatus: 200,
          }
        : {
            bodyHtml: '<div id="__next"></div>',
            documentTitle: "",
            fetchedUrl: SOURCE_URL,
            responseStatus: 200,
          };
    },
  });

  expect(javaScriptModes).toEqual([false, true]);
  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><p>Complete source text.</p></main>",
    title: "Rendered document",
  });
});

test("rejects an HTTP error page even when it has an document-style title", async () => {
  await expect(
    prepareSourceMaterial({
      browser: UNUSED_BROWSER,
      url: SOURCE_URL,
      loadSourcePage: async ({ javaScriptEnabled }) =>
        javaScriptEnabled
          ? {
              bodyHtml: "<main><h1>Access Denied</h1><p>Reference number 123.</p></main>",
              documentTitle: "Access Denied",
              fetchedUrl: SOURCE_URL,
              responseStatus: 403,
            }
          : {
              bodyHtml: '<div id="__next"></div>',
              documentTitle: "",
              fetchedUrl: SOURCE_URL,
              responseStatus: 200,
            },
    }),
  ).rejects.toThrow("Expected the source page to have a title");
});

test("uses the source page with more source content when both loads are usable", async () => {
  const sourceMaterial = await prepareSourceMaterial({
    browser: UNUSED_BROWSER,
    url: SOURCE_URL,
    loadSourcePage: async ({ javaScriptEnabled }) =>
      javaScriptEnabled
        ? {
            bodyHtml:
              "<main><h1 data-cup-visible-heading>Rendered document</h1><p>First paragraph.</p><p>Second paragraph.</p></main>",
            documentTitle: "Rendered document | Publisher",
            fetchedUrl: SOURCE_URL,
            responseStatus: 200,
          }
        : {
            bodyHtml:
              "<main><h1 data-cup-visible-heading>Static document</h1><p>Preview.</p></main>",
            documentTitle: "Static document | Publisher",
            fetchedUrl: SOURCE_URL,
            responseStatus: 200,
          },
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><p>First paragraph.</p><p>Second paragraph.</p></main>",
    title: "Rendered document",
  });
});

test.each([
  [false, "Static summary"],
  [true, "Rendered summary"],
])(
  "keeps the source subtitle of the source material it picks (rendered load has more text: %s)",
  async (hasRenderedLoadMoreText, expectedSubtitle) => {
    const paragraphs = "<p>First paragraph.</p><p>Second paragraph.</p>";
    const sourceMaterial = await prepareSourceMaterial({
      browser: UNUSED_BROWSER,
      url: SOURCE_URL,
      loadSourcePage: async ({ javaScriptEnabled }) => ({
        bodyHtml: `<main><h1 data-cup-visible-heading>Source title</h1><p class="summary">${javaScriptEnabled ? "Rendered summary" : "Static summary"}</p>${hasRenderedLoadMoreText === javaScriptEnabled ? paragraphs : "<p>Preview.</p>"}</main>`,
        documentTitle: "Source title | Publisher",
        fetchedUrl: SOURCE_URL,
        responseStatus: 200,
      }),
    });

    expect(sourceMaterial).toEqual({
      fetchedUrl: SOURCE_URL,
      html: `<main>${paragraphs}</main>`,
      title: "Source title",
      subtitle: expectedSubtitle,
    });
  },
);

test("keeps the static source page when rendering adds only dynamic page chrome", async () => {
  const staticSourceMaterialHtml =
    "<article><p>This complete source paragraph contains enough narration text to make a small dynamic posting count immaterial when the two source pages are compared.</p><ul><li>Open comments</li></ul></article>";
  const staticBodyHtml = staticSourceMaterialHtml.replace(
    "<article>",
    "<article><h1 data-cup-visible-heading>Source title</h1>",
  );
  const sourceMaterial = await prepareSourceMaterial({
    browser: UNUSED_BROWSER,
    url: SOURCE_URL,
    loadSourcePage: async ({ javaScriptEnabled }) => ({
      bodyHtml: javaScriptEnabled
        ? staticBodyHtml.replace("Open comments", "Open comments · 998 postings")
        : staticBodyHtml,
      documentTitle: "Source title | Publisher",
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    }),
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: staticSourceMaterialHtml,
    title: "Source title",
  });
});

test("uses the static source page when the JavaScript-enabled load fails", async () => {
  const sourceMaterial = await prepareSourceMaterial({
    browser: UNUSED_BROWSER,
    url: SOURCE_URL,
    loadSourcePage: ({ javaScriptEnabled }) => {
      if (javaScriptEnabled) {
        throw new Error("Rendered page load failed");
      }

      return Promise.resolve({
        bodyHtml:
          "<main><h1 data-cup-visible-heading>Static document</h1><p>Complete source text.</p></main>",
        documentTitle: "Static document | Publisher",
        fetchedUrl: SOURCE_URL,
        responseStatus: 200,
      });
    },
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><p>Complete source text.</p></main>",
    title: "Static document",
  });
});

test.each([
  undefined,
  [{ name: "consent", value: "yes", domain: ".publisher.example", path: "/" }],
])("installs configured cookies before both source-page navigations: %j", async (cookies) => {
  const modes: boolean[] = [];
  const browser = {
    newPage: async ({ javaScriptEnabled }) => {
      modes.push(javaScriptEnabled);
      let installedCookies: unknown = [];
      return {
        on: () => undefined,
        route: async () => {},
        context: () => ({
          addCookies: async (values) => {
            installedCookies = values;
          },
        }),
        goto: async () => {
          expect(installedCookies).toEqual(cookies ?? []);
          return { status: () => 200, url: () => SOURCE_URL };
        },
        evaluate: async () => {},
        waitForFunction: async () => {},
        locator: () => ({
          innerHTML: async () => "<p>Source content</p>",
          getAttribute: async () => null,
        }),
        title: async () => "Source title",
        close: async () => {},
      };
    },
  } satisfies Browser;

  await expect(
    prepareSourceMaterial({
      browser,
      url: SOURCE_URL,
      ...(cookies === undefined ? {} : { cookies }),
    }),
  ).resolves.toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<p>Source content</p>",
    title: "Source title",
  });
  expect(modes).toEqual([false, true]);
});

test("prefers the secure Open Graph image and reads its alternative text", () => {
  expect(
    extractCoverImageDeclaration(
      `
        <meta name="twitter:image" content="https://cdn.publisher.example/twitter.jpg" />
        <meta property="og:image" content="http://cdn.publisher.example/cover.jpg" />
        <meta property="og:image:secure_url" content="https://cdn.publisher.example/cover.jpg" />
        <meta property="og:image:alt" content="  A lighthouse   at dusk " />
        <meta property="og:image" content="https://cdn.publisher.example/second.jpg" />
      `,
      SOURCE_URL,
    ),
  ).toEqual({
    url: "https://cdn.publisher.example/cover.jpg",
    alternativeText: "A lighthouse at dusk",
  });
});

test("falls back to the Twitter card image and resolves it against the source page", () => {
  expect(
    extractCoverImageDeclaration(
      '<meta name="twitter:image" content="/images/cover.png"><meta name="twitter:image:alt" content="A chart">',
      SOURCE_URL,
    ),
  ).toEqual({ url: "https://publisher.example/images/cover.png", alternativeText: "A chart" });
});

test("uses only the first Open Graph image's own properties", () => {
  expect(
    extractCoverImageDeclaration(
      `
        <meta property="og:image" content="https://cdn.publisher.example/first.jpg" />
        <meta property="og:image" content="http://cdn.publisher.example/second.jpg" />
        <meta property="og:image:secure_url" content="https://cdn.publisher.example/second.jpg" />
        <meta property="og:image:alt" content="The second image" />
      `,
      SOURCE_URL,
    ),
  ).toEqual({ url: "https://cdn.publisher.example/first.jpg" });
});

test("falls through to the Twitter card image when the Open Graph image is unusable", () => {
  expect(
    extractCoverImageDeclaration(
      `
        <meta property="og:image" content="data:image/png;base64,iVBORw0KGgo=" />
        <meta property="og:image:alt" content="An embedded image" />
        <meta name="twitter:image" content="https://cdn.publisher.example/card.jpg" />
        <meta name="twitter:image:alt" content="A card image" />
      `,
      SOURCE_URL,
    ),
  ).toEqual({ url: "https://cdn.publisher.example/card.jpg", alternativeText: "A card image" });
});

test.each([
  ["no image metadata", '<meta property="og:title" content="A title">'],
  ["an empty declaration", '<meta property="og:image" content=" ">'],
  ["an embedded image", '<meta property="og:image" content="data:image/png;base64,iVBORw0KGgo=">'],
  ["an unparsable URL", '<meta property="og:image" content="https://">'],
  [
    "an oversized URL",
    `<meta property="og:image" content="https://cdn.publisher.example/${"a".repeat(2048)}">`,
  ],
])("declares no cover image for %s", (_description, headHtml) => {
  expect(extractCoverImageDeclaration(headHtml, SOURCE_URL)).toBeUndefined();
});

test("takes the cover image from the rendered load even when the static load wins on text", async () => {
  const sourceMaterial = await prepareSourceMaterial({
    browser: UNUSED_BROWSER,
    url: SOURCE_URL,
    loadSourcePage: async ({ javaScriptEnabled }) => ({
      bodyHtml:
        "<main><h1 data-cup-visible-heading>Source title</h1><p>Complete source text.</p></main>",
      documentTitle: "Source title | Publisher",
      coverImage: {
        url: javaScriptEnabled
          ? "https://cdn.publisher.example/article.jpg"
          : "https://cdn.publisher.example/site-default.jpg",
      },
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    }),
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<main><p>Complete source text.</p></main>",
    title: "Source title",
    coverImage: { url: "https://cdn.publisher.example/article.jpg" },
  });
});

test("keeps the static load's cover image when the rendered load declares none", async () => {
  const sourceMaterial = await prepareSourceMaterial({
    browser: UNUSED_BROWSER,
    url: SOURCE_URL,
    loadSourcePage: async ({ javaScriptEnabled }) => ({
      bodyHtml:
        "<main><h1 data-cup-visible-heading>Source title</h1><p>Complete source text.</p></main>",
      documentTitle: "Source title | Publisher",
      ...(javaScriptEnabled
        ? {}
        : { coverImage: { url: "https://cdn.publisher.example/static.jpg" } }),
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    }),
  });

  expect(sourceMaterial.coverImage).toEqual({ url: "https://cdn.publisher.example/static.jpg" });
});

test("reads the metadata descriptions from the loaded page's head and body", async () => {
  const browser = {
    newPage: async () => ({
      on: () => undefined,
      route: async () => {},
      context: () => ({ addCookies: async () => {} }),
      goto: async () => ({ status: () => 200, url: () => SOURCE_URL }),
      evaluate: async () => {},
      waitForFunction: async () => {},
      locator: (selector) => ({
        innerHTML: async () =>
          selector === "head"
            ? `
              <meta property="og:description" content="Open Graph  description">
              <meta name="description" content="Page description">
              <meta name="twitter:description" content="Twitter description">
              <meta property="og:title" content="Not a description">
              <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"NewsArticle","description":"Graph description","publisher":{"description":"Publisher description"}}]}</script>
              <script type="application/ld+json">{ invalid JSON</script>
            `
            : `
              <script type="application/ld+json">[{"@type":"Article","description":"JSON-LD description"}]</script>
              <meta itemprop="description" content="Microdata meta description">
              <p itemprop="description">Microdata <b>text</b> description</p>
            `,
        getAttribute: async () => null,
      }),
      title: async () => "Source title",
      close: async () => {},
    }),
  } satisfies Browser;

  const { metadataDescriptions } = await loadPublicSourcePage({
    browser,
    javaScriptEnabled: false,
    url: SOURCE_URL,
  });

  expect(metadataDescriptions).toEqual([
    "Open Graph description",
    "Page description",
    "Twitter description",
    "Graph description",
    "JSON-LD description",
    "Microdata meta description",
    "Microdata text description",
  ]);
});

test("reads the cover image declaration from the loaded page's head", async () => {
  const browser = {
    newPage: async () => ({
      on: () => undefined,
      route: async () => {},
      context: () => ({ addCookies: async () => {} }),
      goto: async () => ({ status: () => 200, url: () => SOURCE_URL }),
      evaluate: async () => {},
      waitForFunction: async () => {},
      locator: (selector) => ({
        innerHTML: async () =>
          selector === "head"
            ? '<meta property="og:image" content="https://cdn.publisher.example/cover.jpg">'
            : "<p>Source content</p>",
        getAttribute: async () => null,
      }),
      title: async () => "Source title",
      close: async () => {},
    }),
  } satisfies Browser;

  await expect(
    loadPublicSourcePage({ browser, javaScriptEnabled: false, url: SOURCE_URL }),
  ).resolves.toEqual({
    bodyHtml: "<p>Source content</p>",
    documentTitle: "Source title",
    metadataDescriptions: [],
    coverImage: { url: "https://cdn.publisher.example/cover.jpg" },
    fetchedUrl: SOURCE_URL,
    responseStatus: 200,
  });
});

function createDeclaringBrowser({
  htmlLang,
  headHtml,
}: {
  htmlLang: string | null;
  headHtml: string;
}): Browser {
  return {
    newPage: async () => ({
      on: () => undefined,
      route: async () => {},
      context: () => ({ addCookies: async () => {} }),
      goto: async () => ({ status: () => 200, url: () => SOURCE_URL }),
      evaluate: async () => {},
      waitForFunction: async () => {},
      locator: (selector) => ({
        innerHTML: async () => (selector === "head" ? headHtml : "<p>Source content</p>"),
        getAttribute: async (name) => (selector === "html" && name === "lang" ? htmlLang : null),
      }),
      title: async () => "Source title",
      close: async () => {},
    }),
  };
}

test.each([
  {
    description: "both values",
    htmlLang: "de-AT",
    headHtml: '<meta property="og:locale" content="de_AT">',
    declaredLanguage: { htmlLang: "de-AT", ogLocale: "de_AT" },
  },
  {
    description: "only the html lang",
    htmlLang: "en",
    headHtml: '<meta property="og:title" content="A title">',
    declaredLanguage: { htmlLang: "en" },
  },
  {
    description: "only the og:locale",
    htmlLang: null,
    headHtml: '<meta property="og:locale" content="fr_FR">',
    declaredLanguage: { ogLocale: "fr_FR" },
  },
  {
    description: "malformed values unchanged",
    htmlLang: "not a language!",
    headHtml: '<meta property="og:locale" content="xx-YY_zz">',
    declaredLanguage: { htmlLang: "not a language!", ogLocale: "xx-YY_zz" },
  },
])(
  "reads the declared language from the loaded page: $description",
  async ({ htmlLang, headHtml, declaredLanguage }) => {
    const sourceMaterial = await prepareSourceMaterial({
      browser: createDeclaringBrowser({ htmlLang, headHtml }),
      url: SOURCE_URL,
    });

    expect(sourceMaterial.declaredLanguage).toEqual(declaredLanguage);
  },
);

test.each([
  { description: "no declarations", htmlLang: null, headHtml: "" },
  {
    description: "empty declarations",
    htmlLang: "",
    headHtml: '<meta property="og:locale" content="">',
  },
])("declares no language for a page with $description", async ({ htmlLang, headHtml }) => {
  const sourceMaterial = await prepareSourceMaterial({
    browser: createDeclaringBrowser({ htmlLang, headHtml }),
    url: SOURCE_URL,
  });

  expect(sourceMaterial).toEqual({
    fetchedUrl: SOURCE_URL,
    html: "<p>Source content</p>",
    title: "Source title",
  });
});

test("takes the declared language from the source page load it keeps", async () => {
  const sourceMaterial = await prepareSourceMaterial({
    browser: UNUSED_BROWSER,
    url: SOURCE_URL,
    loadSourcePage: async ({ javaScriptEnabled }) => ({
      bodyHtml: javaScriptEnabled
        ? "<main><h1 data-cup-visible-heading>Source title</h1><p>Short.</p></main>"
        : "<main><h1 data-cup-visible-heading>Source title</h1><p>The complete and much longer source text.</p></main>",
      documentTitle: "Source title | Publisher",
      declaredLanguage: { htmlLang: javaScriptEnabled ? "en-US" : "de-AT" },
      fetchedUrl: SOURCE_URL,
      responseStatus: 200,
    }),
  });

  expect(sourceMaterial.declaredLanguage).toEqual({ htmlLang: "de-AT" });
});

test("reports the URL the source page was finally loaded from after redirects", async () => {
  const browser = {
    newPage: async () => ({
      on: () => undefined,
      route: async () => {},
      context: () => ({ addCookies: async () => {} }),
      goto: async () => ({
        status: () => 200,
        url: () => "https://www.publisher.example/stories/story",
      }),
      evaluate: async () => {},
      waitForFunction: async () => {},
      locator: () => ({
        innerHTML: async () => "<p>Source content</p>",
        getAttribute: async () => null,
      }),
      title: async () => "Source title",
      close: async () => {},
    }),
  } satisfies Browser;

  const { fetchedUrl } = await loadPublicSourcePage({
    browser,
    javaScriptEnabled: false,
    url: SOURCE_URL,
  });

  expect(fetchedUrl).toBe("https://www.publisher.example/stories/story");
});

test("carries the fetched URL of the kept load to the source material", async () => {
  const sourceMaterial = await prepareSourceMaterial({
    browser: UNUSED_BROWSER,
    url: SOURCE_URL,
    loadSourcePage: async ({ javaScriptEnabled }) =>
      javaScriptEnabled
        ? {
            bodyHtml:
              "<main><h1 data-cup-visible-heading>Rendered document</h1><p>First paragraph.</p><p>Second paragraph.</p></main>",
            documentTitle: "Rendered document | Publisher",
            fetchedUrl: "https://publisher.example/rendered",
            responseStatus: 200,
          }
        : {
            bodyHtml:
              "<main><h1 data-cup-visible-heading>Static document</h1><p>Preview.</p></main>",
            documentTitle: "Static document | Publisher",
            fetchedUrl: "https://publisher.example/static",
            responseStatus: 200,
          },
  });

  expect(sourceMaterial.fetchedUrl).toBe("https://publisher.example/rendered");
});

type NavigationResponse = {
  status(): number;
  headers(): Record<string, string>;
  request(): { isNavigationRequest(): boolean };
  frame(): { parentFrame(): unknown };
};

function createNavigationBrowser({
  contentType,
  status = 200,
  gotoError,
  onWaitForFunction = () => {},
}: {
  contentType: string | undefined;
  status?: number;
  gotoError?: Error;
  onWaitForFunction?: () => void;
}): Browser {
  return {
    newPage: async () => {
      const responseListeners: Array<(response: NavigationResponse) => void> = [];
      return {
        on: (_event: "response", listener: (response: NavigationResponse) => void) => {
          responseListeners.push(listener);
        },
        route: async () => {},
        context: () => ({ addCookies: async () => {} }),
        goto: async () => {
          for (const listener of responseListeners) {
            listener({
              status: () => status,
              headers: () => (contentType === undefined ? {} : { "content-type": contentType }),
              request: () => ({ isNavigationRequest: () => true }),
              frame: () => ({ parentFrame: () => null }),
            });
          }
          if (gotoError !== undefined) {
            throw gotoError;
          }
          return { status: () => status, url: () => SOURCE_URL };
        },
        evaluate: async () => {},
        waitForFunction: async () => {
          onWaitForFunction();
        },
        locator: () => ({
          innerHTML: async () => "<p>Source content</p>",
          getAttribute: async () => null,
        }),
        title: async () => "Source title",
        close: async () => {},
      };
    },
  };
}

test.each([
  ["application/pdf", "application/pdf"],
  ["image/png", "image/png"],
  ["Text/Plain; charset=utf-8", "text/plain"],
])(
  "refuses a source URL that responds with %s before waiting for page content",
  async (contentType, mediaType) => {
    let contentWaits = 0;
    const browser = createNavigationBrowser({
      contentType,
      onWaitForFunction: () => {
        contentWaits += 1;
      },
    });

    const load = loadPublicSourcePage({ browser, javaScriptEnabled: true, url: SOURCE_URL });

    await expect(load).rejects.toThrow(UnsupportedContentTypeError);
    await expect(load).rejects.toMatchObject({ mediaType });
    expect(contentWaits).toBe(0);
  },
);

test("refuses a non-HTML source URL whose navigation the browser turned into a download", async () => {
  const browser = createNavigationBrowser({
    contentType: "application/pdf",
    gotoError: new Error("page.goto: Download is starting"),
  });

  await expect(
    loadPublicSourcePage({ browser, javaScriptEnabled: false, url: SOURCE_URL }),
  ).rejects.toMatchObject({ name: "UnsupportedContentTypeError", mediaType: "application/pdf" });
});

test.each(["text/html; charset=utf-8", "application/xhtml+xml", undefined])(
  "loads a source page that responds with content type %s",
  async (contentType) => {
    const browser = createNavigationBrowser({ contentType });

    await expect(
      loadPublicSourcePage({ browser, javaScriptEnabled: false, url: SOURCE_URL }),
    ).resolves.toMatchObject({ bodyHtml: "<p>Source content</p>", responseStatus: 200 });
  },
);

test("leaves an HTTP error response to the status check whatever its content type", async () => {
  const browser = createNavigationBrowser({ contentType: "text/plain", status: 404 });

  await expect(
    loadPublicSourcePage({ browser, javaScriptEnabled: false, url: SOURCE_URL }),
  ).resolves.toMatchObject({ responseStatus: 404 });
});

test("fails preparation with the unsupported content type instead of the load failures", async () => {
  const preparation = prepareSourceMaterial({
    browser: createNavigationBrowser({ contentType: "application/pdf" }),
    url: SOURCE_URL,
  });

  await expect(preparation).rejects.toThrow(UnsupportedContentTypeError);
  await expect(preparation).rejects.toMatchObject({ mediaType: "application/pdf" });
});
