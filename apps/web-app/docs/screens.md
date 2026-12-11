# Screen rules

Rules the web app's screens and design system follow because of a browser behaviour, an accessibility need or a rule of the design, which the code cannot show. [Web application screens](../../../docs/architecture/web-app.md) describes what spans the screens, such as the cover transition, the Recents masonry and the reader; the [agent instructions](../AGENTS.md) hold the conventions for building a redesigned screen.

## Accessibility

- **The live region exists before any message.** The shell renders one polite live region for outcomes that have no place on screen, such as a deletion that left the page it started on, because screen readers often skip a region inserted together with its text ([status announcer](../src/app/status-announcer.tsx)).
- **The deletion dialog opens once the menu has returned focus to its trigger**, so the dialog can move focus to its Cancel and later return it to the trigger ([detail top bar](../src/app/components/detail-top-bar.tsx)).
- **The avatar's initials are decoration**; the link says where it goes ([account avatar](../src/app/components/account-avatar.tsx)).
- **The scrubber draws the focus ring around itself**, because its thumb is invisible ([player sheet](../src/app/components/player-sheet.tsx)).
- **Icon buttons keep a hit area of at least 44 px** without a border or padding ([icon button](../src/app/design-system/icon-button.tsx)).
- **The reader's "Play from here" buttons are drawn, not written into the page**, so copied text and text matches leave them out. Since an `<hgroup>` holds only headings and paragraphs, a heading's button goes before its `<hgroup>` ([narration document interaction](../src/app/components/narration-document-interaction.ts)).
- **The reader tells keyboard clicks apart.** A click on a link without a pointer position (`detail` 0) comes from the keyboard and opens the link popover for the keyboard. A link removed from the page during its click no longer navigates, so the popover closes only afterwards. The popover is appended to the body, outside the redesigned screen, so it opts out of Space Mono itself.

## Design rules

