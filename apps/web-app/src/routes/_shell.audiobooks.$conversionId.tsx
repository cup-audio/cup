import { css } from "@linaria/core";
import { check } from "@patricktree-stack/utils-ecma/assert.utils";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import React from "react";

import type { Audiobook } from "@cup/listener-api.routes";

import { DetailTopBar } from "#src/app/components/detail-top-bar.js";
import type { DetailBack } from "#src/app/components/detail-top-bar.js";
import { ErrorScreen } from "#src/app/components/error-message.js";
import { fadeFooterClearance } from "#src/app/components/fade-footer.js";
import { ShellContent } from "#src/app/components/main.tsx";
import { attachNarrationDocumentInteraction } from "#src/app/components/narration-document-interaction.js";
import { narrationMarkupClassName } from "#src/app/components/narration-markup-styles.js";
import { PageTitle } from "#src/app/components/page-title.js";
import { PLAYER_SHEET_HEIGHTS, PlayerSheet } from "#src/app/components/player-sheet.js";
import { TrackSkeleton } from "#src/app/components/track-skeleton.js";
import { coverTransitionTarget } from "#src/app/cover-transition.js";
import { DSButton } from "#src/app/design-system/button.js";
import { DSCoverImage } from "#src/app/design-system/cover-image.js";
import { DSDialog } from "#src/app/design-system/dialog.js";
import { textStyles } from "#src/app/design-system/text-styles.js";
import { interTypefaceScope } from "#src/app/global-styles.js";
import { findUnitIndexAt } from "#src/app/player/audiobook-timeline.js";
import { formatDuration } from "#src/app/player/playback-format.js";
import { isPlayableAudiobook, type PreparedAudiobook } from "#src/app/player/playback-session.js";
import {
  usePlayerHost,
  usePlayerState,
  useShownAudiobook,
  useShownConversion,
} from "#src/app/player/player-host-provider.js";
import type { LoadedAudiobook } from "#src/app/player/player-host.js";
import { toPreparationPhaseLabel } from "#src/app/preparation-phase-label.js";
import { useIsOpenedFromRecents, useReturnToRecents } from "#src/app/return-to-recents.js";
import { toSourceHost } from "#src/app/source-host.js";
import { useAnnounceStatus } from "#src/app/status-announcer.js";
import { useRetryRoute } from "#src/app/use-retry-route.js";
import { composeClassnames } from "#src/app/utils.ts";
import { useAccountSession } from "#src/auth/hooks.js";
import { useIsAccountConversion } from "#src/data-fetching/account-history.js";
import {
  createAudiobookQuery,
  useDeleteConversion,
  useRetryConversion,
} from "#src/data-fetching/reader.js";
import { describeError } from "#src/errors.js";

export const Route = createFileRoute("/_shell/audiobooks/$conversionId")({
  component: AudiobookRoute,
  loader: async ({ context, params }) => {
    await context.queryClient.query({
      ...createAudiobookQuery(params.conversionId),
      staleTime: "static",
    });
  },
  pendingComponent: () => (
    <DetailLayout topBar={<PlainTopBar />} statusLine={toPreparationPhaseLabel(undefined)}>
      <TrackSkeleton label="Loading track" isLoadingState />
    </DetailLayout>
  ),
  errorComponent: ReaderQueryError,
});

type RetryMutation = ReturnType<typeof useRetryConversion>;

function AudiobookRoute() {
  const { conversionId } = Route.useParams();
  const session = useAccountSession();

  return session ? (
    <AccountAudiobookPage
      key={conversionId}
      subject={session.user.id}
      conversionId={conversionId}
    />
  ) : (
    <AudiobookPage key={conversionId} conversionId={conversionId} isDeletable={false} />
  );
}

function AccountAudiobookPage({
  subject,
  conversionId,
}: {
  subject: string;
  conversionId: string;
}): React.JSX.Element {
  const isDeletable = useIsAccountConversion(subject, conversionId);

  return <AudiobookPage conversionId={conversionId} isDeletable={isDeletable} />;
}

