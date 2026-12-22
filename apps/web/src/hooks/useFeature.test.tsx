// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { createMockIdentity } from "../identity";
import { useFeature } from "./useFeature";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const ACCOUNT = {
  userId: "u1",
  displayName: "Ada",
  isAnonymous: false,
  avatarUrl: null,
};

describe("useFeature", () => {
  it.each([
    ["an account with it", { ...ACCOUNT, features: ["studio" as const] }, true],
    ["an account without it", ACCOUNT, false],
    [
      "a guest carrying it",
      { ...ACCOUNT, isAnonymous: true, features: ["studio" as const] },
      false,
    ],
    ["nobody signed in", null, false],
  ])("for %s", async (_who, session, on) => {
    const identity = createMockIdentity(
      session === null ? {} : { initialSession: session },
    );
    let read: boolean | undefined;
    function Probe() {
      read = useFeature(identity, "studio");
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<Probe />));
    expect(read).toBe(on);
    await act(async () => root.unmount());
  });
});
