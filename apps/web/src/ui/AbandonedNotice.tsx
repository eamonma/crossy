// The abandoned room's notice (iOS SolveScreen `abandonedZone`, Android `AbandonedNotice`): a
// host-ended room freezes the board and says so in one plain line, nothing else (RETHINK.md R10).
// It sits under the board at every width, so the phone, where the keyboard has retired, and the
// desktop, which never had one, read the same.
import { Copy } from "@crossy/copy/web";

export function AbandonedNotice() {
  return (
    <p
      role="status"
      className="m-0 mt-3 md:mt-4 shrink-0 text-center text-ui font-medium text-text-muted"
    >
      {Copy.room.ended}
    </p>
  );
}