- **Every [text style](../src/app/design-system/text-styles.ts) sets its own font family**, so it also applies to the `span` and `input` elements the global Space Mono rule reaches.
- **One ink color.** The redesigned screens use one ink color at several strengths and no other text color, except the error color for destructive actions, such as a track's "Delete track" menu item and the account settings' "Danger zone" ([detail top bar](../src/app/components/detail-top-bar.tsx), [account settings](../src/app/components/account-settings.tsx)).
- **Interaction states the design does not draw.** The design has no pressed or hover state, so controls use an 8 % ink overlay in the element's own shape, on hover only for pointers that can hover, and every interactive element shows the same global focus ring ([interaction states](../src/app/design-system/interaction-states.ts)). Link rows inside a dialog card, such as "Delete account" in the account settings, take no overlay: their arrow marks them as links, and the focus ring alone shows keyboard focus. A row that acts at once rather than opening a step, such as "Sign out", has the same look without the arrow. "Delete account" sits in a separate "Danger zone" below "Sign out", so the one destructive action never reads as a sibling of the everyday one ([account settings](../src/app/components/account-settings.tsx)).
- **Icons come from Figma** as SVG, kept in [`docs/research/recents-design-tokens/icons`](https://github.com/cup-audio/cup/tree/research/recents-design-tokens/docs/research/recents-design-tokens/icons), for the [conversion screens](https://www.figma.com/design/Mud3jhH7Lliuv0jIbCS63R/cup?node-id=403-11619) and the [Add a Track sheet](https://www.figma.com/design/Mud3jhH7Lliuv0jIbCS63R/cup?node-id=485-12270). They paint in `currentColor` and are decorative: the control or text beside one carries the accessible name. The export's full-size clip paths are left out, as they clip nothing. Figma has Play only disabled; the app draws it at full ink and lets a disabled control dim it ([icons](../src/app/design-system/icons.tsx)).
- **The global styles' local `css` tag** exists only so the VS Code extension `styled-components.vscode-styled-components` highlights their CSS ([global styles](../src/app/global-styles.ts)).
- **Stylesheet order decides a composed class's color.** The destructive menu item's styles are defined after the menu item's, so its color wins.

## Browser behaviour

- **A cover never flashes its placeholder.** When the URL changes, the [cover image](../src/app/design-system/cover-image.tsx) keeps the previous image until the new one has loaded; an image the document has loaded already shows on the first paint, because the list of available images completes a cached image as soon as its `src` is set.
- **The status bar gets a backdrop.** The page reaches under the status bar (`viewport-fit=cover`), so a strip as tall as the top safe area paints the page's background behind it and scrolled content does not show through ([status bar backdrop](../src/app/components/status-bar-backdrop.tsx)).
- **Scroll reach observes the scroll container.** An `IntersectionObserver`'s root margin extends only its root, so the infinite-scroll sentinel observes its nearest vertically scrolling ancestor rather than the viewport ([scroll reach](../src/app/use-is-in-scroll-reach.ts)).
- **Masonry items must not stretch.** Each Recents card spans as many 1 px rows as its height plus the grid's column gap, which also serves as the gap within a column. Cards keep `align-self: start`, or the observer would measure the spanned area, and the list switches to 1 px rows only while it carries `data-masonry` ([masonry row spans](../src/app/use-masonry-row-spans.ts)).
- **`scrollbar-width` is not inherited**, so the global styles set it on every element; the thin variant is the one that draws no arrow buttons.
- **Cover transition snapshots.** The moving cover's group sits above the screens' content, whose sticky header would otherwise paint over it, and the bottom bars' group above the cover. The bars differ in height and both end at the bottom of the screen, so their snapshots are anchored at the bottom. A card's cover has its own corners, square on top and the card's inner radius below, because a view transition's snapshot leaves out a container's clip.
- **The detail view's title observer.** The top bar reacts when the audiobook's title, the narration document's first unit, scrolls away under the sticky header. The observer's root margin is minus the header's height (`data-shell-header`) at the top and far beyond any screen at the bottom, so a title that starts below the visible part, as under a large cover on a short screen, never counts as gone ([detail view](../src/routes/_shell.audiobooks.$conversionId.tsx)).

## The sheet's motion

The [sheet](../src/app/design-system/sheet.tsx) is a Base UI drawer; its motion depends on Base UI's `--drawer-swipe-movement-y`, `--drawer-swipe-progress`, `--drawer-swipe-strength`, `data-ending-style` and `data-closed`, so an upgrade that changes them needs the WebKit check again.

- **Sliding in and away are filled animations, not transitions.** In WebKit, a transform transition or unfilled animation sampled in its last millisecond showed the value from about a frame after its start, so the sheet flashed back for a frame. The backdrop's fade does the same.
- **`[data-closed]` repeats the slide-out with a `forwards` fill**, because Base UI drops the ending style on the last frame.
- **Keyframes leave out the resting value.** The slide-in has only a `from` keyframe, which stands for the transform the swipe sets, so a pull still moves the opened sheet and a closing pull slides it away from where it was let go; the backdrop's fade-in likewise leaves out its `to`.
- **Transitions only settle a short pull.** A pull too short to close the sheet settles back through transitions on the swipe's transform and the backdrop's opacity.
- **A fast pull hands its speed on.** The close duration scales with Base UI's swipe strength, between 0.1 for a flick and 1 for a slow pull or any other close.
- **Where a pull starts.** By touch anywhere on the sheet; by mouse only outside Base UI's drawer content (the grabber, the title row and the space around them), so text in the content stays selectable.
- **A minimum height, not bottom padding.** The design shows 313 px of the sheet; as a minimum height, a short viewport or an open keyboard gives up only blank space.

## Data shown as given

- **Avatar initials** are the first letter grapheme of the first and the last word, skipping words without a letter, because a grapheme keeps a decomposed accent or a surrogate pair together. The name is used as written, so family-name-first names keep their order; a name without a letter shows the person glyph ([avatar initials](../src/app/avatar-initials.ts)).
- **A malformed source URL shows as given.** The source host drops a leading `www.`, and a URL that does not parse shows unchanged, so a malformed stored URL stays recognizable ([source host](../src/app/source-host.ts)).
- **An unknown preparation phase reads "Preparing".** The listener client parses a phase it does not know as absent ([preparation phase label](../src/app/preparation-phase-label.ts)).
