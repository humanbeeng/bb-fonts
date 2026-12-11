import type { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { DEVICES, deviceFontsSchema, fontSettingsSchema } from "./fonts";

// The app bundle includes this file, and a git install omits devDependencies,
// so a value import from the SDK's root entry fails to build there. The real
// defineRpcContract is an identity function; only its types matter.
const define: typeof defineRpcContract = (contract) => contract as never;

export const SETTINGS_TAG = "settings";

export const rpcContract = define({
  get: {
    input: z.null(),
    output: deviceFontsSchema,
    tags: () => [SETTINGS_TAG],
  },
  // Saves one device type at a time, so edits made on two devices at once
  // never undo each other. `null` makes iPad or Phone follow Desktop again.
  set: {
    input: z
      .object({
        device: z.enum(DEVICES),
        settings: fontSettingsSchema.nullable(),
      })
      .strict()
      .refine((input) => input.device !== "desktop" || input.settings !== null, {
        message: "Desktop can't follow itself; send empty sections to reset it",
        path: ["settings"],
      }),
    output: deviceFontsSchema,
  },
});
