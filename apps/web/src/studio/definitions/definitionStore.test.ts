import { describe, expect, it, vi } from "vitest";
import { createDefinitionStore } from "./definitionStore";
import { buildDefinition } from "@crossy/definitions";
import type { DefinitionSource } from "@crossy/definitions";

const tarot = buildDefinition("TAROT", {
  o: { g: [["tarot", "n", "", [["cards"]]]] },
});
const settle = (): Promise<void> => new Promise((r) => setTimeout(r));

describe("the definitions a screen reads", () => {
  it("asks once for each entry and tells of a whole grid once", async () => {
    const lookup = vi.fn((letters: string) =>
      Promise.resolve(letters === "TAROT" ? tarot : null),
    );
    const store = createDefinitionStore({
      lookup,
      coverage: () => Promise.resolve({ complete: true, words: 1 }),
    });
    const heard = vi.fn();
    store.subscribe(heard);
    store.want(["TAROT", "QQQ", "TAROT"]);
    expect(store.read().get("TAROT").status).toBe("loading");
    await settle();
    store.want(["TAROT", "QQQ"]);
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(heard.mock.calls.length).toBeLessThanOrEqual(2);
    expect(store.read().ready("TAROT")).toBe(tarot);
    expect(store.read().get("QQQ")).toEqual({
      status: "ready",
      definition: null,
    });
    expect(store.read().coverage?.complete).toBe(true);
  });

  it("tries again after a failure when asked again", async () => {
    let down = true;
    const source: DefinitionSource = {
      lookup: () =>
        down ? Promise.reject(new Error()) : Promise.resolve(tarot),
      coverage: () => Promise.reject(new Error()),
    };
    const store = createDefinitionStore(source);
    store.want(["TAROT"]);
    await settle();
    expect(store.read().get("TAROT").status).toBe("failed");
    down = false;
    store.want(["TAROT"]);
    await settle();
    expect(store.read().ready("TAROT")).toBe(tarot);
  });
});
