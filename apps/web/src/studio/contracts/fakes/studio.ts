// An open puzzle that is saved nowhere, for tests and lab pages. The store is the real one.
import { createStudioStore } from "../../store/studioStore";
import type { OwnedStudioStore } from "../../store/studioStore";
import type { StudioDocument } from "../document";
import { fakeRules } from "./rules";

export function fakeStudio(
  document: StudioDocument,
  options: { now?: () => number; history?: unknown; editable?: boolean } = {},
): OwnedStudioStore {
  const { now = () => Date.now(), ...rest } = options;
  return createStudioStore(
    { id: "a-puzzle", document, savedAt: 0, ...rest },
    { rules: fakeRules, now },
  );
}
