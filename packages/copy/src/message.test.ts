// The ICU MessageFormat subset (docs/design/copy-catalog.md, "Message syntax"): named
// arguments, at most one plural or select, `#` for the count inside a plural branch.
import { describe, expect, it } from "vitest";
import { MessageSyntaxError, parseMessage, shapeOf } from "./message";

describe("parseMessage", () => {
  it("reads plain text as one text part", () => {
    expect(parseMessage("Skip filled squares")).toEqual([
      { kind: "text", value: "Skip filled squares" },
    ]);
  });

  it("reads a named argument", () => {
    expect(parseMessage("Replace {emoji}")).toEqual([
      { kind: "text", value: "Replace " },
      { kind: "arg", name: "emoji" },
    ]);
  });

  it("tolerates spaces inside the braces", () => {
    expect(parseMessage("{ emoji }")).toEqual([{ kind: "arg", name: "emoji" }]);
  });

  it("reads a plural with # as the count inside its branches", () => {
    expect(
      parseMessage(
        "Use {max, plural, one {# character} other {# characters}} or fewer.",
      ),
    ).toEqual([
      { kind: "text", value: "Use " },
      {
        kind: "plural",
        arg: "max",
        branches: {
          one: [{ kind: "pound" }, { kind: "text", value: " character" }],
          other: [{ kind: "pound" }, { kind: "text", value: " characters" }],
        },
      },
      { kind: "text", value: " or fewer." },
    ]);
  });

  it("reads a select with arguments inside its branches", () => {
    expect(parseMessage("{who, select, me {You} other {{name}}}")).toEqual([
      {
        kind: "select",
        arg: "who",
        branches: {
          me: [{ kind: "text", value: "You" }],
          other: [{ kind: "arg", name: "name" }],
        },
      },
    ]);
  });

  it("keeps # literal outside a plural branch", () => {
    expect(parseMessage("Press # to start")).toEqual([
      { kind: "text", value: "Press # to start" },
    ]);
  });

  it("keeps apostrophes literal (no ICU quoting)", () => {
    expect(parseMessage("Couldn't reach Crossy.")).toEqual([
      { kind: "text", value: "Couldn't reach Crossy." },
    ]);
  });

  it("allows an empty branch", () => {
    expect(parseMessage("{p, select, email {Email} other {}}")).toEqual([
      {
        kind: "select",
        arg: "p",
        branches: { email: [{ kind: "text", value: "Email" }], other: [] },
      },
    ]);
  });

  it.each([
    ["an unclosed argument", "Replace {emoji"],
    ["a stray closing brace", "Replace emoji}"],
    ["an empty argument", "Replace {}"],
    ["a bad argument name", "Replace {1emoji}"],
    ["an unsupported format type", "Count {n, number}"],
    ["a date format", "On {d, date, short}"],
    ["a plural branch without braces", "{n, plural, one # other #}"],
    ["a plural with no branches", "{n, plural, }"],
    ["an exact-value plural branch", "{n, plural, =0 {none} other {#}}"],
    ["a repeated branch", "{n, plural, one {#} one {#} other {#}}"],
  ])("rejects %s", (_label, source) => {
    expect(() => parseMessage(source)).toThrow(MessageSyntaxError);
  });
});

describe("shapeOf (the plural or select hoisted to whole sentences)", () => {
  it("leaves a message without plural or select simple", () => {
    expect(shapeOf(parseMessage("Replace {emoji}"))).toEqual({
      kind: "simple",
      parts: [
        { kind: "text", value: "Replace " },
        { kind: "arg", name: "emoji" },
      ],
    });
  });

  it("hoists a plural so every branch is a whole sentence", () => {
    expect(
      shapeOf(
        parseMessage(
          "Use {max, plural, one {# character} other {# characters}} or fewer.",
        ),
      ),
    ).toEqual({
      kind: "plural",
      arg: "max",
      branches: {
        one: [
          { kind: "text", value: "Use " },
          { kind: "pound" },
          { kind: "text", value: " character or fewer." },
        ],
        other: [
          { kind: "text", value: "Use " },
          { kind: "pound" },
          { kind: "text", value: " characters or fewer." },
        ],
      },
    });
  });

  it("hoists a select the same way", () => {
    expect(
      shapeOf(
        parseMessage("Signed in{p, select, email { with email} other {}}."),
      ),
    ).toEqual({
      kind: "select",
      arg: "p",
      branches: {
        email: [{ kind: "text", value: "Signed in with email." }],
        other: [{ kind: "text", value: "Signed in." }],
      },
    });
  });
});
