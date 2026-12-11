import { css } from "@linaria/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";
import { Temporal } from "temporal-polyfill";

import { RECOVERY_WINDOW_NOTE } from "#src/app/components/delete-account-confirmation.js";
import { DSButton } from "#src/app/design-system/button.js";
import { ArrowRightIcon } from "#src/app/design-system/icons.js";
import { textStyles } from "#src/app/design-system/text-styles.js";
import { composeClassnames } from "#src/app/utils.js";
import { useAccountConfirmation } from "#src/data-fetching/account-confirmation.js";
import { accountQuery, useSignOutMutation } from "#src/data-fetching/account.js";

const styles = {
  secondaryText: css`
    color: var(--color-ink-40);
    overflow-wrap: anywhere;
  `,
  rows: css`
    display: grid;
    gap: 4px;
    padding: 0;
    margin: 0;
    margin-block-start: var(--spacing-base);
    list-style: none;
  `,
  dangerZone: css`
    display: grid;
    gap: 4px;
    padding-block-start: calc(2 * var(--spacing-base));
    margin-block-start: var(--spacing-base);
    border-top: 1px solid var(--color-ink-8);
  `,
  dangerZoneHeading: css`
    color: var(--color-error);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  `,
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
    border-radius: var(--border-radius-sm);

    &:disabled {
      color: var(--color-ink-40);
      cursor: default;
    }
  `,
  danger: css`
    color: var(--color-error);
  `,
} as const;

export function AccountSettings({
  subject,
  email,
  purpose,
  onDeleteAccount,
}: {
  subject: string;
  email: string | undefined;
  purpose: "settings" | "recovery";
  onDeleteAccount?: () => void;
}): React.ReactNode {
  const account = useSuspenseQuery(accountQuery(subject));
  const confirmation = useAccountConfirmation(subject);
  const { isPending: pending, error, result, begin, confirm, cancel } = confirmation;
  const data = account.data;
  if (account.error && !account.isFetching) {
    throw account.error;
  }

  const challenge = confirmation.challenge?.action === "delete" ? null : confirmation.challenge;

  const scheduledDeletion = data.state !== "active" && (
    <ScheduledDeletion
      headingLevel={purpose === "settings" ? "h3" : "h2"}
      isDeleting={data.state === "deleting"}
      recoveryDeadlineMs={data.recoveryDeadlineMs}
      isConfirmationPending={pending}
      onRestore={() => begin("restore")}
    />
  );

  return (
    <>
      <p className={composeClassnames(textStyles.paragraph, styles.secondaryText)}>{email}</p>
      {purpose === "settings" ? (
        <>
          {scheduledDeletion}
          <SettingsRows
            isAccountActive={data.state === "active"}
            isConfirmationPending={pending}
            onDeleteAccount={onDeleteAccount}
          />
        </>
      ) : (
        scheduledDeletion || <ActiveAccountNotice result={result} />
      )}
      {challenge && (
        <ConfirmAccountChange
          action={challenge.action}
          isForThisAccount={challenge.subject === subject}
          isPending={pending}
          onConfirm={confirm}
          onCancel={cancel}
        />
      )}
      {pending && <output>Working…</output>}
      {error && <p role="alert">{error}</p>}
      {result && purpose === "settings" && <output>{result}</output>}
    </>
  );
}

function SettingsRows({
  isAccountActive,
  isConfirmationPending,
  onDeleteAccount,
}: {
  isAccountActive: boolean;
  isConfirmationPending: boolean;
  onDeleteAccount: (() => void) | undefined;
}): React.ReactNode {
  const signOut = useSignOutMutation();
  const isDisabled = isConfirmationPending || signOut.isPending;
  const dangerZoneHeadingId = React.useId();

  return (
    <>
      <ul className={styles.rows}>
        <SettingsRow disabled={isDisabled} opensStep={false} onClick={() => signOut.mutate()}>
          Sign out
        </SettingsRow>
      </ul>
      {isAccountActive && (
        <section aria-labelledby={dangerZoneHeadingId} className={styles.dangerZone}>
          <h3
            id={dangerZoneHeadingId}
            className={composeClassnames(textStyles.label, styles.dangerZoneHeading)}
          >
            Danger zone
          </h3>
          <ul className={styles.rows}>
            <SettingsRow
              className={styles.danger}
              disabled={isDisabled}
              opensStep
              onClick={onDeleteAccount}
            >
              Delete account
            </SettingsRow>
          </ul>
          <p className={composeClassnames(textStyles.tagline, styles.secondaryText)}>
            {RECOVERY_WINDOW_NOTE}
          </p>
        </section>
      )}
    </>
  );
}

function SettingsRow({
  className,
  disabled,
  opensStep,
  onClick,
  children,
}: {
  className?: string;
  disabled: boolean;
  opensStep: boolean;
  onClick: (() => void) | undefined;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <li>
      <button
        type="button"
        className={composeClassnames(textStyles.paragraph, styles.row, className)}
        disabled={disabled}
        onClick={onClick}
      >
        {children}
        {opensStep && <ArrowRightIcon />}
      </button>
    </li>
  );
}

function ScheduledDeletion({
  headingLevel: Heading,
  isDeleting,
  recoveryDeadlineMs,
  isConfirmationPending,
  onRestore,
}: {
  headingLevel: "h2" | "h3";
  isDeleting: boolean;
  recoveryDeadlineMs: number | null;
  isConfirmationPending: boolean;
  onRestore: () => void;
}): React.ReactNode {
  return (
    <section aria-label="Account recovery">
      <Heading>Deletion scheduled</Heading>
      <p>Account access is blocked. Signing in alone does not cancel deletion.</p>
      {recoveryDeadlineMs !== null && (
        <p>
          Recovery deadline:{" "}
          {Temporal.Instant.fromEpochMilliseconds(recoveryDeadlineMs).toLocaleString()}
        </p>
      )}
      <DSButton
        disabled={
          isConfirmationPending ||
          isDeleting ||
          (recoveryDeadlineMs !== null &&
            Temporal.Now.instant().epochMilliseconds >= recoveryDeadlineMs)
        }
        onClick={onRestore}
      >
        Restore account…
      </DSButton>
    </section>
  );
}

function ActiveAccountNotice({ result }: { result: string | null | undefined }): React.ReactNode {
  return (
    <p>
      {result ? <output>{result}</output> : "This account is not scheduled for deletion."}{" "}
      <Link to="/recent">Go to Recent</Link>
    </p>
  );
}

function ConfirmAccountChange({
  action,
  isForThisAccount,
  isPending,
  onConfirm,
  onCancel,
}: {
  action: "delete" | "restore";
  isForThisAccount: boolean;
  isPending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): React.ReactNode {
  return (
    <section aria-label="Confirm account change">
      <p>
        After signing in again with the same Google account, confirm{" "}
        {action === "delete" ? "account deletion" : "account recovery"}.
      </p>
      <DSButton disabled={isPending || !isForThisAccount} onClick={onConfirm}>
        {action === "delete" ? "Schedule deletion" : "Confirm recovery"}
      </DSButton>
      <DSButton disabled={isPending} onClick={onCancel}>
        Cancel
      </DSButton>
    </section>
  );
}
