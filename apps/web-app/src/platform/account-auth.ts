import { Capacitor } from "@capacitor/core";

import * as android from "#src/platform/account-auth.android.js";
import * as ios from "#src/platform/account-auth.ios.js";
import * as web from "#src/platform/account-auth.web.js";

export type GoogleSignInOptions = { fresh: boolean; chooseAccount: boolean };
export type AppleSignInOptions = { fresh: boolean };

const platform = Capacitor.getPlatform();
export const signInCompletesInPlace = platform === "android" || platform === "ios";
export const initializeAuthStorage =
  platform === "android"
    ? android.initializeAuthStorage
    : platform === "ios"
      ? ios.initializeAuthStorage
      : web.initializeAuthStorage;
export const signInWithGoogle =
  platform === "android"
    ? android.signInWithGoogle
    : platform === "ios"
      ? ios.signInWithGoogle
      : web.signInWithGoogle;
export const signInWithApple =
  platform === "android"
    ? android.signInWithApple
    : platform === "ios"
      ? ios.signInWithApple
      : platform === "web"
        ? web.signInWithApple
        : undefined;
export const completePendingSignIn =
  platform === "android" ? android.completePendingSignIn : async () => {};
export const takeCompletedAppleSignIn =
  platform === "android"
    ? android.takeCompletedAppleSignIn
    : platform === "ios"
      ? ios.takeCompletedAppleSignIn
      : platform === "web"
        ? web.takeCompletedAppleSignIn
        : () => false;
export const appleCredentialOf =
  platform === "android"
    ? android.appleCredentialOf
    : platform === "ios"
      ? ios.appleCredentialOf
      : platform === "web"
        ? web.appleCredentialOf
        : () => undefined;
export const watchAppleCredential = platform === "web" ? web.watchAppleCredential : () => {};
export const watchAppState =
  platform === "android"
    ? android.watchAppState
    : platform === "ios"
      ? ios.watchAppState
      : web.watchAppState;
export const clearNativeSignIn =
  platform === "android"
    ? android.clearNativeSignIn
    : platform === "ios"
      ? ios.clearNativeSignIn
      : web.clearNativeSignIn;
