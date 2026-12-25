// `/crews` and `/crews/{id}` for whoever is signed in. An account without crews has nothing there. One
// whose features this browser has not heard yet is asked about first, so a crew's address opened on a
// new device does not say the crew is missing.
import { useEffect, useState } from "react";
import type { Identity } from "../identity";
import { PageFrame } from "../ui/PagePanel";
import { CrewMissing, CrewScreen } from "./CrewScreen";
import { useCrewsDesk } from "./desk";
import { CrewsScreen } from "./HomeCrews";

export function CrewsRoute({
  crewId,
  identity,
  onCrew,
  onRoom,
  onWait,
  onHome,
  onStart,
}: {
  crewId: string | undefined;
  identity: Identity;
  onCrew: (crewId: string) => void;
  onRoom: (gameId: string) => void;
  /** Into the waiting room of a puzzle being made. Resolves to why it did not open, or null. */
  onWait: (waitingRoomId: string) => Promise<string | null>;
  onHome: () => void;
  onStart: (crewId: string) => void;
}) {
  const desk = useCrewsDesk();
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
  return crewId === undefined ? (
    <CrewsScreen desk={desk} onOpen={onCrew} />
  ) : (
    <CrewScreen
      desk={desk}
      crewId={crewId}
      onRoom={onRoom}
      onWait={onWait}
      onHome={onHome}
      onStart={onStart}
    />
  );
}
