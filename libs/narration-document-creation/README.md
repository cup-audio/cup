# Narration document creation

This library segments the narration source material into synchronization units and presents the segmented document as HTML. Segmentation versions are frozen and presentation may change at any time ([ADR 0035](../../docs/adr/0035-render-the-narration-document-on-request-from-the-stored-narration-source-material-with-versioned-frozen-segmentation.md)); [rendering the narration document](../../docs/architecture/conversion.md#rendering-the-narration-document) describes both paths, the presentation rules and the render-time check. Presentation must mark exactly the text segmentation assigned to each unit, so the reader can highlight it, and must survive how a browser parses the HTML.

## Segmentation versions

- Each version keeps its own copy of what it depends on and shares nothing with presentation. [Version 1](src/segmentation-version-1/segmentation-version-1.ts) has its own element classification; [version 2](src/segmentation-version-2/segmentation-version-2.ts) started as a copy of version 1 and reuses version 1's frozen [unit text segmentation](src/segmentation-version-1/unit-text-segmentation.ts), also for its new kinds of units, so that module is as frozen as the rest of version 1.
- Unknown and custom block containers stay boundaries while their visible text is kept. The source subtitle unit is added before any body block, so it never absorbs a pending heading.
- In version 2, a table row too long for one unit, together with a heading it joins, falls back to version 1's rules, one unit per cell, and a `div` that wraps a description list group ends the groups around it.
- Both versions mirror the whitespace the narration document shows, which unit texts are read from.
- Version 1's golden fixtures were generated from the narration document creation that predated split-out segmentation; version 2's were written from its spec, and those of the rules it keeps from version 1 are copies of version 1's. A change that alters either must become a new version.

## Presentation

[Presentation](src/presentation.ts) and its [rules](src/presentation-rules.ts):

- Some elements are dropped with everything inside them. `figure` is not, because images and their captions are to be shown later (Linear CUP-82); until then they stay in the narration document.
- Structural containers are kept around the units inside them and dropped when they hold none.
- Inside a table that holds a unit, table parts are kept even when empty, so rows and columns stay aligned. Outside a table they are replaced by what they hold, because a browser would drop them and the unit attribute with them; cells and captions carry the unit attribute only inside a table.
- An element carries the unit attribute when one unit holds all its text. Under version 2, a table row that is one unit is a narration block of its own and keeps its cells, each flattened as one item, while the row carries the unit; so does each term and description of a description list group. Blocks inside a cell, term or description that segmentation reads as one item are flattened into its text with a space on either side, as segmentation narrates them.
- The separator between the blocks of one unit is the one segmentation's text ranges count, and browser-visible whitespace stays aligned with the units' narration text normalization. Preformatted text keeps its line breaks, as `br` elements, and its indentation; every other whitespace run becomes one character. A preformatted line's leading whitespace shows but is not narration text, so it counts as no text when units divide a block and goes with the line it starts.
- Text outside narration blocks, such as a heading equal to the source title, which the source title unit replaces, holds no narration text. Segmentation records no text ranges for split trailing headings, so presentation finds them again.
- A link without text is replaced by its whitespace, which keeps the text's length ([links](src/links.ts)).

## Existing conversions

[Existing-conversion presentation](src/existing-conversion-presentation.ts) rewrites the HTML stored before rendering on request. The fixtures under [`test/existing-conversion-rendering/`](test/existing-conversion-rendering/) were produced by narration document creation as it was when each stored shape was written, so every such audiobook keeps rendering.

- Narration document creation drew a heading inside a container when the heading came right before it in the source material; presentation moves such headings before the container.
- A `section` only grouped the elements of one unit; each of them now carries the unit itself.
- A unit is registered even when its elements hold no text, so the render-time check sees it.
- Stored HTML only ever held `em`, `strong` and `code` of the kept inline elements, and any other element is flattened to its text as in a new conversion's markup.

## CPU budget

The [CPU budget tests](test/new-conversion-rendering/cpu-budget.test.ts) allow one render far less CPU time than the Worker's `limits.cpu_ms`: the listener API renders on every request that carries the narration document, so rendering must stay small next to the request's other work, not merely finish. They measure the fastest of several renders, so a busy test machine does not fail the budget.
