import { describe, expect, it } from "vitest";
import { readReply } from "./reply";

describe("reading a model's reply", () => {
  it("takes an object out of the words round it", () => {
    expect(readReply('Here you go:\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });
  it("takes the last whole one, since a model that corrects itself writes a second", () => {
    expect(readReply('{"a": 1}\nWait.\n{"a": 2}')).toEqual({ a: 2 });
  });
  it("is not fooled by a brace or a quotation mark inside a string", () => {
    expect(readReply('{"1A": "Smile, as }:-) \\" or {"}')).toEqual({
      "1A": 'Smile, as }:-) " or {',
    });
  });
  it("is null when the reply was cut off, or is no object", () => {
    expect(readReply('{"a": [1, 2')).toBeNull();
    expect(readReply("[1, 2]")).toBeNull();
    expect(readReply("no")).toBeNull();
  });
});
