import {
  createConversionArtifactPrefix,
  type AudiobookReference,
  type ConversionFailureCategory,
  type ConversionOwner,
  type SegmentUsage,
} from "@cup/conversion-contracts";
import type { GrantConversion } from "@cup/conversion-grants";
import { CupError } from "@cup/errors";

import type { ApiServerEnvironment } from "#src/api-server-environment.ts";

type ConversionFailure = { failureCategory: ConversionFailureCategory; explanation: string };

export type ConversionReader = {
  artifactPrefix: string;
  getConversion(): Promise<
    | (Pick<GrantConversion, "sourceUrl" | "status" | "lastStartedPhase"> & {
        failure?: ConversionFailure;
      })
    | undefined
  >;
  getReadyAudiobookReference(): Promise<AudiobookReference | undefined>;
  listAudioSegments(): Promise<
    readonly Pick<SegmentUsage, "sequence" | "state" | "actualMilliseconds">[]
  >;
  getAvailableMilliseconds(): Promise<number>;
};

export function resolveConversionReader(
  env: ApiServerEnvironment,
  conversionId: string,
  owner: ConversionOwner,
): ConversionReader {
  const artifactPrefix = createConversionArtifactPrefix(conversionId, owner);

  if (owner.kind === "account") {
    const account = env.ACCOUNTS.get(env.ACCOUNTS.idFromName(owner.accountId));
    return {
      artifactPrefix,
      getConversion: async () => {
        const conversion = await account.getConversion(conversionId);
        if (!conversion) {
          return undefined;
        }
        const { outcome } = conversion;
        return toReaderConversion(conversion, outcome?.status === "failed" ? outcome : undefined);
      },
      getReadyAudiobookReference: async () => {
        if ((await account.inspect()).state !== "active") {
          return undefined;
        }
        const outcome = (await account.getConversion(conversionId))?.outcome;
        if (outcome?.status !== "ready") {
          return undefined;
        }
        if (outcome.audiobookReference.key !== `${artifactPrefix}audiobook.json`) {
          throw new CupError("Private manifest ownership mismatch");
        }
        return outcome.audiobookReference;
      },
      listAudioSegments: () => account.listAudioSegments(conversionId),
      getAvailableMilliseconds: async () => (await account.inspect()).balance.available,
    };
  }

  const grant = env.CONVERSION_GRANTS.get(env.CONVERSION_GRANTS.idFromName(owner.grantId));
  return {
    artifactPrefix,
    getConversion: async () => {
      const conversion = await grant.getConversion(conversionId);
      if (!conversion) {
        return undefined;
      }
      return toReaderConversion(
        conversion,
        conversion.status === "failed" ? conversion : undefined,
      );
    },
    getReadyAudiobookReference: () => grant.getReadyAudiobookReference(conversionId),
    listAudioSegments: () => grant.listAudioSegments(conversionId),
    getAvailableMilliseconds: async () => (await grant.inspect()).duration.availableMilliseconds,
  };
}

function toReaderConversion(
  {
    sourceUrl,
    status,
    lastStartedPhase,
  }: Pick<GrantConversion, "sourceUrl" | "status" | "lastStartedPhase">,
  failure: ConversionFailure | undefined,
) {
  return {
    sourceUrl,
    status,
    lastStartedPhase,
    ...(failure === undefined
      ? {}
      : {
          failure: {
            failureCategory: failure.failureCategory,
            explanation: failure.explanation,
          },
        }),
  };
}
