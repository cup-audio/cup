import { css } from "@linaria/core";
import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import React from "react";

import {
  ACCOUNT_DIALOG_VARIANTS,
  AccountDialogPrototype,
} from "#src/app/components/account-dialog-prototype.js";
import { AccountLoadError, AccountLoading } from "#src/app/components/account-load-states.js";
import { AccountSettings } from "#src/app/components/account-settings.js";
import { CrashReportsSetting } from "#src/app/components/crash-reports-setting.js";
import { DeleteAccountConfirmation } from "#src/app/components/delete-account-confirmation.js";
import { PageTitle } from "#src/app/components/page-title.js";
import { PrototypeSwitcher, usePrototypeVariant } from "#src/app/components/prototype-switcher.js";
import { DSDialog } from "#src/app/design-system/dialog.js";
import { useCloseRecentsDialog } from "#src/app/use-close-recents-dialog.js";
import { useAccountSession } from "#src/auth/hooks.js";
import {
  clearAccountChallenge,
  readPendingAccountChallenge,
} from "#src/data-fetching/account-confirmation-storage.js";
import { useIsAccountConfirmationPending } from "#src/data-fetching/account-confirmation.js";
import { accountQuery } from "#src/data-fetching/account.js";
import { hasCrashReportsSwitch } from "#src/platform/crash-reporting.js";

export const Route = createFileRoute("/_shell/recent/account")({
  component: AccountDialog,
  loader: async ({ context }) => {
    await context.queryClient.query({ ...accountQuery(context.subject), staleTime: "static" });
  },
  pendingComponent: () => (
    <AccountDialogFrame>
      <AccountLoading />
    </AccountDialogFrame>
  ),
  errorComponent: ({ error }: ErrorComponentProps) => (
    <AccountDialogFrame>
      <AccountLoadError error={error} />
    </AccountDialogFrame>
  ),
});

function AccountDialog(): React.ReactNode {
  const session = useAccountSession();
  const subject = session?.user.id;
  const variant = usePrototypeVariant(ACCOUNT_DIALOG_VARIANTS);
  const close = useCloseRecentsDialog(Route.id);
  const [step, setStep] = React.useState<"settings" | "delete">(() => {
    const pending = readPendingAccountChallenge();
    return pending?.action === "delete" && pending.subject === subject ? "delete" : "settings";
  });

  if (session && step === "delete") {
    return (
      <DeleteAccountConfirmation
        key={session.user.id}
        subject={session.user.id}
        email={session.user.email}
        renderFrame={({ content, actions, focusesFirstField }) => (
          <AccountDialogFrame
            title={<>Delete account?</>}
            onClose={clearAccountChallenge}
            focusesFirstField={focusesFirstField}
            buttonGroupChildren={actions}
          >
            {content}
          </AccountDialogFrame>
        )}
      />
    );
  }

  const switcher = <PrototypeSwitcher variants={ACCOUNT_DIALOG_VARIANTS} current={variant} />;
  if (session && variant.key !== "A") {
    return (
      <>
        <PageTitle name="Account" />
        <AccountDialogPrototype
          key={variant.key}
          variantKey={variant.key}
          session={session}
          onDeleteAccount={() => setStep("delete")}
          onClose={close}
        />
        {switcher}
      </>
    );
  }

  return (
    <>
      <AccountDialogFrame>
        {session && (
          <AccountSettings
            key={session.user.id}
            subject={session.user.id}
            email={session.user.email}
            purpose="settings"
            onDeleteAccount={() => setStep("delete")}
          />
        )}
        {hasCrashReportsSwitch() && <CrashReportsSetting />}
      </AccountDialogFrame>
      {switcher}
    </>
  );
}

function AccountDialogFrame({
  title = <>Account settings</>,
  onClose,
  focusesFirstField = false,
  buttonGroupChildren,
  children,
}: {
  title?: React.ReactNode;
  onClose?: () => void;
  focusesFirstField?: boolean;
  buttonGroupChildren?: React.ReactNode;
  children: React.ReactNode;
}): React.JSX.Element {
  const close = useCloseRecentsDialog(Route.id);
  const isConfirmationPending = useIsAccountConfirmationPending();
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);

  return (
    <>
      <PageTitle name="Account" />
      <DSDialog
        open
        onOpenChange={(open) => {
          if (!open && !isConfirmationPending) {
            onClose?.();
            close();
          }
        }}
        initialFocus={() =>
          (focusesFirstField && contentRef.current?.querySelector("input")) ||
          closeButtonRef.current
        }
        finalFocus={undefined}
        title={title}
        cancelButtonDisabled={isConfirmationPending}
        cancelButtonRef={closeButtonRef}
        buttonGroupChildren={buttonGroupChildren}
      >
        <div
          ref={contentRef}
          className={css`
            display: contents;
          `}
        >
          {children}
        </div>
      </DSDialog>
    </>
  );
}
