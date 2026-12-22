import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES } from "../contracts";
import { PREFERENCES_KEY, createPreferenceStore } from "./preferences";

describe("Studio preferences", () => {
  it("INV-S13: are kept on the device, apart from any puzzle", () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
    createPreferenceStore(storage).set({ showDefinitions: false });
    expect(createPreferenceStore(storage).read()).toEqual({
      ...DEFAULT_PREFERENCES,
      showDefinitions: false,
    });
    for (const damage of ["{", "3", '{"showDefinitions":"yes"}']) {
      kept.set(PREFERENCES_KEY, damage);
      expect(createPreferenceStore(storage).read()).toEqual(
        DEFAULT_PREFERENCES,
      );
    }
    const none = createPreferenceStore(null);
    none.set({ showToolbar: false });
    expect(none.read().showToolbar).toBe(false);
  });
});
