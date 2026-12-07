import { CloudflareClient } from "@sentry/cloudflare";
import {
  createStackParser,
  createTransport,
  resolvedSyncPromise,
  type Envelope,
} from "@sentry/core";
import { expect, test } from "vitest";

import { CupError } from "@cup/errors";

import { forgetWrapperCapturesIntegration } from "#src/forget-wrapper-captures.ts";

function createRecordingClient(): { client: CloudflareClient; envelopes: Envelope[] } {
  const envelopes: Envelope[] = [];
  const client = new CloudflareClient({
    dsn: "https://public@sentry.invalid/1",
    integrations: [],
    stackParser: createStackParser(),
    transport: (options) =>
      createTransport(options, (request) => {
        envelopes.push(JSON.parse(String(request.body).split("\n")[0] ?? "{}"));
        return resolvedSyncPromise({});
      }),
  });
  client.addIntegration(forgetWrapperCapturesIntegration());
  return { client, envelopes };
}

test("the Hono instrumentation's capture after Cup's capture in onError sends nothing", async () => {
  const { client, envelopes } = createRecordingClient();
  const error = new CupError("The route failed.");

  client.captureException(error);
  client.captureException(error, {
    mechanism: { handled: false, type: "auto.http.hono.context_error" },
  });
  await client.flush();

  expect(envelopes).toHaveLength(1);
});

test("a Durable Object wrapper's capture still lets Cup's capture of the same error through", async () => {
  const { client, envelopes } = createRecordingClient();
  const error = new CupError("Conversion grant is not initialized");

  client.captureException(error, {
    mechanism: { handled: false, type: "auto.faas.cloudflare.durable_object" },
  });
  client.captureException(error);
  await client.flush();

  expect(envelopes).toHaveLength(2);
});
