// `/crews` and `/crews/{id}` for whoever is signed in. An account without crews has nothing there. One
// whose features this browser has not heard yet is asked about first, so a crew's address opened on a
// new device does not say the crew is missing.
import { useEffect, useRef, useState } from "react";
import type { Identity } from "../identity";
import { NEW_CREW } from "../nav";
import { PageFrame } from "../ui/PagePanel";
import { CrewMissing, CrewScreen } from "./CrewScreen";
import { useCrewsDesk } from "./desk";
import { CrewsScreen } from "./HomeCrews";
import { keptCrew } from "./newCrew";

export function CrewsRoute({
  crewId,
  laid,
  identity,
  onCrew,
  onKept,
  onLaid,
  onRoom,
  onWait,
  onHome,
  onStart,
}: {
  crewId: string | undefined;
  /** The crew's solved puzzles have the whole screen. */
  laid: boolean;
  identity: Identity;
  onCrew: (crewId: string) => void;
  /** The new crew has been made: its own address, in the place of the new crew's. */
  onKept: (crewId: string) => void;
  /** Give them the whole screen, or go back to the crew's page. */
  onLaid: (crewId: string, open: boolean) => void;
  onRoom: (gameId: string) => void;
  /** Into the waiting room of a puzzle being made. Resolves to why it did not open, or null. */
  onWait: (waitingRoomId: string) => Promise<string | null>;
  onHome: () => void;
  onStart: (crewId: string) => void;
}) {
  const desk = useCrewsDesk();
  // The new crew's page becomes the page of the crew that was made, under the reader's hand, so the two
  // are one page. Coming back to the new crew's address later is coming to that crew.
  const kept = desk === null ? null : (keptCrew(desk.you)?.crewId ?? null);
  const at = crewId === NEW_CREW ? (kept ?? NEW_CREW) : crewId;
  const moved = at !== undefined && at !== crewId;
  const move = useRef(onKept);
  move.current = onKept;
  useEffect(() => {
    if (moved) move.current(at);
  }, [moved, at]);
  const [asked, setAsked] = useState(false);
  const known = desk !== null;
  useEffect(() => {
    if (known) return;
    let live = true;
    void identity
      .loadProfile()
      .catch(() => undefined)
      .then(() => live && setAsked(true));
    return () => {
      live = false;
    };
  }, [identity, known]);

  if (desk === null)
    return asked ? <CrewMissing onHome={onHome} /> : <PageFrame />;
  return at === undefined ? (
    <CrewsScreen desk={desk} onOpen={onCrew} />
  ) : (
    <CrewScreen
      key={at === kept ? NEW_CREW : at}
      desk={desk}
      crewId={at}
      laid={laid}
      onKept={onKept}
      onLaid={(open) => onLaid(at, open)}
      onRoom={onRoom}
      onWait={onWait}
      onHome={onHome}
      onStart={onStart}
    />
  );
}
