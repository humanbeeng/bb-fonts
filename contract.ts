import type { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { fontSettingsSchema } from "./fonts";

// The app bundle includes this file, and a git install omits devDependencies,
// so a value import from the SDK's root entry fails to build there. The real
// defineRpcContract is an identity function; only its types matter.
const define: typeof defineRpcContract = (contract) => contract as never;

export const SETTINGS_TAG = "settings";

export const rpcContract = define({
  get: {
    input: z.null(),
    output: fontSettingsSchema,
    tags: () => [SETTINGS_TAG],
  },
  set: {
    input: fontSettingsSchema,
    output: fontSettingsSchema,
  },
});
