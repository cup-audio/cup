import { delay, http, HttpResponse } from "msw";

import { accountStory } from "#src/ui-gallery/account-fixtures.jsx";

const LOGOUT_PATH = "*/__story/auth/v1/logout";
const confirmedLogout = http.post(LOGOUT_PATH, () => new HttpResponse(null, { status: 204 }));

export const ActiveAccount = accountStory({ path: "/recent/account" });
export const LoadingAccount = accountStory({
  path: "/recent/account",
  handlers: [http.get("/api/account", () => delay("infinite"))],
});
export const SetupPending = accountStory({ path: "/recent/account", setupFailure: true });
export const RecoveryAvailable = accountStory({
  path: "/recent/account",
  state: "deletion_scheduled",
});
export const ConfirmRecovery = accountStory({
  path: "/recent/account",
  state: "deletion_scheduled",
  confirmation: "restore",
});
export const FinalDeletion = accountStory({ path: "/recent/account", state: "deleting" });

export const SetupRecovers = accountStory({ path: "/recent/account", setupFailure: "once" });
export const DeletionScheduled = accountStory({
  path: "/recent/account",
  confirmation: "delete",
  handlers: [
    http.post("/api/account/deletion", () =>
      HttpResponse.json({ state: "deletion_scheduled", recoveryDeadlineMs: 1893456000000 }),
    ),
    confirmedLogout,
  ],
});
export const ConfirmDeletionPending = accountStory({
  path: "/recent/account",
  confirmation: "delete",
  handlers: [http.post("/api/account/deletion", () => delay("infinite"))],
});
export const SignOut = accountStory({
  path: "/recent/account",
  handlers: [confirmedLogout],
});
export const SignOutWhileDeletionScheduled = accountStory({
  path: "/recent/account",
  state: "deletion_scheduled",
  handlers: [confirmedLogout],
});
export const SignOutCannotClearSession = accountStory({
  path: "/recent/account",
  sessionRemovalFails: true,
  handlers: [confirmedLogout],
});
export const SignOutUnconfirmed = accountStory({
  path: "/recent/account",
  handlers: [http.post(LOGOUT_PATH, () => HttpResponse.error())],
});

export const PrototypeB = accountStory({ path: "/recent/account?variant=B" });
export const PrototypeBDeletionScheduled = accountStory({
  path: "/recent/account?variant=B",
  state: "deletion_scheduled",
});

export const PrototypeC = accountStory({ path: "/recent/account?variant=C" });
export const PrototypeCDeletionScheduled = accountStory({
  path: "/recent/account?variant=C",
  state: "deletion_scheduled",
});

export const PrototypeD = accountStory({ path: "/recent/account?variant=D" });
export const PrototypeDDeletionScheduled = accountStory({
  path: "/recent/account?variant=D",
  state: "deletion_scheduled",
});

export const PrototypeE = accountStory({ path: "/recent/account?variant=E" });
export const PrototypeEDeletionScheduled = accountStory({
  path: "/recent/account?variant=E",
  state: "deletion_scheduled",
});
