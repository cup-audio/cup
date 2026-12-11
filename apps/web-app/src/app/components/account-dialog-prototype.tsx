// PROTOTYPE (throwaway, branch prototype/cup-55-account-dialog): account dialog variants B–D.
// Question: what should the account settings look like? A is the current dialog in the route.
import { Dialog } from "@base-ui/react";
import { css } from "@linaria/core";
import type { Session } from "@supabase/supabase-js";
import { useSuspenseQuery } from "@tanstack/react-query";
import React from "react";

import { toAvatarInitials } from "#src/app/avatar-initials.js";
import { CrashReportsSetting } from "#src/app/components/crash-reports-setting.js";
import type { PrototypeVariant } from "#src/app/components/prototype-switcher.js";
import { DSButton } from "#src/app/design-system/button.js";
import { DSIconButton } from "#src/app/design-system/icon-button.js";
import { ArrowRightIcon, AvatarRingIcon, BackChevronIcon } from "#src/app/design-system/icons.js";
import { DSSheet } from "#src/app/design-system/sheet.js";
import { textStyles } from "#src/app/design-system/text-styles.js";
import { interTypefaceScope } from "#src/app/global-styles.js";
import { composeClassnames } from "#src/app/utils.js";
import { useAccountConfirmation } from "#src/data-fetching/account-confirmation.js";
import { accountQuery, useSignOutMutation } from "#src/data-fetching/account.js";
import { hasCrashReportsSwitch } from "#src/platform/crash-reporting.js";

export const ACCOUNT_DIALOG_VARIANTS: readonly PrototypeVariant[] = [
  { key: "A", name: "Current dialog" },
  { key: "B", name: "Profile sheet" },
  { key: "C", name: "Settings page" },
  { key: "D", name: "Avatar menu" },
];

type VariantProps = {
  name: string | undefined;
  initials: string | undefined;
  email: string | undefined;
  minutesAvailable: number;
  isDeletionScheduled: boolean;
  isBusy: boolean;
  onSignOut: () => void;
  onDeleteAccount: () => void;
  onRestore: () => void;
  onClose: () => void;
  extras: React.ReactNode;
};

export function AccountDialogPrototype({
  variantKey,
  session,
  onDeleteAccount,
  onClose,
}: {
  variantKey: string;
  session: Session;
  onDeleteAccount: () => void;
  onClose: () => void;
}): React.ReactNode {
  const account = useSuspenseQuery(accountQuery(session.user.id)).data;
  const confirmation = useAccountConfirmation(session.user.id);
  const signOut = useSignOutMutation();
  const metadataName: unknown =
    session.user.user_metadata["name"] ?? session.user.user_metadata["full_name"];
  const name = typeof metadataName === "string" ? metadataName : undefined;

  const props: VariantProps = {
    name,
    initials: toAvatarInitials(name),
    email: session.user.email,
    minutesAvailable: Math.floor(account.balance.available / 60_000),
    isDeletionScheduled: account.state !== "active",
    isBusy: confirmation.isPending || signOut.isPending,
    onSignOut: () => signOut.mutate(),
    onDeleteAccount,
    onRestore: () => confirmation.begin("restore"),
    onClose,
    extras: hasCrashReportsSwitch() && <CrashReportsSetting />,
  };

  switch (variantKey) {
    case "B":
      return <ProfileSheet {...props} />;
    case "C":
      return <SettingsPage {...props} />;
    default:
      return <AvatarMenu {...props} />;
  }
}

function Avatar({ initials, size }: { initials: string | undefined; size: number }) {
  return (
    <span
      aria-hidden="true"
      className={css`
        display: inline-grid;
        grid-template-areas: "avatar";
        place-items: center;
        color: var(--color-ink);

        & > * {
          grid-area: avatar;
        }
      `}
      style={{ width: size, height: size * (49 / 54) }}
    >
      <AvatarRingIcon width={size} height={size * (49 / 54)} />
      <span className={textStyles.h2} style={{ fontSize: size * 0.45, textTransform: "lowercase" }}>
        {initials}
      </span>
    </span>
  );
}