function DetailLayout({
  audiobookTitle,
  topBar,
  statusLine = "",
  children,
}: {
  audiobookTitle?: string | undefined;
  topBar: React.ReactNode;
  statusLine?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  useShownConversion(Route.useParams().conversionId);

  return (
    <>
      <PageTitle name={audiobookTitle ?? "Audiobook"} />
      <ShellContent
        headerContent={topBar}
        mainContent={<div {...interTypefaceScope}>{children}</div>}
        mainPaddingBlockEnd={fadeFooterClearance(PLAYER_SHEET_HEIGHTS)}
      />
      <PlayerSheet statusLine={statusLine} />
    </>
  );
}

function PlainTopBar() {
  return <DetailTopBar back={useDetailBack()} compactTitle={undefined} menu={undefined} />;
}

function useDetailBack(): DetailBack {
  const isAccount = useAccountSession() !== null;
  const isOpenedFromRecents = useIsOpenedFromRecents();

  return isAccount
    ? { to: "/recent", shouldGoBackInHistory: isOpenedFromRecents }
    : { to: "/", shouldGoBackInHistory: false };
}

function ReaderQueryError({ error }: ErrorComponentProps) {
  const retry = useRetryRoute();

  return (
    <DetailLayout topBar={<PlainTopBar />}>
      <ErrorScreen error={error} fallbackTitle="The track could not be loaded." onRetry={retry} />
    </DetailLayout>
  );
}

function AudiobookPage({
  conversionId,
  isDeletable,
}: {
  conversionId: string;
  isDeletable: boolean;
}): React.JSX.Element {
  const session = useAccountSession();
  const back = useDetailBack();
  const deletion = useTrackDeletion(conversionId);
  const audiobookQuery = createAudiobookQuery(conversionId);
  const { data: audiobook, dataUpdatedAt: audiobookReceivedAt } = useSuspenseQuery(
    deletion.isPollingStopped ? { ...audiobookQuery, refetchInterval: false } : audiobookQuery,
  );
  const retry = useRetryConversion(conversionId);
  const [isTitleScrolledAway, setIsTitleScrolledAway] = React.useState(false);
  const audiobookTitle = "title" in audiobook ? audiobook.title : undefined;

  const topBar = (
    <>
      <DetailTopBar
        back={back}
        compactTitle={
          "title" in audiobook
            ? {
                title: audiobook.title,
                host: toSourceHost(audiobook.originalUrl),
                isShown: isTitleScrolledAway,
              }
            : undefined
        }
        menu={{
          originalUrl: audiobook.originalUrl,
          retry: offersRetry(audiobook)
            ? { isPending: retry.isPending, start: () => retry.mutate() }
            : undefined,
          deletion: isDeletable ? { start: deletion.openDialog } : undefined,
        }}
      />
      <DeleteTrackDialog deletion={deletion} />
    </>
  );

  if (audiobook.status === "pending") {
    return (
      <DetailLayout
        audiobookTitle={audiobookTitle}
        topBar={topBar}
        statusLine={toPreparationPhaseLabel(audiobook.preparationPhase)}
      >
        <TrackSkeleton label="Preparing track" isLoadingState={false} />
      </DetailLayout>
    );
  }

  if (audiobook.status === "failed") {
    return (
      <DetailLayout audiobookTitle={audiobookTitle} topBar={topBar}>
        <section
          className={css`
            display: grid;
            gap: var(--spacing-gutter);
            justify-items: start;
          `}
        >
          <h1 className={textStyles.h2}>{toSourceHost(audiobook.originalUrl)}</h1>
          <h2 className={textStyles.h5}>This track could not be prepared.</h2>
          <p
            className={composeClassnames(
              textStyles.paragraph,
              css`
                color: var(--color-ink-60);
              `,
            )}
          >
            {audiobook.explanation}
          </p>
          {audiobook.isRetryable && (
            <DSButton
              disabled={retry.isPending || !audiobook.canGenerate}
              onClick={() => retry.mutate()}
            >
              Retry
            </DSButton>
          )}
        </section>
      </DetailLayout>
    );
  }

  return (
    <DetailLayout
      audiobookTitle={audiobookTitle}
      topBar={topBar}
      statusLine={
        audiobook.status === "synthesizing"
          ? `Generating audio, ${audiobook.segments.filter((segment) => segment.status === "ready").length} of ${formatSegmentCount(audiobook.segments.length)} ready`
          : ""
      }
    >
      <PreparedReader
        key={session?.user.id ?? "anonymous"}
        conversionId={conversionId}
        audiobook={audiobook}
        audiobookReceivedAt={audiobookReceivedAt}
        retry={retry}
        onTitleScrolledAwayChange={setIsTitleScrolledAway}
      />
    </DetailLayout>
  );
}

type TrackDeletion = ReturnType<typeof useTrackDeletion>;

function useTrackDeletion(conversionId: string) {
  const session = useAccountSession();
  const host = usePlayerHost();
  const returnToRecents = useReturnToRecents();
  const announce = useAnnounceStatus();
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);
  const mutation = useDeleteConversion({
    subject: session?.user.id,
    conversionId,
    onDeleted: async () => {
      await returnToRecents();
      announce("Track deleted.");
    },
  });

  return {
    isDialogOpen,
    isPending: mutation.isPending,
    error: mutation.error,
    isPollingStopped: mutation.isPending || mutation.isSuccess,
    openDialog: () => setIsDialogOpen(true),
    closeDialog: () => {
      if (mutation.isPending) {
        return;
      }
      setIsDialogOpen(false);
      mutation.reset();
    },
    confirm: () => {
      host.release(conversionId);
      mutation.mutate();
    },
  };
}

