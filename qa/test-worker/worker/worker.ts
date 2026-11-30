import { WorkflowEntrypoint } from "cloudflare:workers";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";

import sourceHtml from "#worker/fixtures/source.html";
import { createTrackedSpeechProvider, handleSpeechControl } from "#worker/speech-controls.ts";

import { AccountDurableObject } from "@cup/accounts";
import { createApiServer } from "@cup/api-server";
import { type ConversionParams, type SegmentWorkflowParams } from "@cup/conversion-contracts";
import { ConversionGrantDurableObject } from "@cup/conversion-grants";
import {
  runPrepareAudiobookWorkflow,
  runAudioSegmentWorkflow,
} from "@cup/create-audiobook-from-url-workflow";
import {
  createFakeNarrationContentSelector,
  createFakeNarrationLanguageDetector,
} from "@cup/narration-source-analysis/fake";
import { createControlledSourceMaterialPreparer } from "@cup/prepare-source-material/fake";
import { RegistryDurableObject } from "@cup/registry";

import { REQUEST_LOG_PREFIX } from "#src/request-log.ts";

const CONTROLLED_SOURCE_URL = "https://source.example.test/fixture";
const CONTROLLED_COVER_IMAGE = {
  url: "https://source.example.test/cover.png",
  alternativeText: "A deterministic cover image",
};
const CONTROLLED_COVER_IMAGE_BYTES = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==",
  ),
  (character) => character.codePointAt(0) ?? 0,
);

export { RegistryDurableObject, AccountDurableObject, ConversionGrantDurableObject };

export class PrepareAudiobookQaWorkflow extends WorkflowEntrypoint<Env, ConversionParams> {
  override run(event: WorkflowEvent<ConversionParams>, step: WorkflowStep) {
    assertNoPaidAiBindings(this.env);
    const scenario = parseQaScenario(this.env.QA_SCENARIO);

    return runPrepareAudiobookWorkflow({
      env: this.env,
      event: { ...event, payload: event.payload },
      step,
      services: {
        prepareSourceMaterial: createControlledSourceMaterialPreparer({
          url: CONTROLLED_SOURCE_URL,
          html: sourceHtml,
          coverImage: CONTROLLED_COVER_IMAGE,
        }),
        loadCoverImage: async () => ({
          result: "loaded",
          bytes: CONTROLLED_COVER_IMAGE_BYTES,
          contentType: "image/png",
        }),
        selectNarrationContent: createFakeNarrationContentSelector(
          scenario === "preparation-failure"
            ? { failure: new NonRetryableError("Selection failed.") }
            : {},
        ),
        detectNarrationLanguage: createFakeNarrationLanguageDetector({ answer: "en" }),
      },
    });
  }
}

export class SynthesizeAudioSegmentQaWorkflow extends WorkflowEntrypoint<
  Env,
  SegmentWorkflowParams
> {
  override run(event: WorkflowEvent<SegmentWorkflowParams>, step: WorkflowStep) {
    assertNoPaidAiBindings(this.env);
    return runAudioSegmentWorkflow({
      env: this.env,
      event,
      step,
      ai: createTrackedSpeechProvider(this.env.AUDIO_BUCKET, parseQaScenario(this.env.QA_SCENARIO)),
    });
  }
}

const apiServer = createApiServer({
  validateOperatorAccess: (request) =>
    Promise.resolve(request.headers.get("Cf-Access-Token") === "local-access-token"),
});

const NARRATION_TRACK_PATH = /^\/api\/files\/audiobooks\/[^/]+\/narration-track\.mp3$/u;
const THROTTLE_INTERVAL_MILLISECONDS = 100;

type QaEnvironment = Env & {
  QA_TRACK_BYTES_PER_SECOND?: string;
};

export default {
  async fetch(request, env: QaEnvironment, context) {
    await logRequest(request);
    const control = await handleSpeechControl(request, env.AUDIO_BUCKET);
    const response = control ?? (await apiServer.fetch(request, env, context));
    const trackBytesPerSecond = parseTrackBytesPerSecond(env.QA_TRACK_BYTES_PER_SECOND);
    if (
      trackBytesPerSecond === undefined ||
      !NARRATION_TRACK_PATH.test(new URL(request.url).pathname)
    ) {
      return response;
    }
    return throttle(response, trackBytesPerSecond);
  },
} satisfies ExportedHandler<QaEnvironment>;

function parseTrackBytesPerSecond(value: string | undefined): number | undefined {
  if (value === undefined || value === "") {
    return undefined;
  }
  const bytesPerSecond = Number(value);
  if (!Number.isInteger(bytesPerSecond) || bytesPerSecond <= 0) {
    throw new Error(`Invalid QA_TRACK_BYTES_PER_SECOND: ${value}`);
  }
  return bytesPerSecond;
}

function throttle(response: Response, bytesPerSecond: number): Response {
  const contentLength = response.headers.get("Content-Length");
  if (response.body === null || contentLength === null) {
    return response;
  }
  const chunkBytes = Math.max(
    1,
    Math.round((bytesPerSecond * THROTTLE_INTERVAL_MILLISECONDS) / 1_000),
  );
  const reader = response.body.getReader();
  let pending = new Uint8Array(0);
  const throttled = new ReadableStream<Uint8Array>({
    async pull(controller) {
      while (pending.byteLength < chunkBytes) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        const joined = new Uint8Array(pending.byteLength + value.byteLength);
        joined.set(pending);
        joined.set(value, pending.byteLength);
        pending = joined;
      }
      if (pending.byteLength === 0) {
        controller.close();
        return;
      }
      await scheduler.wait(THROTTLE_INTERVAL_MILLISECONDS);
      controller.enqueue(pending.slice(0, chunkBytes));
      pending = pending.slice(chunkBytes);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
  const body = throttled.pipeThrough(new FixedLengthStream(Number(contentLength)));
  return new Response(body, response);
}

async function logRequest(request: Request): Promise<void> {
  const url = new URL(request.url);
  console.log(
    `${REQUEST_LOG_PREFIX}${JSON.stringify({
      method: request.method,
      path: url.pathname + url.search,
      headers: Object.fromEntries(request.headers),
      ...((request.method === "POST" || request.method === "PUT") && {
        body: await request.clone().text(),
      }),
    })}`,
  );
}

type QaScenario =
  | "success"
  | "tts-failure"
  | "speech-gated"
  | "long-speech"
  | "preparation-failure";

function parseQaScenario(value: string): QaScenario {
  if (
    value === "success" ||
    value === "tts-failure" ||
    value === "speech-gated" ||
    value === "long-speech" ||
    value === "preparation-failure"
  ) {
    return value;
  }

  throw new Error(`Unknown QA scenario: ${value}`);
}

function assertNoPaidAiBindings(env: Env): void {
  const forbiddenBindings = ["AI", "CLOUDFLARE_API_KEY", "CLOUDFLARE_API_TOKEN"];
  const configuredBinding = forbiddenBindings.find((binding) => binding in env);

  if (configuredBinding !== undefined) {
    throw new Error(`Paid AI configuration is forbidden in E2E: ${configuredBinding}`);
  }
}
