import { queryOptions } from "@tanstack/react-query";
import { useMutation } from "@tanstack/react-query";

import { accountStartResponseSchema } from "@cup/listener-api.routes";

import {
  authStateSnapshot,
  isSignedInAs,
  signIn,
  signOut,
  type SignInMethod,
} from "#src/auth/account-session.js";
import {
  readPendingAccountConversion,
  storePendingAccountConversion,
  clearPendingAccountConversion,
  type PendingAccountConversion,
} from "#src/data-fetching/account-conversion-storage.js";
import { requestApi } from "#src/data-fetching/api-request.js";
import { queryClient } from "#src/data-fetching/query-client.js";
import { QUERY_KEYS } from "#src/data-fetching/query-keys.js";
import { RpcError, SignInCancelledError, UserFacingError } from "#src/errors.js";

export const accountQuery = (subject: string) =>
  queryOptions({
    queryKey: QUERY_KEYS.accountSnapshot(subject),
    queryFn: () => requestApi({ subject }, (client) => client.getAccount()),
    retry: false,
    meta: { errorDisplay: "inline" },
  });

export function invalidateAccountQueries(subject: string) {
  return queryClient.invalidateQueries({ queryKey: QUERY_KEYS.account(subject) });
}

export function invalidateAccountSnapshot(subject: string) {
  return queryClient.invalidateQueries({ queryKey: QUERY_KEYS.accountSnapshot(subject) });
}

export function useSignInMutation() {
  return useMutation({
    meta: { errorDisplay: "inline" },
    mutationFn: async (method: SignInMethod) => {
      try {
        await signIn(method);
      } catch (error) {
        if (!(error instanceof SignInCancelledError)) {
          throw error;
        }
      }
    },
  });
}

export function useSignOutMutation() {
  return useMutation({
    meta: { errorTitle: "Sign-out did not finish." },
    mutationFn: async () => {
      try {
        await signOut();
      } catch (error) {
        if (authStateSnapshot().status !== "signed-out") {
          throw error;
        }
        throw new UserFacingError({
          title: "Signed out on this device, but the server could not confirm it.",
          cause: error,
        });
      }
    },
  });
}

export function useStartAccountConversionMutation(
  onSuccess: (conversionId: string) => Promise<void>,
) {
  return useMutation({
    meta: { errorDisplay: "inline" },
    onError: (failure, request) => {
      if (!isSignedInAs(request.subject)) {
        return;
      }
      if (failure instanceof RpcError && failure.status === 429) {
        const pending = readPendingAccountConversion();
        if (pending?.idempotencyKey === request.idempotencyKey) {
          storePendingAccountConversion({ ...pending, submitted: false });
        }
      }
    },
    mutationFn: async (request: PendingAccountConversion & { subject: string }) =>
      accountStartResponseSchema.parse(
        await requestApi({ subject: request.subject }, (client) =>
          client.startAccountConversion({ sourceUrl: request.sourceUrl }, request.idempotencyKey),
        ),
      ),
    onSuccess: async (result, request) => {
      if (!isSignedInAs(request.subject)) {
        return;
      }
      if (readPendingAccountConversion()?.idempotencyKey === request.idempotencyKey) {
        clearPendingAccountConversion();
      }
      await invalidateAccountQueries(request.subject);
      if (isSignedInAs(request.subject)) {
        await onSuccess(result.conversionId);
      }
    },
  });
}
