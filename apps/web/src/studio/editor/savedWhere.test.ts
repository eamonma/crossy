// Where a maker's last change is, in each way it can stand: with the device, and with their account.
import { describe, expect, it } from "vitest";
import type { SaveState, SyncStatus } from "../contracts";
import { savedWhere } from "./savedWhere";
import type { SavedWhere } from "./savedWhere";

const saved: SaveState = { status: "saved", at: 0 };
const failed = (reason: "full" | "unavailable" | "gone"): SaveState => ({
  status: "failed",
  reason,
});
const inAccount = (status: SyncStatus) => ({
  asking: false,
  account: { status, clashes: 0, there: false, held: null },
});
const noAccount = { asking: false, account: null };

describe("where the last change is saved", () => {
  it.each<[string, SaveState, SyncStatus, SavedWhere]>([
    ["the account has it", saved, { status: "saved" }, "account"],
    ["it is on its way there", saved, { status: "saving" }, "saving"],
    [
      "it is on its way to the device",
      { status: "saving" },
      { status: "saved" },
      "saving",
    ],
    ["the account can't be reached", saved, { status: "offline" }, "browser"],
    [
      "the account wants a sign-in",
      saved,
      { status: "notSignedIn" },
      "browser",
    ],
    ["the puzzle was never put there", saved, { status: "here" }, "browser"],
    ["the account no longer has it", saved, { status: "gone" }, "browser"],
    ["it is in the account's trash", saved, { status: "deleted" }, "browser"],
    [
      "the page is older than the account's copy",
      saved,
      { status: "tooNew" },
      "browser",
    ],
    [
      "the account won't take it",
      saved,
      { status: "refused", reason: "tooLarge" },
      "browser",
    ],
    [
      "the browser is full, and the account has it",
      failed("full"),
      { status: "saved" },
      "account",
    ],
    [
      "the browser keeps nothing, and the account has it",
      failed("unavailable"),
      { status: "saved" },
      "account",
    ],
    [
      "the browser is full, and the account can't be reached",
      failed("full"),
      { status: "offline" },
      "nowhere",
    ],
    ["another tab deleted it", failed("gone"), { status: "saved" }, "nowhere"],
  ])("%s", (_, save, status, where) => {
    expect(savedWhere(save, inAccount(status))).toBe(where);
  });

  it("is this browser when no account keeps the puzzle", () => {
    expect(savedWhere(saved, noAccount)).toBe("browser");
    expect(savedWhere({ status: "saving" }, noAccount)).toBe("saving");
    expect(savedWhere(failed("full"), noAccount)).toBe("nowhere");
  });

  it("is not said until the account has been asked", () => {
    const asking = { asking: true, account: null };
    expect(savedWhere(saved, asking)).toBeNull();
    expect(savedWhere(failed("full"), asking)).toBe("nowhere");
  });
});
