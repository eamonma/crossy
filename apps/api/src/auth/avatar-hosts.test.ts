import { describe, expect, it } from "vitest";
import { readAvatarHosts } from "./avatar-hosts";

describe("AVATAR_HOSTS (DESIGN.md §8)", () => {
  it("is empty when unset or blank", () => {
    expect(readAvatarHosts({})).toEqual([]);
    expect(readAvatarHosts({ AVATAR_HOSTS: " , " })).toEqual([]);
  });

  it("splits on commas, trims, and lowercases ASCII as a parsed URL's host is (INV-1)", () => {
    expect(
      readAvatarHosts({ AVATAR_HOSTS: "Pictures.example, id.example," }),
    ).toEqual(["pictures.example", "id.example"]);
  });
});