function DeleteTrackDialog({ deletion }: { deletion: TrackDeletion }): React.JSX.Element {
  const cancelButtonRef = React.useRef<HTMLButtonElement>(null);
  const error = deletion.error
    ? describeError(deletion.error, "The track could not be deleted.")
    : undefined;

  return (
    <DSDialog
      role="alertdialog"
      open={deletion.isDialogOpen}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          deletion.closeDialog();
        }
      }}
      initialFocus={cancelButtonRef}
      finalFocus={true}
      title={<>Delete track?</>}
      description={
        <>
          The track will be deleted permanently. The audio duration it used is not returned to your
          allowance.
        </>
      }
      cancelButtonText={<>Cancel</>}
      cancelButtonDisabled={deletion.isPending}
      cancelButtonRef={cancelButtonRef}
      buttonGroupChildren={
        <DSButton variant="contained" disabled={deletion.isPending} onClick={deletion.confirm}>
          {deletion.isPending ? "Deleting…" : "Delete"}
        </DSButton>
      }
      errorMessage={error && [error.title, error.detail].filter(Boolean).join(" ")}
    />
  );
}

function PreparedReader({
  conversionId,
  audiobook,
  audiobookReceivedAt,
  retry,
  onTitleScrolledAwayChange,
}: {
  conversionId: string;
  audiobook: PreparedAudiobook;
  audiobookReceivedAt: number;
  retry: RetryMutation;
  onTitleScrolledAwayChange: (isScrolledAway: boolean) => void;
}) {
  const playback = useShownAudiobook(conversionId, audiobook, audiobookReceivedAt);
  const { loaded, canPlay, resumePositionMilliseconds } = playback;
  const units = audiobook.narrationDocument.synchronizationUnits;
  const resumeUnitId =
    canPlay && isPlayableAudiobook(audiobook)
      ? units[findUnitIndexAt(audiobook.narrationTrack, resumePositionMilliseconds)]?.id
      : undefined;
  const narrationDocumentRef = React.useRef<HTMLDivElement>(null);
  const failedUnitIndexes = React.useMemo(
    () =>
      audiobook.segments
        .filter((segment) => segment.status === "failed")
        .map((segment) => segment.sequence),
    [audiobook.segments],
  );
  const hasAudio = audiobook.segments.some((segment) => segment.status === "ready");

  return (
    <>
      {audiobook.coverImage ? (
        <DSCoverImage
          {...coverTransitionTarget(conversionId)}
          src={audiobook.coverImage.url}
          alt={audiobook.coverImage.alternativeText ?? ""}
          className={css`
            margin-block-end: calc(2 * var(--spacing-gutter));
          `}
        />
      ) : null}

      <ReaderNotices
        audiobook={audiobook}
        retry={retry}
        failedUnitIndexes={failedUnitIndexes}
        hasAudio={hasAudio}
      />

      <NarrationDocument
        ref={narrationDocumentRef}
        audiobook={audiobook}
        failedUnitIndexes={failedUnitIndexes}
        onSelectUnit={canPlay ? playback.playFromUnit : undefined}
        onTitleScrolledAwayChange={onTitleScrolledAwayChange}
      />
      {loaded ? (
        <PlayingSegmentHighlight
          loaded={loaded}
          units={units}
          narrationDocumentRef={narrationDocumentRef}
        />
      ) : (
        <SegmentHighlight unitId={resumeUnitId} narrationDocumentRef={narrationDocumentRef} />
      )}
    </>
  );
}

