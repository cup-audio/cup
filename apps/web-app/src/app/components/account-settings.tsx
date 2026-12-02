import { css } from "@linaria/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";
import { Temporal } from "temporal-polyfill";

import { ConfirmationSignIn } from "#src/app/components/confirmation-sign-in.js";
import { DSButton } from "#src/app/design-system/button.js";
import { ArrowRightIcon } from "#src/app/design-system/icons.js";
import { textStyles } from "#src/app/design-system/text-styles.js";
import { composeClassnames } from "#src/app/utils.js";
import type { SignInMethod } from "#src/auth/account-session.js";
import {
  confirmationMismatchCopy,
  useAccountConfirmation,
} from "#src/data-fetching/account-confirmation.js";
import { accountQuery } from "#src/data-fetching/account.js";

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
  const { isPending: pending, error, result, begin, signIn, confirm, cancel } = confirmation;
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
        purpose === "settings" ? (
          <ul className={styles.rows}>
            <li>
              <button
                type="button"
                className={composeClassnames(textStyles.paragraph, styles.row)}
                disabled={pending}
                onClick={onDeleteAccount}
              >
                Delete account
                <ArrowRightIcon />
              </button>
            </li>
          </ul>
        ) : (
          <ActiveAccountNotice result={result} />
        )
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
      {challenge && (
        <ConfirmAccountChange
          action={challenge.action}
          acceptedMethods={challenge.acceptedMethods}
          signInMethod={challenge.signInMethod}
          isForThisAccount={challenge.subject === subject}
          isPending={pending}
          onSignIn={signIn}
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
  acceptedMethods,
  signInMethod,
  isForThisAccount,
  isPending,
  onSignIn,
  onConfirm,
  onCancel,
}: {
  action: "delete" | "restore";
  acceptedMethods: readonly SignInMethod[];
  signInMethod: SignInMethod | undefined;
  isForThisAccount: boolean;
  isPending: boolean;
  onSignIn: (method: SignInMethod) => void;
  onConfirm: () => void;
  onCancel: () => void;
}): React.ReactNode {
  const change = action === "delete" ? "account deletion" : "account recovery";
  return (
    <section aria-label="Confirm account change">
      {signInMethod === undefined ? (
        <ConfirmationSignIn action={action} acceptedMethods={acceptedMethods} onSignIn={onSignIn} />
      ) : (
        <>
          <p>
            After signing in again with the same {signInMethod === "apple" ? "Apple" : "Google"}{" "}
            account, confirm {change}.
          </p>
          <DSButton disabled={isPending || !isForThisAccount} onClick={onConfirm}>
            {action === "delete" ? "Schedule deletion" : "Confirm recovery"}
          </DSButton>
          {!isForThisAccount && (
            <p role="alert">
              {confirmationMismatchCopy({ acceptedMethods, signInMethod }, "challenge")}
            </p>
          )}
        </>
      )}
      <DSButton disabled={isPending} onClick={onCancel}>
        Cancel
      </DSButton>
    </section>
  );
}
