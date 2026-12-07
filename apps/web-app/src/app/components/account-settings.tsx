import { css } from "@linaria/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";
import { Temporal } from "temporal-polyfill";

import { DSButton } from "#src/app/design-system/button.js";
import { ArrowRightIcon } from "#src/app/design-system/icons.js";
import { textStyles } from "#src/app/design-system/text-styles.js";
import { composeClassnames } from "#src/app/utils.js";
import { useAccountConfirmation } from "#src/data-fetching/account-confirmation.js";
import { accountQuery } from "#src/data-fetching/account.js";
import { useSignOutMutation } from "#src/data-fetching/sign-out.js";

const styles = {
  email: css`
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

  const SectionHeading = purpose === "settings" ? "h3" : "h2";

  return (
    <>
      <p className={composeClassnames(textStyles.paragraph, styles.email)}>{email}</p>
      {data.state === "active" ? (
        purpose === "recovery" && <ActiveAccountNotice result={result} />
      ) : (
        <section aria-label="Account recovery">
          <SectionHeading>Deletion scheduled</SectionHeading>
          <p>Account access is blocked. Signing in alone does not cancel deletion.</p>
          {data.recoveryDeadlineMs !== null && (
            <p>
              Recovery deadline:{" "}
              {Temporal.Instant.fromEpochMilliseconds(data.recoveryDeadlineMs).toLocaleString()}
            </p>
          )}
          <DSButton
            disabled={
              pending ||
              data.state === "deleting" ||
              (data.recoveryDeadlineMs !== null &&
                Temporal.Now.instant().epochMilliseconds >= data.recoveryDeadlineMs)
            }
            onClick={() => begin("restore")}
          >
            Restore account…
          </DSButton>
        </section>
      )}
      {purpose === "settings" && (
        <SettingsRows
          isAccountActive={data.state === "active"}
          isConfirmationPending={pending}
          onDeleteAccount={onDeleteAccount}
        />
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

  return (
    <ul className={styles.rows}>
      <SettingsRow disabled={isDisabled} onClick={() => signOut.mutate()}>
        Sign out
      </SettingsRow>
      {isAccountActive && (
        <SettingsRow disabled={isDisabled} onClick={onDeleteAccount}>
          Delete account
        </SettingsRow>
      )}
    </ul>
  );
}

function SettingsRow({
  disabled,
  onClick,
  children,
}: {
  disabled: boolean;
  onClick: (() => void) | undefined;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <li>
      <button
        type="button"
        className={composeClassnames(textStyles.paragraph, styles.row)}
        disabled={disabled}
        onClick={onClick}
      >
        {children}
        <ArrowRightIcon />
      </button>
    </li>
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
