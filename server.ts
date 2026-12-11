import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { rpcContract, SETTINGS_TAG } from "./contract";
import { EMPTY_SETTINGS, fontSettingsSchema, type FontSettings } from "./fonts";

const KEY = "settings";

export default async function plugin(bb: BbPluginApi) {
  async function read(): Promise<FontSettings> {
    const stored = await bb.storage.kv.get(KEY);
    const parsed = fontSettingsSchema.safeParse(stored);
    if (parsed.success) return parsed.data;
    // The next save replaces the stored record, so say what was dropped.
    if (stored !== undefined && stored !== null)
      bb.log.warn(`Ignoring saved font settings that no longer validate: ${parsed.error.message}`);
    return EMPTY_SETTINGS;
  }

  bb.rpc.register(rpcContract, {
    get: read,
    async set(next) {
      await bb.storage.kv.set(KEY, next);
      // Refreshes the `get` read in every open bb window and device.
      bb.rpc.experimental_invalidate([SETTINGS_TAG]);
      return next;
    },
  });
}