function ReaderNotices({
  audiobook,
  retry,
  failedUnitIndexes,
  hasAudio,
}: {
  audiobook: PreparedAudiobook;
  retry: RetryMutation;
  failedUnitIndexes: readonly number[];
  hasAudio: boolean;
}) {
  const hasFailedSegments = audiobook.status === "ready" && failedUnitIndexes.length > 0;

  const retryButton = (
    <DSButton disabled={retry.isPending || !audiobook.canGenerate} onClick={() => retry.mutate()}>
      Retry
    </DSButton>
  );

  const retryOutcomeNotice =
    retry.data?.result === "insufficient-duration" && audiobook.status === "ready" ? (
      <ReaderNotice>
        <p>
          Not enough audio duration to retry. The missing audio needs about{" "}
          {formatDuration(retry.data.requiredMilliseconds)}, and{" "}
          {formatDuration(retry.data.availableMilliseconds)} is available.
        </p>
      </ReaderNotice>
    ) : null;

  return (
    <>
      {retryOutcomeNotice}

      {audiobook.status === "insufficient-duration" ? (
        <ReaderNotice>
          {audiobook.availableMilliseconds >= audiobook.requiredMilliseconds ? (
            <p>Audio has not been generated for this track yet.</p>
          ) : (
            <p>
              Not enough audio duration for this track. It needs about{" "}
              {formatDuration(audiobook.requiredMilliseconds)}, and{" "}
              {formatDuration(audiobook.availableMilliseconds)} is available.
            </p>
          )}
          {retryButton}
        </ReaderNotice>
      ) : null}

      {hasFailedSegments ? (
        <ReaderNotice>
          <p>
            {hasAudio
              ? `Audio could not be generated for ${formatSegmentCount(failedUnitIndexes.length)}, marked in the text.`
              : "Audio could not be generated for this track."}
          </p>
          {retryButton}
        </ReaderNotice>
      ) : null}
    </>
  );
}

function PlayingSegmentHighlight({
  loaded,
  units,
  narrationDocumentRef,
}: {
  loaded: LoadedAudiobook;
  units: PreparedAudiobook["narrationDocument"]["synchronizationUnits"];
  narrationDocumentRef: React.RefObject<HTMLDivElement | null>;
}) {
  const currentUnitIndex = usePlayerState(loaded.player, (state) => state.currentUnitIndex);
  return (
    <SegmentHighlight
      unitId={units[currentUnitIndex]?.id}
      narrationDocumentRef={narrationDocumentRef}
    />
  );
}

function SegmentHighlight({
  unitId,
  narrationDocumentRef,
}: {
  unitId: string | undefined;
  narrationDocumentRef: React.RefObject<HTMLDivElement | null>;
}) {
  React.useEffect(
    function highlightSegment() {
      const narrationDocumentElement = narrationDocumentRef.current;
      check.assert(narrationDocumentElement);

      const segmentElements =
        unitId === undefined
          ? []
          : findSegmentElements(narrationDocumentElement, unitId).filter(
              (segmentElement) => !isSourceHeading(narrationDocumentElement, segmentElement),
            );
      for (const segmentElement of segmentElements) {
        segmentElement.setAttribute("aria-current", "true");
      }
      return () => {
        for (const segmentElement of segmentElements) {
          segmentElement.removeAttribute("aria-current");
        }
      };
    },
    [unitId, narrationDocumentRef],
  );

  return null;
}

