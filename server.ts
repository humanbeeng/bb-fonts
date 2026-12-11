import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { rpcContract, SETTINGS_TAG } from "./contract";
import { DEVICES, readDeviceFonts, type Device } from "./fonts";

// Desktop keeps the key every earlier version wrote its one record to, so
// that record is Desktop's with nothing to migrate, and an earlier version
// installed again still finds it.
const KEYS: Record<Device, string> = {
  desktop: "settings",
  ipad: "settings:ipad",
  phone: "settings:phone",
};

export default async function plugin(bb: BbPluginApi) {
  async function read() {
    const stored = await Promise.all(DEVICES.map((device) => bb.storage.kv.get(KEYS[device])));
    return readDeviceFonts(
      Object.fromEntries(DEVICES.map((device, i) => [device, stored[i]])) as Record<Device, unknown>,
      (message) => bb.log.warn(message),
    );
  }

  bb.rpc.register(rpcContract, {
    get: read,
    async set({ device, settings }) {
      if (settings) await bb.storage.kv.set(KEYS[device], settings);
      else await bb.storage.kv.delete(KEYS[device]);
      // Refreshes the `get` read in every open bb window and device.
      bb.rpc.experimental_invalidate([SETTINGS_TAG]);
      return read();
    },
  });
}
