import { css } from "@linaria/core";
import { useIsFetching } from "@tanstack/react-query";
import React from "react";

import { ConfirmationSignIn } from "#src/app/components/confirmation-sign-in.js";
import { wavyRuleFormStyles } from "#src/app/components/source-url-form.js";
import { DSButton } from "#src/app/design-system/button.js";
import { DSInput } from "#src/app/design-system/input.js";
import { textStyles } from "#src/app/design-system/text-styles.js";
import { composeClassnames } from "#src/app/utils.js";
import type { SignInMethod } from "#src/auth/account-session.js";
import type { AccountChallenge } from "#src/data-fetching/account-confirmation-storage.js";
import {
  confirmationMismatchCopy,
  useAccountConfirmation,
} from "#src/data-fetching/account-confirmation.js";
import { signInCompletesInPlace } from "#src/platform/account-auth.js";

const styles = {
  description: css`
    display: grid;
    gap: calc(3 * var(--spacing-base));
    color: var(--color-ink-40);

    & > p {
      margin: 0;
    }
  `,
} as const;

async function waitForImages(): Promise<void> {
  const loading = [...document.images].filter((image) => !image.complete);
  await Promise.all(
    loading.map(
      (image) =>
        new Promise<void>((resolve) => {
          image.addEventListener("load", () => resolve(), { once: true });
          image.addEventListener("error", () => resolve(), { once: true });
        }),
    ),
  );
}

function isConfirmationEmail(typed: string, email: string | undefined): boolean {
  return (
    email !== undefined && email !== "" && typed.trim().toLowerCase() === email.trim().toLowerCase()
  );
}

export function DeleteAccountConfirmation({
  subject,
  email,
  renderFrame,
}: {
  subject: string;
  email: string | undefined;
  renderFrame: (parts: {
    content: React.ReactNode;
    actions: React.ReactNode;
    focusesFirstField: boolean;
  }) => React.ReactNode;
}): React.ReactNode {
  const { challenge, isPending, error, begin, signIn, confirm } = useAccountConfirmation(subject);
  const [typedEmail, setTypedEmail] = React.useState("");
  const step = deletionStepOf(challenge, subject);
  const hasReturnedFromSignIn = step.name === "resume";
  const isTypingEmail = step.name === "type-email";
  const [hasReturnedFromRedirect] = React.useState(hasReturnedFromSignIn);
  const hasResumedRef = React.useRef(false);
  const resumeDeletion = React.useEffectEvent(() => {
    if (hasReturnedFromSignIn && !hasResumedRef.current) {
      hasResumedRef.current = true;
      confirm();
    }
  });

  const isFetching = useIsFetching() > 0;
  const canResume =
    hasReturnedFromSignIn &&
    (hasReturnedFromRedirect || signInCompletesInPlace) &&
    !isPending &&
    error === undefined &&
    !isFetching;

  React.useEffect(() => {
    const settled = new AbortController();
    if (canResume) {
      void (async () => {
        await waitForImages();
        if (!settled.signal.aborted) {
          resumeDeletion();
        }
      })();
    }
    return () => settled.abort();
  }, [canResume]);

  const content = (
    <>
      <div className={composeClassnames(textStyles.paragraph, styles.description)}>
        <p>You can recover your account within 7 days.</p>
        {isTypingEmail && <p>Confirm the deletion by typing your email address below</p>}
      </div>
      {step.name === "choose-sign-in" && (
        <ConfirmationSignIn
          action="delete"
          acceptedMethods={step.acceptedMethods}
          onSignIn={signIn}
        />
      )}
      {isTypingEmail && (
        <DSInput
          label="Email address"
          hideLabel
          type="email"
          autoComplete="off"
          placeholder={email}
          value={typedEmail}
          onValueChange={setTypedEmail}
          disabled={isPending}
          sx={{ input: wavyRuleFormStyles.input }}
        />
      )}
      {isPending && <output>{hasReturnedFromSignIn ? "Deleting account…" : "Working…"}</output>}
      {step.name === "type-email" && step.mismatch !== undefined && (
        <p role="alert">{step.mismatch}</p>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );

  const actions = hasReturnedFromSignIn ? (
    error && (
      <DSButton variant="contained" disabled={isPending} onClick={confirm}>
        Try again
      </DSButton>
    )
  ) : (
    <DeleteButton
      isShown={isTypingEmail}
      isEnabled={!isPending && isConfirmationEmail(typedEmail, email)}
      onDelete={() => begin("delete")}
    />
  );

  return renderFrame({ content, actions, focusesFirstField: isTypingEmail });
}

type DeletionStep =
  | { name: "type-email"; mismatch: string | undefined }
  | { name: "choose-sign-in"; acceptedMethods: readonly SignInMethod[] }
  | { name: "resume" };

function deletionStepOf(challenge: AccountChallenge | null, subject: string): DeletionStep {
  if (challenge?.action !== "delete") {
    return { name: "type-email", mismatch: undefined };
  }
  if (challenge.subject !== subject) {
    return { name: "type-email", mismatch: confirmationMismatchCopy(challenge, "challenge") };
  }
  return challenge.signInMethod === undefined
    ? { name: "choose-sign-in", acceptedMethods: challenge.acceptedMethods }
    : { name: "resume" };
}

function DeleteButton({
  isShown,
  isEnabled,
  onDelete,
}: {
  isShown: boolean;
  isEnabled: boolean;
  onDelete: () => void;
}): React.ReactNode {
  return (
    isShown && (
      <DSButton variant="contained" disabled={!isEnabled} onClick={onDelete}>
        Delete account
      </DSButton>
    )
  );
}
