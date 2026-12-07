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

export type ConversionReader = {
  artifactPrefix: string;
  getConversion(): Promise<
    | (Pick<GrantConversion, "sourceUrl" | "status" | "lastStartedPhase"> & {
        failure?: { failureCategory: ConversionFailureCategory; explanation: string };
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
        const { sourceUrl, status, lastStartedPhase, outcome } = conversion;
        return {
          sourceUrl,
          status,
          lastStartedPhase,
          ...(outcome?.status === "failed"
            ? {
                failure: {
                  failureCategory: outcome.failureCategory,
                  explanation: outcome.explanation,
                },
              }
            : {}),
        };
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
      const { sourceUrl, status, lastStartedPhase } = conversion;
      return {
        sourceUrl,
        status,
        lastStartedPhase,
        ...(conversion.status === "failed"
          ? {
              failure: {
                failureCategory: conversion.failureCategory,
                explanation: conversion.explanation,
              },
            }
          : {}),
      };
    },
    getReadyAudiobookReference: () => grant.getReadyAudiobookReference(conversionId),
    listAudioSegments: () => grant.listAudioSegments(conversionId),
    getAvailableMilliseconds: async () => (await grant.inspect()).duration.availableMilliseconds,
  };
}
