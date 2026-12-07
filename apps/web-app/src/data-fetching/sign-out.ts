import { useMutation } from "@tanstack/react-query";

import { signOut } from "#src/auth/account-session.js";

export function useSignOutMutation() {
  return useMutation({
    meta: { errorTitle: "Signed out on this device, but the server could not confirm it." },
    mutationFn: signOut,
  });
}
