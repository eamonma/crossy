// Where the last change to the open puzzle is saved, as the top bar says it. Pure.
import type { SaveState } from "../contracts";
import type { PuzzleNotice } from "../store/openPuzzle";

export type SavedWhere =
  | "account"
  /** On this device and not in the account: another browser or device does not show it. */
  | "browser"
  | "saving"
  | "nowhere";

/** Null: not known yet, so nothing is said. */
export function savedWhere(
  save: SaveState,
  { account, asking }: Pick<PuzzleNotice, "account" | "asking">,
): SavedWhere | null {
  const there = account?.status.status;
  if (save.status === "failed")
    // A browser that is full, or keeps nothing, does not stop the account from having it.
    return save.reason !== "gone" && there === "saved" ? "account" : "nowhere";
  if (save.status === "saving" || there === "saving") return "saving";
  if (asking) return null;
  return there === "saved" ? "account" : "browser";
}