function NarrationDocument({
  ref: narrationDocumentElementRef,
  audiobook,
  failedUnitIndexes,
  onSelectUnit,
  onTitleScrolledAwayChange,
}: {
  ref: React.RefObject<HTMLDivElement | null>;
  audiobook: PreparedAudiobook;
  failedUnitIndexes: readonly number[];
  onSelectUnit?: ((unitIndex: number) => void) | undefined;
  onTitleScrolledAwayChange: (isScrolledAway: boolean) => void;
}) {
  const units = audiobook.narrationDocument.synchronizationUnits;
  const isSelectable = onSelectUnit !== undefined;
  const sourceHost = toSourceHost(audiobook.originalUrl);

  React.useEffect(
    function insertSourceHostBelowTitle() {
      const narrationDocumentElement = narrationDocumentElementRef.current;
      check.assert(narrationDocumentElement);

      const title = findTitle(narrationDocumentElement, units);
      const titleParent = title.parentElement;
      const titleGroup = titleParent?.tagName === "HGROUP" ? titleParent : title;
      const host = document.createElement("p");
      host.dataset["sourceHost"] = "";
      host.className = textStyles.tagline;
      host.textContent = sourceHost;
      titleGroup.after(host);

      return () => host.remove();
    },
    [sourceHost, units, narrationDocumentElementRef],
  );

  React.useLayoutEffect(
    function applyHeadingTextStyles() {
      const narrationDocumentElement = narrationDocumentElementRef.current;
      check.assert(narrationDocumentElement);

      const title = findTitle(narrationDocumentElement, units);
      const subheadings = narrationDocumentElement.querySelectorAll(
        "h2, h3, h4, h5, h6, hgroup > h1 + p",
      );
      title.classList.add(textStyles.h2);
      for (const subheading of subheadings) {
        subheading.classList.add(textStyles.h4);
      }

      return () => {
        title.classList.remove(textStyles.h2);
        for (const subheading of subheadings) {
          subheading.classList.remove(textStyles.h4);
        }
      };
    },
    [units, narrationDocumentElementRef],
  );

  const reportTitleScrolledAway = React.useEffectEvent((isScrolledAway: boolean) =>
    onTitleScrolledAwayChange(isScrolledAway),
  );

  React.useEffect(
    function observeTitleVisibility() {
      const narrationDocumentElement = narrationDocumentElementRef.current;
      check.assert(narrationDocumentElement);

      const title = findTitle(narrationDocumentElement, units);
      const headerHeight =
        document.querySelector<HTMLElement>("[data-shell-header]")?.offsetHeight ?? 0;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry) {
            reportTitleScrolledAway(!entry.isIntersecting);
          }
        },
        {
          rootMargin: `-${headerHeight}px 0px ${TITLE_OBSERVER_BOTTOM_MARGIN_PIXELS}px 0px`,
        },
      );
      observer.observe(title);

      return () => {
        observer.disconnect();
        reportTitleScrolledAway(false);
      };
    },
    [units, narrationDocumentElementRef],
  );

  React.useEffect(
    function markSegmentsWithoutAudio() {
      const narrationDocumentElement = narrationDocumentElementRef.current;
      check.assert(narrationDocumentElement);

      const marked = failedUnitIndexes.flatMap((unitIndex) => {
        const unit = units[unitIndex];
        const segmentElements = unit ? findSegmentElements(narrationDocumentElement, unit.id) : [];
        for (const segmentElement of segmentElements) {
          segmentElement.setAttribute("data-synthesis-failed", "");
          segmentElement.setAttribute("title", "Audio could not be generated for this segment.");
        }
        return segmentElements;
      });

      return () => {
        for (const segment of marked) {
          segment.removeAttribute("data-synthesis-failed");
          segment.removeAttribute("title");
        }
      };
    },
    [failedUnitIndexes, units, narrationDocumentElementRef],
  );

  const selectUnit = React.useEffectEvent((unitIndex: number) => onSelectUnit?.(unitIndex));

  React.useEffect(
    function makeNarrationDocumentInteractive() {
      const narrationDocumentElement = narrationDocumentElementRef.current;
      check.assert(narrationDocumentElement);

      return attachNarrationDocumentInteraction({
        narrationDocumentElement,
        unitIds: units.map((unit) => unit.id),
        selectUnit: isSelectable ? (unitIndex) => selectUnit(unitIndex) : undefined,
      });
    },
    [units, isSelectable, narrationDocumentElementRef],
  );

  return (
    <div
      ref={narrationDocumentElementRef}
      className={composeClassnames(
        textStyles.paragraph,
        narrationMarkupClassName,
        css`
          color: var(--color-ink-60);

          & > article > * {
            margin-block-end: calc(4 * var(--spacing-base));
          }

          & > article > h1,
          & > article > hgroup,
          & > article > hgroup > h1 {
            margin-block-end: var(--spacing-gutter);
            color: var(--color-ink);
          }

          & > article > hgroup > h1 {
            margin-block-end: var(--spacing-base);
          }

          & > article > hgroup > h1 + p {
            color: var(--color-ink-60);
          }

          & > article > [data-source-host] {
            color: var(--color-ink-40);
          }

          :where([data-synchronization-unit]:not([data-scroll-card] *)) {
            border-radius: var(--spacing-gutter);
            box-shadow: 0 0 0 var(--spacing-gutter) transparent;

            @media (prefers-reduced-motion: no-preference) {
              transition-timing-function: ease-in-out;
              transition-duration: 400ms;
              transition-property: color, background-color, box-shadow;
            }
          }

          [aria-current="true"] {
            color: var(--color-ink);
            background-color: var(--color-ink-8);

            border-radius: var(--spacing-gutter);
            box-shadow: 0 0 0 var(--spacing-gutter) var(--color-ink-8);
          }

          [data-synthesis-failed] {
            padding-inline-start: var(--spacing-base);
            border-inline-start: 3px solid var(--color-error);
          }
        `,
      )}
      dangerouslySetInnerHTML={{ __html: audiobook.narrationDocument.html }}
    />
  );
}

