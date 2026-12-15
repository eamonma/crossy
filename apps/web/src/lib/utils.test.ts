import { describe, expect, it } from "vitest";
import { cn } from "./utils";

// tailwind-merge sorts a class into a group by its name. A size it does not know reads as a
// text colour, so a recipe that merges a size with a colour would drop the size.
describe("cn: the type scale's sizes merge as sizes", () => {
  it.each(["caption", "ui", "body", "lead", "title", "masthead", "display"])(
    "text-%s survives beside a colour class",
    (role) => {
      expect(cn(`text-${role}`, "text-text-muted")).toBe(
        `text-${role} text-text-muted`,
      );
    },
  );

  it("a later size replaces an earlier one, and a later colour an earlier colour", () => {
    expect(cn("text-ui text-text", "text-body text-text-muted")).toBe(
      "text-body text-text-muted",
    );
  });

  it("a size with a line-height modifier is still a size", () => {
    expect(cn("text-lead/7", "text-text")).toBe("text-lead/7 text-text");
  });
});
