// Which pages are the TV (PROTOCOL.md §12b): the TV's own host serves nothing else, and `/tv` is the
// same screen on any host, for development and the end-to-end suite.
import { describe, expect, it } from "vitest";
import { isTvLocation } from "./tvRoute";

describe("isTvLocation", () => {
  it("is the TV on its own host, whatever the path", () => {
    expect(isTvLocation("tv.crossy.party", "/")).toBe(true);
    expect(isTvLocation("tv.crossy.party", "/game/abc")).toBe(true);
    expect(isTvLocation("tv.localhost", "/")).toBe(true);
  });

  it("is the TV at /tv on any host", () => {
    expect(isTvLocation("crossy.party", "/tv")).toBe(true);
    expect(isTvLocation("127.0.0.1", "/tv/")).toBe(true);
  });

  it("is not the TV anywhere else", () => {
    expect(isTvLocation("crossy.party", "/")).toBe(false);
    expect(isTvLocation("crossy.party", "/game/abc")).toBe(false);
    // The invite host's static page for a scanned code is never the TV, here or there.
    expect(isTvLocation("crossy.party", "/tv/ABC347")).toBe(false);
    expect(isTvLocation("crossy.party", "/tvs")).toBe(false);
    // A host that merely starts with tv is not the TV's host.
    expect(isTvLocation("tvguide.example", "/")).toBe(false);
    expect(isTvLocation("tv", "/")).toBe(false);
  });
});
