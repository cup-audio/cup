import type { Page } from "@playwright/test";

import { expect, gotoPage, type WorkerEnvironment } from "#test-e2e/fixtures.ts";

const CONTROLLED_SOURCE_URL = "https://source.example.test/fixture";
export const SIGN_IN_REDIRECT_TIMEOUT_MILLISECONDS = 30_000;

export async function openNewTrial(
  page: Page,
  workerEnvironment: WorkerEnvironment,
): Promise<{ grantId: string }> {
  const grant = await workerEnvironment.createGrant();

  await gotoPage(page, grant.trialLink);
  await expect(page).toHaveURL(`${workerEnvironment.origin}/app/trials/${grant.grantId}`);
  await expect(page.getByRole("heading", { name: "Just Listen." })).toBeVisible();
  expect(
    await page.evaluate(() => ({
      local: localStorage.length,
      trialBrowserState: localStorage.getItem("cup_trial_browser_state"),
      session: sessionStorage.length,
    })),
  ).toEqual({
    local: 1,
    trialBrowserState: JSON.stringify({ lastGrantId: grant.grantId }),
    session: 0,
  });
  expect(await page.content()).not.toContain("#credential=");

  return { grantId: grant.grantId };
}

export async function startConversion(page: Page): Promise<void> {
  await page.getByLabel("URL").fill(CONTROLLED_SOURCE_URL);
  await page.getByRole("button", { name: "Listen" }).click();
  await expect(page).toHaveURL(/\/app\/(?:conversions|audiobooks)\/[0-9a-f-]+$/);
}

export async function waitForAudiobook(page: Page): Promise<void> {
  await expect(
    page.getByRole("heading", { name: "A deterministic document about careful testing" }),
  ).toBeVisible({ timeout: 90_000 });
}

export async function readAccessToken(page: Page) {
  return page.evaluate(() => {
    const stored = window.localStorage.getItem("cup_supabase_session");
    if (!stored) {
      throw new Error("Expected an authenticated browser session");
    }
    const session: unknown = JSON.parse(stored);
    if (
      !session ||
      typeof session !== "object" ||
      !("access_token" in session) ||
      typeof session.access_token !== "string"
    ) {
      throw new Error("Expected an access token");
    }
    return session.access_token;
  });
}

export async function getTrialSessionHeaders(page: Page): Promise<{ Cookie: string }> {
  const cookies = await page.context().cookies();
  return {
    Cookie: cookies
      .filter((cookie) => cookie.name.startsWith("__Secure-grant-session-"))
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join("; "),
  };
}