const TITLE_OBSERVER_BOTTOM_MARGIN_PIXELS = 100_000;

function findTitle(
  narrationDocumentElement: HTMLElement,
  units: PreparedAudiobook["narrationDocument"]["synchronizationUnits"],
): Element {
  const [title] = units[0] ? findSegmentElements(narrationDocumentElement, units[0].id) : [];
  check.assert(title, "The narration document has no title.");
  return title;
}

const SOURCE_HEADING_SELECTOR = [
  ":scope > article > h1:nth-child(1 of :not(button))",
  ":scope > article > hgroup:nth-child(1 of :not(button)) > *",
].join(", ");

function isSourceHeading(narrationDocumentElement: HTMLElement, segmentElement: Element): boolean {
  return [...narrationDocumentElement.querySelectorAll(SOURCE_HEADING_SELECTOR)].includes(
    segmentElement,
  );
}

function findSegmentElements(narrationDocumentElement: HTMLElement, unitId: string): Element[] {
  return [
    ...narrationDocumentElement.querySelectorAll(
      `[data-synchronization-unit="${CSS.escape(unitId)}"]`,
    ),
  ];
}

function ReaderNotice({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={composeClassnames(
        textStyles.h5,
        css`
          display: flex;
          flex-wrap: wrap;
          gap: var(--spacing-gutter);
          align-items: center;
          padding: var(--spacing-gutter) calc(2 * var(--spacing-gutter));
          margin-block-end: calc(2 * var(--spacing-gutter));

          font-weight: 400;

          background-color: var(--color-surface);
          border: 1px solid var(--color-ink-4);
          border-radius: var(--border-radius-lg);

          p {
            flex: 1 1 100%;
          }
        `,
      )}
    >
      {children}
    </div>
  );
}

function offersRetry(audiobook: Audiobook): boolean {
  if (!audiobook.canGenerate) {
    return false;
  }
  switch (audiobook.status) {
    case "pending":
    case "synthesizing": {
      return false;
    }
    case "failed": {
      return audiobook.isRetryable;
    }
    case "insufficient-duration": {
      return true;
    }
    case "ready": {
      return audiobook.segments.some((segment) => segment.status === "failed");
    }
    default: {
      return check.assertIsUnreachable(audiobook);
    }
  }
}

function formatSegmentCount(count: number) {
  return `${count} ${count === 1 ? "segment" : "segments"}`;
}
