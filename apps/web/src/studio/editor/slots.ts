// What is in the places the frame keeps (contracts/slots.ts).
import type { FrameSlots } from "../contracts";
import { ReviewFoot } from "../publishing/ReviewFoot";
import { ClashWays } from "../versions/ClashWays";
import { VersionList } from "../versions/VersionList";

/** For a puzzle that can be sent somewhere. Where nothing can, the places stay empty. */
export const SLOTS: FrameSlots = {
  ReviewFoot,
  SavedList: VersionList,
  ClashWays,
};
