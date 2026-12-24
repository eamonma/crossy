import { describe, expect, it } from "vitest";
import { nextScene, scenesFrom } from "../scenes";
import { pileOf } from "./pile";

describe("the pile", () => {
  it("only ever grows, and never past what a page can carry", () => {
    let scenes = scenesFrom("ahead");
    let was = pileOf(scenes, 7);
    for (const step of [
      "ahead",
      "finding",
      "placing",
      "writing",
      "checking",
    ] as const)
      // Minutes of each.
      for (let i = 0; i < 40; i += 1) {
        scenes = nextScene(scenes, step);
        const now = pileOf(scenes, 7);
        expect(now.slice(0, was.length)).toEqual(was);
        was = now;
      }
    expect(was.length).toBeGreaterThan(40);
    expect(was.length).toBeLessThan(65);
    expect(new Set(was.map(({ key }) => key)).size).toBe(was.length);
  });

  it("starts nearly calm, and is worst at the end", () => {
    expect(pileOf(scenesFrom("finding"), 7)).toHaveLength(1);
    const sizes = (["finding", "placing", "writing", "checking"] as const).map(
      (step) => pileOf(scenesFrom(step), 7).length,
    );
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
  });

  it("is another pile for another ask", () => {
    const scenes = scenesFrom("checking");
    expect(pileOf(scenes, 7)).not.toEqual(pileOf(scenes, 8));
  });
});
