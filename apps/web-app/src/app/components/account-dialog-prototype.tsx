// PROTOTYPE (throwaway, branch prototype/cup-55-account-dialog), round 2.
// Question: inside today's dialog, how do "Sign out" and "Delete account" read as clearly separate?
import { css } from "@linaria/core";
import React from "react";

import type { PrototypeVariant } from "#src/app/components/prototype-switcher.js";
import { DSButton } from "#src/app/design-system/button.js";
import { ArrowRightIcon } from "#src/app/design-system/icons.js";
import { textStyles } from "#src/app/design-system/text-styles.js";
import { composeClassnames } from "#src/app/utils.js";
import { useSignOutMutation } from "#src/data-fetching/account.js";

export const ACCOUNT_DIALOG_VARIANTS: readonly PrototypeVariant[] = [
  { key: "A", name: "Current rows" },
  { key: "B", name: "Danger zone" },
  { key: "C", name: "Sign out in footer" },
  { key: "D", name: "Button + quiet link" },
  { key: "E", name: "Two cards" },
];

type ActionsProps = {
  variantKey: string;
  isAccountActive: boolean;
  isDisabled: boolean;
  onSignOut: () => void;
  onDeleteAccount: (() => void) | undefined;
};

export function AccountActionsPrototype(props: ActionsProps): React.ReactNode {
  switch (props.variantKey) {
    case "B":
      return <DangerZone {...props} />;
    case "C":
      return <DeleteRowOnly {...props} />;
    case "D":
      return <ButtonAndQuietLink {...props} />;
    default:
      return <TwoCards {...props} />;
  }
}

/* C: the dialog's footer carries Sign out, where the issue's sketch put it. */
export function SignOutFooterButton(): React.ReactNode {
  const signOut = useSignOutMutation();
  return (
    <DSButton variant="outlined" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
      Sign out
    </DSButton>
  );
}

const styles = {
  row: css`
    display: flex;
    gap: var(--spacing-gutter);
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 32px;
    padding: 0;
    color: var(--color-ink);
    text-align: start;
    cursor: pointer;
    background: none;
    border: 0;

    &:disabled {
      color: var(--color-ink-40);
      cursor: default;
    }
  `,
  danger: css`
    color: var(--color-error);
  `,
  muted: css`
    color: var(--color-ink-40);
  `,
  rule: css`
    height: 1px;
    margin: 0;
    background: var(--color-ink-8);
    border: 0;
  `,
} as const;

function Row({
  className,
  disabled,
  onClick,
  children,
}: {
  className?: string;
  disabled: boolean;
  onClick: (() => void) | undefined;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={composeClassnames(textStyles.paragraph, styles.row, className)}
    >
      {children}
    </button>
  );
}

/* B: Sign out stays a plain row; Delete account moves below a rule into a labelled "Danger zone". */
function DangerZone(props: ActionsProps) {
  return (
    <div
      className={css`
        display: grid;
        gap: calc(2 * var(--spacing-base));
        margin-block-start: var(--spacing-base);
      `}
    >
      <Row disabled={props.isDisabled} onClick={props.onSignOut}>
        Sign out
      </Row>
      {props.isAccountActive && (
        <>
          <hr className={styles.rule} />
          <section
            aria-labelledby="danger-zone"
            className={css`
              display: grid;
              gap: 4px;
            `}
          >
            <h3
              id="danger-zone"
              className={composeClassnames(
                textStyles.label,
                styles.danger,
                css`
                  text-transform: uppercase;
                  letter-spacing: 0.04em;
                `,
              )}
            >
              Danger zone
            </h3>
            <Row
              className={styles.danger}
              disabled={props.isDisabled}
              onClick={props.onDeleteAccount}
            >
              Delete account
              <ArrowRightIcon />
            </Row>
            <p className={composeClassnames(textStyles.tagline, styles.muted)}>
              You can recover your account within 7 days.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

/* C: only Delete account stays in the body; Sign out lives in the footer (SignOutFooterButton). */
function DeleteRowOnly(props: ActionsProps) {
  if (!props.isAccountActive) {
    return null;
  }
  return (
    <div
      className={css`
        margin-block-start: var(--spacing-base);
      `}
    >
      <Row disabled={props.isDisabled} onClick={props.onDeleteAccount}>
        Delete account
        <ArrowRightIcon />
      </Row>
    </div>
  );
}

/* D: Sign out is a full-width button; Delete account shrinks to a small link far below it. */
function ButtonAndQuietLink(props: ActionsProps) {
  return (
    <div
      className={css`
        display: grid;
        gap: calc(4 * var(--spacing-base));
        margin-block-start: var(--spacing-base);
      `}
    >
      <DSButton
        variant="outlined"
        disabled={props.isDisabled}
        onClick={props.onSignOut}
        className={css`
          width: 100%;
        `}
      >
        Sign out
      </DSButton>
      {props.isAccountActive && (
        <div
          className={css`
            display: grid;
            justify-items: center;
            padding-block-start: calc(2 * var(--spacing-base));
            border-top: 1px solid var(--color-ink-8);
          `}
        >
          <button
            type="button"
            disabled={props.isDisabled}
            onClick={props.onDeleteAccount}
            className={composeClassnames(
              textStyles.tagline,
              styles.muted,
              css`
                padding: 0;
                text-decoration: underline;
                cursor: pointer;
                background: none;
                border: 0;
              `,
            )}
          >
            Delete account…
          </button>
        </div>
      )}
    </div>
  );
}

/* E: each action is its own card that says what it does; the delete card is outlined in red. */
function TwoCards(props: ActionsProps) {
  return (
    <div
      className={css`
        display: grid;
        gap: var(--spacing-gutter);
        margin-block-start: var(--spacing-base);
      `}
    >
      <Card
        title="Sign out"
        description="Leave this device. Your tracks stay in your account."
        disabled={props.isDisabled}
        onClick={props.onSignOut}
      />
      {props.isAccountActive && (
        <Card
          isDanger
          title="Delete account"
          description="Remove your account and its tracks. You can recover it within 7 days."
          disabled={props.isDisabled}
          onClick={props.onDeleteAccount}
        />
      )}
    </div>
  );
}

function Card({
  isDanger = false,
  title,
  description,
  disabled,
  onClick,
}: {
  isDanger?: boolean;
  title: string;
  description: string;
  disabled: boolean;
  onClick: (() => void) | undefined;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      data-danger={isDanger ? "" : undefined}
      className={css`
        display: flex;
        gap: var(--spacing-gutter);
        align-items: center;
        justify-content: space-between;
        width: 100%;
        padding: calc(2 * var(--spacing-base));
        color: var(--color-ink);
        text-align: start;
        cursor: pointer;
        background: var(--color-surface);
        border: 1px solid var(--color-ink-8);
        border-radius: 16px;

        &[data-danger] {
          color: var(--color-error);
          border-color: color-mix(in srgb, var(--color-error) 40%, transparent);
        }
      `}
    >
      <span
        className={css`
          display: grid;
          gap: 2px;
        `}
      >
        <span className={textStyles.paragraph}>{title}</span>
        <span className={composeClassnames(textStyles.tagline, styles.muted)}>{description}</span>
      </span>
      {isDanger && <ArrowRightIcon />}
    </button>
  );
}
