// The abandoned room's notice (iOS SolveScreen `abandonedZone`, Android `AbandonedNotice`): a
// host-ended room freezes the board and says so in one plain line, nothing else (RETHINK.md R10).
// It sits under the board at every width: on a phone where the keyboard was, on a desk in the
// reactions' row (solveLayout/frame.css).
import { Copy } from "@crossy/copy/web";

export function AbandonedNotice() {
  return (
    <p
      role="status"
      className="solve-notice m-0 mt-3 shrink-0 text-center text-ui font-medium text-text-muted"
    >
      {Copy.room.ended}
    </p>
  );
}
