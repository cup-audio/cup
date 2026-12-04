import {
  buildPlaywrightServerImage,
  derivePlaywrightServerImage,
  type PlaywrightServerImage,
} from "@patricktree-stack/config-playwright/playwright-server-image";
import childProcess from "node:child_process";
import util from "node:util";

import { readVersion, type Unreadable } from "#src/key-file.ts";

export type PlaywrightToolchainKey = {
  baseImageTag: string;
  serverImage: { tag: string; id: string | Unreadable };
};

const CONTAINER_COMMAND_TIMEOUT_MS = 15_000;

const execFile = util.promisify(childProcess.execFile);

export async function readPlaywrightToolchainKey(): Promise<PlaywrightToolchainKey> {
  const image = derivePlaywrightServerImage();

  return {
    baseImageTag: image.baseImageTag,
    serverImage: { tag: image.tag, id: await readImageId(image) },
  };
}

async function readImageId(image: PlaywrightServerImage): Promise<string | Unreadable> {
  const inspectArgs = ["image", "inspect", image.tag];
  return readVersion(`\`container ${inspectArgs.join(" ")}\``, async () => {
    let id = await inspectImageId(inspectArgs);
    if (id === undefined) {
      await buildPlaywrightServerImage(image);
      id = await inspectImageId(inspectArgs);
    }
    if (id === undefined || id === "") {
      throw new Error("printed no image ID");
    }
    return id;
  });
}

async function inspectImageId(inspectArgs: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await execFile("container", inspectArgs, {
      timeout: CONTAINER_COMMAND_TIMEOUT_MS,
    });
    return readImageIdFromInspectOutput(stdout);
  } catch (error) {
    if (isNoSuchImageError(error)) {
      return undefined;
    }
    throw error;
  }
}

function readImageIdFromInspectOutput(stdout: string): string {
  const parsed: unknown = JSON.parse(stdout);
  const image: unknown = Array.isArray(parsed) ? parsed[0] : undefined;
  if (
    typeof image === "object" &&
    image !== null &&
    "id" in image &&
    typeof image.id === "string"
  ) {
    return image.id;
  }
  return "";
}

function isNoSuchImageError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "stderr" in error &&
    /no such image|image not found/i.test(String(error.stderr))
  );
}