const minutesLabel = (minutes: number) => `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;

function DeletionNotice({ isBusy, onRestore }: Pick<VariantProps, "isBusy" | "onRestore">) {
  return (
    <section
      aria-label="Account recovery"
      className={css`
        display: grid;
        gap: var(--spacing-base);
        justify-items: start;
        padding: calc(2 * var(--spacing-base));
        background: var(--color-page);
        border-radius: 16px;
      `}
    >
      <h3 className={textStyles.h5}>Deletion scheduled</h3>
      <p className={textStyles.tagline}>
        Account access is blocked. Signing in alone does not cancel deletion.
      </p>
      <DSButton disabled={isBusy} onClick={onRestore}>
        Restore account…
      </DSButton>
    </section>
  );
}

/* B: bottom sheet led by who you are and what you have left, then a grouped action list. */
function ProfileSheet(props: VariantProps): React.ReactNode {
  const [open, setOpen] = React.useState(true);

  return (
    <DSSheet
      open={open}
      onOpenChange={setOpen}
      onClosed={props.onClose}
      finalFocus={undefined}
      title={<>Account</>}
      closeButtonDisabled={props.isBusy}
    >
      <div
        className={css`
          display: grid;
          gap: calc(3 * var(--spacing-base));
          padding-block-start: calc(3 * var(--spacing-base));
        `}
      >
        <div
          className={css`
            display: grid;
            gap: var(--spacing-base);
            justify-items: center;
            text-align: center;
          `}
        >
          <Avatar initials={props.initials} size={88} />
          <p className={textStyles.h3}>{props.name}</p>
          <p
            className={composeClassnames(
              textStyles.paragraph,
              css`
                color: var(--color-ink-40);
                overflow-wrap: anywhere;
              `,
            )}
          >
            {props.email}
          </p>
          {!props.isDeletionScheduled && (
            <p
              className={composeClassnames(
                textStyles.label,
                css`
                  padding: 6px 12px;
                  background: var(--color-page);
                  border-radius: var(--border-radius-full);
                `,
              )}
            >
              {minutesLabel(props.minutesAvailable)} available
            </p>
          )}
        </div>
        {props.isDeletionScheduled && <DeletionNotice {...props} />}
        <ul
          className={css`
            padding: 0;
            margin: 0;
            overflow: hidden;
            list-style: none;
            background: var(--color-page);
            border-radius: 16px;

            & > li + li {
              border-top: 1px solid var(--color-ink-8);
            }
          `}
        >
          <li>
            <GroupRow disabled={props.isBusy} onClick={props.onSignOut}>
              Sign out
            </GroupRow>
          </li>
          {!props.isDeletionScheduled && (
            <li>
              <GroupRow disabled={props.isBusy} isDestructive onClick={props.onDeleteAccount}>
                Delete account
                <ArrowRightIcon />
              </GroupRow>
            </li>
          )}
        </ul>
        {props.extras}
      </div>
    </DSSheet>
  );
}

function GroupRow({
  isDestructive = false,
  disabled,
  onClick,
  children,
}: {
  isDestructive?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={composeClassnames(
        textStyles.paragraph,
        css`
          display: flex;
          align-items: center;
          justify-content: space-between;
          width: 100%;
          min-height: 52px;
          padding-inline: calc(2 * var(--spacing-base));
          color: var(--color-ink);
          text-align: start;
          cursor: pointer;
          background: none;
          border: 0;

          &[data-destructive] {
            color: var(--color-error);
          }
        `,
      )}
      data-destructive={isDestructive ? "" : undefined}
    >
      {children}
    </button>
  );
}

/* C: a full page instead of a dialog, with Sign out as the one primary action and
   Delete account demoted to a quiet link at the very bottom. */
function SettingsPage(props: VariantProps): React.ReactNode {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          props.onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup
          {...interTypefaceScope}
          initialFocus={false}
          className={css`
            position: fixed;
            inset: 0;

            display: flex;
            flex-direction: column;
            gap: calc(3 * var(--spacing-base));
            padding-block: var(--app-padding-block) calc(4 * var(--spacing-base));
            padding-inline: var(--app-padding-inline);

            overflow: auto;
            background: var(--color-page);
          `}
        >
          <div>
            <Dialog.Close
              render={
                <DSIconButton
                  label="Back"
                  icon={<BackChevronIcon />}
                  className={css`
                    margin-block-end: var(--spacing-base);
                  `}
                />
              }
            />
            <Dialog.Title className={textStyles.h1}>Account</Dialog.Title>
          </div>

          <section
            className={css`
              display: flex;
              gap: calc(2 * var(--spacing-base));
              align-items: center;
              padding: calc(2 * var(--spacing-base));
              background: var(--color-surface);
              border-radius: var(--border-radius-lg);
              box-shadow: var(--shadow-card);
            `}
          >
            <Avatar initials={props.initials} size={56} />
            <div
              className={css`
                min-width: 0;
              `}
            >
              <p className={textStyles.h4}>{props.name}</p>
              <p
                className={composeClassnames(
                  textStyles.tagline,
                  css`
                    color: var(--color-ink-40);
                    overflow-wrap: anywhere;
                  `,
                )}
              >
                {props.email}
              </p>
            </div>
          </section>

          {props.isDeletionScheduled ? (
            <DeletionNotice {...props} />
          ) : (
            <section
              className={css`
                display: grid;
                gap: 4px;
              `}
            >
              <h2
                className={composeClassnames(
                  textStyles.label,
                  css`
                    color: var(--color-ink-40);
                    text-transform: uppercase;
                  `,
                )}
              >
                Listening
              </h2>
              <p className={textStyles.h2}>{minutesLabel(props.minutesAvailable)}</p>
              <p
                className={composeClassnames(
                  textStyles.tagline,
                  css`
                    color: var(--color-ink-60);
                  `,
                )}
              >
                available for new tracks
              </p>
            </section>
          )}

          {props.extras}

          <div
            className={css`
              display: grid;
              gap: calc(2 * var(--spacing-base));
              margin-block-start: auto;
            `}
          >
            <DSButton variant="contained" disabled={props.isBusy} onClick={props.onSignOut}>
              Sign out
            </DSButton>
            {!props.isDeletionScheduled && (
              <button
                type="button"
                disabled={props.isBusy}
                onClick={props.onDeleteAccount}
                className={composeClassnames(
                  textStyles.tagline,
                  css`
                    justify-self: center;
                    color: var(--color-ink-40);
                    text-decoration: underline;
                    cursor: pointer;
                    background: none;
                    border: 0;
                  `,
                )}
              >
                Delete account
              </button>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* D: a light menu that drops from the avatar; no dimmed page, everything one tap away. */
function AvatarMenu(props: VariantProps): React.ReactNode {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          props.onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          className={css`
            position: fixed;
            inset: 0;
          `}
        />
        <Dialog.Popup
          {...interTypefaceScope}
          initialFocus={false}
          className={css`
            position: fixed;
            top: calc(var(--app-padding-block) + 64px);
            right: var(--app-padding-inline);

            width: min(300px, calc(100vw - 2 * var(--app-padding-inline)));
            padding: var(--spacing-base);

            background: var(--color-surface);
            border: 1px solid var(--color-ink-8);
            border-radius: 20px;
            box-shadow: 0 12px 32px rgb(0 0 0 / 16%);
          `}
        >
          <div
            className={css`
              padding: var(--spacing-base) var(--spacing-gutter) var(--spacing-gutter);
              border-bottom: 1px solid var(--color-ink-8);
            `}
          >
            <Dialog.Title className={textStyles.h5}>{props.name ?? "Account"}</Dialog.Title>
            <p
              className={composeClassnames(
                textStyles.tagline,
                css`
                  color: var(--color-ink-40);
                  overflow-wrap: anywhere;
                `,
              )}
            >
              {props.email}
            </p>
            {!props.isDeletionScheduled && (
              <p
                className={composeClassnames(
                  textStyles.tagline,
                  css`
                    margin-block-start: 4px;
                  `,
                )}
              >
                {minutesLabel(props.minutesAvailable)} available
              </p>
            )}
          </div>
          {props.isDeletionScheduled && <DeletionNotice {...props} />}
          {props.extras}
          <MenuItem disabled={props.isBusy} onClick={props.onSignOut}>
            Sign out
          </MenuItem>
          {!props.isDeletionScheduled && (
            <MenuItem disabled={props.isBusy} isMuted onClick={props.onDeleteAccount}>
              Delete account…
            </MenuItem>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MenuItem({
  isMuted = false,
  disabled,
  onClick,
  children,
}: {
  isMuted?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      data-muted={isMuted ? "" : undefined}
      className={composeClassnames(
        textStyles.paragraph,
        css`
          display: block;
          width: 100%;
          min-height: 44px;
          padding-inline: var(--spacing-gutter);
          color: var(--color-ink);
          text-align: start;
          cursor: pointer;
          background: none;
          border: 0;
          border-radius: 12px;

          &:hover {
            background: var(--color-ink-4);
          }

          &[data-muted] {
            color: var(--color-ink-40);
          }
        `,
      )}
    >
      {children}
    </button>
  );
}
