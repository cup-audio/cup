import { css } from "@linaria/core";
import { useIsFetching } from "@tanstack/react-query";
import React from "react";

import { wavyRuleFormStyles } from "#src/app/components/source-url-form.js";
import { DSButton } from "#src/app/design-system/button.js";
import { DSInput } from "#src/app/design-system/input.js";
import { textStyles } from "#src/app/design-system/text-styles.js";
import { composeClassnames } from "#src/app/utils.js";
import { useAccountConfirmation } from "#src/data-fetching/account-confirmation.js";
import { signInCompletesInPlace } from "#src/platform/account-auth.js";

export const RECOVERY_WINDOW_NOTE = "You can recover your account within 7 days.";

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
  const { challenge, isPending, error, begin, confirm } = useAccountConfirmation(subject);
  const [typedEmail, setTypedEmail] = React.useState("");
  const hasReturnedFromSignIn = challenge?.action === "delete" && challenge.subject === subject;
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
        <p>{RECOVERY_WINDOW_NOTE}</p>
        {!hasReturnedFromSignIn && <p>Confirm the deletion by typing your email address below</p>}
      </div>
      {!hasReturnedFromSignIn && (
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
    <DSButton
      variant="contained"
      disabled={isPending || !isConfirmationEmail(typedEmail, email)}
      onClick={() => begin("delete")}
    >
      Delete account
    </DSButton>
  );

  return renderFrame({ content, actions, focusesFirstField: !hasReturnedFromSignIn });
}
