// The open puzzle's publishing and versions, tied to its saving, to who is signed in, and to the
// moments worth asking again. The page opens one beside the puzzle and closes it with it.
import type {
  CannotPublish,
  Moment,
  PublishingPort,
  PuzzleOnline,
  SessionSource,
  VersionsPort,
} from "../contracts";
import { openPublishing } from "../publishing/openPublishing";
import type { PressStore } from "../publishing/pressStore";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { openVersions } from "../versions/openVersions";
import type { Later } from "./runSync";
import { accountCopyOf } from "./saved";

export interface OnlineDeps {
  readonly publishing: PublishingPort;
  readonly versions: VersionsPort;
  readonly session: SessionSource;
  readonly moments: (listener: (moment: Moment) => void) => () => void;
  readonly presses: PressStore;
  readonly newKey: () => string;
  readonly now: () => number;
  /** Go to where a person signs in, which comes back to this page. */
  readonly signIn: () => void;
  readonly after?: Later;
}

export function openOnline(
  puzzle: OpenedPuzzle,
  {
    session,
    moments,
    presses,
    newKey,
    now,
    signIn,
    after,
    ...ports
  }: OnlineDeps,
  ways: Pick<PuzzleOnline, "saveToAccount" | "inviteHref" | "roomHref">,
): PuzzleOnline & { close(): void } {
  const { id } = puzzle.store.read();
  /** Why this page sends the puzzle to no account at all. */
  const outside = (): "signedOut" | "elsewhere" | "notAllowed" | null => {
    const { account, mayStart } = session.read();
    const notice = puzzle.notice.read();
    if (account === null) return "signedOut";
    if (notice.elsewhere) return "elsewhere";
    return notice.account === null && !mayStart ? "notAllowed" : null;
  };
  const copy = accountCopyOf(puzzle, () => outside() !== null);
  const timers = after === undefined ? {} : { after };
  const versions = openVersions({
    id,
    port: ports.versions,
    copy,
    ...timers,
  });
  const publishing = openPublishing({
    id,
    port: ports.publishing,
    versions: ports.versions,
    copy,
    presses,
    newKey,
    signedIn: () => session.read().account,
    ...timers,
  });
  const wake = (): void => {
    publishing.wake();
    versions.wake();
  };
  const stops = [
    session.subscribe(wake),
    moments((moment) => {
      if (moment !== "tick") wake();
    }),
    versions.subscribe(() => puzzle.hold(versions.read().chosen !== null)),
  ];
  return {
    publishing,
    versions,
    hurdle(): CannotPublish | null {
      const hurdle = copy.hurdle();
      if (hurdle === "noAccount") return outside();
      return hurdle === "clash" ? null : hurdle;
    },
    subscribe(listener) {
      const both = [
        session.subscribe(listener),
        puzzle.notice.subscribe(listener),
      ];
      return () => both.forEach((stop) => stop());
    },
    editHere: puzzle.editHere,
    restore: () => void puzzle.restore().catch(() => {}),
    now,
    signIn,
    ...ways,
    close() {
      for (const stop of stops) stop();
      publishing.close();
      versions.close();
      puzzle.hold(false);
    },
  };
}
