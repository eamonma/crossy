// The devices bodies (PROTOCOL.md section 12d, "Notifications").
import { describe, expect, it } from "vitest";
import { readDevice, readForgetDevice } from "./device";

const token = "0123456789abcdef".repeat(4);

describe("a phone that is sent notifications", () => {
  it("is a token and Apple's host for it, and nothing else that was sent", () => {
    for (const environment of ["sandbox", "production"])
      expect(readDevice({ token, environment, name: "Maya's iPhone" })).toEqual(
        {
          token,
          environment,
        },
      );
    expect(readForgetDevice({ token })).toBe(token);
  });

  it("takes only lowercase hex for a token, which goes into an address", () => {
    for (const wrong of [
      undefined,
      null,
      7,
      "",
      token.slice(0, 31),
      "a".repeat(513),
      token.toUpperCase(),
      `${token}/../x`,
      `${token}\n`,
      `${token} `,
    ]) {
      expect(readDevice({ token: wrong, environment: "sandbox" })).toBeNull();
      expect(readForgetDevice({ token: wrong })).toBeNull();
    }
    for (const length of [32, 64, 160, 512])
      expect(readForgetDevice({ token: "a".repeat(length) })).not.toBeNull();
  });

  it("refuses a host Apple does not have, and a body that is none", () => {
    for (const environment of [undefined, "staging", "Sandbox", 1])
      expect(readDevice({ token, environment })).toBeNull();
    for (const body of [undefined, null, [], "x"]) {
      expect(readDevice(body)).toBeNull();
      expect(readForgetDevice(body)).toBeNull();
    }
  });
});
