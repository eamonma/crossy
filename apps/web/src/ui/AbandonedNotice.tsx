// The abandoned room's notice (iOS SolveScreen `abandonedZone`, Android `AbandonedNotice`): a
// host-ended room freezes the board and says so in one plain line, nothing else (RETHINK.md R10).
// It sits under the board at every width, so the phone, where the keyboard has retired, and the
// desktop, which never had one, read the same.
import { ABANDONED_NOTICE } from "./terminalRoom";

export function AbandonedNotice() {
  return (
    <p
      role="status"
      className="m-0 mt-3 md:mt-4 shrink-0 text-center text-2 font-medium text-text-muted"
    >
      {ABANDONED_NOTICE}
    </p>
  );
}
