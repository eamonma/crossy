import { describe, expect, it } from "vitest";
import { drawing, drawn, fakeStudio } from "../contracts/fakes";
import { cutBy, readSettings, saveSettings } from "./settings";

const puzzle = () => {
  const studio = fakeStudio(
    drawn(["CAT", "O#.", "DOG"], { symmetry: "rotational" }),
  );
  studio.run({ type: "lock", squares: [8] });
  return studio;
};

describe("puzzle settings", () => {
  it("counts what a smaller grid cuts off, and what is locked there", () => {
    const { document } = puzzle().read();
    expect(cutBy(document, { rows: 2, cols: 3 })).toEqual({
      letters: 3,
      locked: 1,
      blacks: 0,
    });
    expect(cutBy(document, { rows: 5, cols: 5 })).toEqual({
      letters: 0,
      locked: 0,
      blacks: 0,
    });
    expect(cutBy(document, { rows: 3, cols: 1 })).toMatchObject({ blacks: 1 });
  });

  it("saves what changed as one undo step", () => {
    const studio = puzzle();
    const before = studio.read().document;
    saveSettings(studio, {
      ...readSettings(before),
      title: "Pets",
      byline: "A. Maker",
      rows: 2,
      symmetry: "none",
      notes: "Ask about DOG",
    });
    const after = studio.read().document;
    expect(after.meta).toMatchObject({ title: "Pets", byline: "A. Maker" });
    expect(after.rules.symmetry).toBe("none");
    expect(after.notes).toBe("Ask about DOG");
    expect(drawing(after)).toEqual(["CAT", "O#."]);
    studio.undo();
    expect(studio.read().document).toEqual(before);
  });

  it("two saves are two steps, and one that changes nothing is none", () => {
    const studio = puzzle();
    const settings = readSettings(studio.read().document);
    const steps = studio.history().undo.length;
    saveSettings(studio, settings);
    expect(studio.history().undo).toHaveLength(steps);
    saveSettings(studio, { ...settings, title: "One" });
    saveSettings(studio, { ...settings, title: "Two" });
    expect(studio.history().undo).toHaveLength(steps + 2);
  });
});
