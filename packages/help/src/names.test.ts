import { parseCatalog } from "@crossy/copy/catalog";
import { describe, expect, it } from "vitest";
import { nameOn, namesIn } from "./names";

const { catalog } = parseCatalog([
  {
    path: "copy/solve.yaml",
    source: `surface: solve
platforms: [web, ios, android]
messages:
  solve.rebus:
    text: Rebus
    note: The key.
    overrides:
      ios: { text: Rebus key, why: A longer one. }
  solve.signIn:
    text: "{provider, select, apple {Continue with Apple} other {Continue}}"
    args: { provider: string }
    note: A button.
  solve.left:
    text: "{count, plural, one {# square left} other {# squares left}}"
    args: { count: number }
    note: A count.
  solve.by:
    text: Made by {name}
    args: { name: string }
    note: A line.
`,
  },
]);
const names = namesIn(catalog);
const on = (key: string, device: "web" | "ios", args = {}) =>
  nameOn(names.get(key)!, device, args);

describe("a name on screen", () => {
  it("is the catalogue's text, and a platform's own where it has one", () => {
    expect(on("solve.rebus", "web")).toBe("Rebus");
    expect(on("solve.rebus", "ios")).toBe("Rebus key");
  });

  it("takes its arguments", () => {
    expect(on("solve.by", "web", { name: "Ada" })).toBe("Made by Ada");
    expect(on("solve.signIn", "web", { provider: "apple" })).toBe(
      "Continue with Apple",
    );
    expect(on("solve.signIn", "web", { provider: "post" })).toBe("Continue");
    expect(on("solve.left", "web", { count: "1" })).toBe("1 square left");
    expect(on("solve.left", "web", { count: "3" })).toBe("3 squares left");
  });
});
