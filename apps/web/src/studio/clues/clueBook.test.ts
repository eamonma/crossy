// The maker's saved clues, kept on this device.
import { offersFrom } from "@crossy/studio-desk";
import { describe, expect, it, vi } from "vitest";
import { createClueBook, type KeyValueStorage } from "./clueBook";
import { clueOf } from "@crossy/clues/testing";

function storage(initial: string | null = null): KeyValueStorage & {
  value: string | null;
} {
  return {
    value: initial,
    getItem() {
      return this.value;
    },
    setItem(_key, value) {
      this.value = value;
    },
  };
}
const at = "2026-12-21";

describe("saving a clue", () => {
  it("keeps it by answer, with its italics, across a reload", () => {
    const device = storage();
    const book = createClueBook(device);
    const parts = [{ t: "Rocky", s: ["i" as const] }, { t: " setting" }];
    expect(book.save("PHILLY", { parts, puzzle: "Title", at })).toBe("saved");
    const again = createClueBook(device).read();
    expect(again.clues["PHILLY"]).toEqual([{ parts, puzzle: "Title", at }]);
    expect(again.count).toBe(1);
  });

  it("does not keep the same words twice", () => {
    const book = createClueBook(storage());
    book.save("EEL", { parts: [{ t: "Conger" }], puzzle: "One", at });
    book.save("EEL", { parts: [{ t: "Conger" }], puzzle: "Two", at });
    expect(book.read().clues["EEL"]).toHaveLength(1);
  });

  it("removes one, and forgets an answer with none left", () => {
    const book = createClueBook(storage());
    book.save("EEL", { parts: [{ t: "Conger" }], puzzle: "One", at });
    book.remove("EEL", 0);
    expect(book.read()).toEqual({ clues: {}, count: 0, failed: null });
  });

  it("tells its listeners", () => {
    const book = createClueBook(storage());
    const heard = vi.fn();
    const stop = book.subscribe(heard);
    book.save("EEL", { parts: [{ t: "Conger" }], puzzle: "", at });
    stop();
    book.remove("EEL", 0);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("adds to what another tab saved", () => {
    const device = storage();
    const one = createClueBook(device);
    const two = createClueBook(device);
    one.save("EEL", { parts: [{ t: "Conger" }], puzzle: "", at });
    two.save("ELK", { parts: [{ t: "Antlered grazer" }], puzzle: "", at });
    expect(Object.keys(createClueBook(device).read().clues)).toEqual([
      "EEL",
      "ELK",
    ]);
  });
});

describe("a device that will not keep it", () => {
  it("says so and holds the clue while the page is open", () => {
    const book = createClueBook({
      getItem: () => null,
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    });
    expect(book.save("EEL", { parts: [{ t: "Conger" }], puzzle: "", at })).toBe(
      "failed",
    );
    expect(book.read()).toMatchObject({ count: 1, failed: "full" });
    expect(createClueBook(null).read().failed).toBe("unavailable");
  });

  it("starts empty from text it cannot read", () => {
    expect(createClueBook(storage("{oops")).read().count).toBe(0);
    expect(
      createClueBook(storage('{"v":1,"clues":{"EEL":7}}')).read().count,
    ).toBe(0);
  });
});

describe("offering saved clues", () => {
  it("leaves out one the answer already has", () => {
    const book = createClueBook(storage());
    book.save("EEL", { parts: [{ t: "Conger" }], puzzle: "", at });
    book.save("EEL", { parts: [{ t: "Sushi bar fish" }], puzzle: "", at });
    const offers = offersFrom(book.read(), "EEL", {
      clues: [clueOf("Conger")],
    });
    expect(offers.map((o) => o.parts)).toEqual([[{ t: "Sushi bar fish" }]]);
    expect(offersFrom(book.read(), "ELK", undefined)).toEqual([]);
  });
});
