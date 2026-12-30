import { describe, expect, it } from "vitest";
import { publicOrigin } from "./origin";

describe("the origin a page of ours is on", () => {
  it.each([
    // TLS ends in front of this service, so its own requests are always plain ones.
    ["http://crossy.ing/s/abc", "https://crossy.ing"],
    ["http://rest.crossy.party/s/abc?v=2", "https://rest.crossy.party"],
    ["https://crossy.ing/s/abc", "https://crossy.ing"],
    // On somebody's own machine or network there is no TLS.
    ["http://localhost:8080/s/abc", "http://localhost:8080"],
    ["http://127.0.0.1:8080/s/abc", "http://127.0.0.1:8080"],
    ["http://[::1]:8080/s/abc", "http://[::1]:8080"],
    ["http://192.168.1.20:8080/s/abc", "http://192.168.1.20:8080"],
    ["http://desk.local:8080/s/abc", "http://desk.local:8080"],
    ["http://api.railway.internal:8080/s", "http://api.railway.internal:8080"],
  ])("%s is on %s", (asked, origin) => {
    expect(publicOrigin(asked)).toBe(origin);
  });
});
