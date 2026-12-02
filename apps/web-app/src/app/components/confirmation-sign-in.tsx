import React from "react";

import { SignInButtons } from "#src/app/components/sign-in-dialog.js";
import type { SignInMethod } from "#src/auth/account-session.js";

const SIGN_IN_METHOD_ORDER: readonly SignInMethod[] = ["apple", "google", "test-account"];

export function ConfirmationSignIn({
  action,
  acceptedMethods,
  onSignIn,
}: {
  action: "delete" | "restore";
  acceptedMethods: readonly SignInMethod[];
  onSignIn: (method: SignInMethod) => void;
}): React.ReactNode {
  return (
    <>
      <p>
        Sign in again to confirm {action === "delete" ? "account deletion" : "account recovery"}.
      </p>
      <SignInButtons
        signInMethods={SIGN_IN_METHOD_ORDER.filter((method) => acceptedMethods.includes(method))}
        pendingMethod={undefined}
        onSignIn={onSignIn}
      />
      {action === "delete" && acceptedMethods.includes("apple") && (
        <p>
          Can&apos;t sign in with Apple? Email{" "}
          <a href="mailto:support@cup.audio">support@cup.audio</a>.
        </p>
      )}
    </>
  );
}
