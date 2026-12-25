// Asking for a puzzle on a page of its own: what is typed and chosen, whom for, and what the ask came to.
// The poster on a phone and the form on a wide screen are two drawings of this, so turning a phone on its
// side keeps every word.
import { useEffect, useRef, useState } from "react";
import type { AskSlopRequest, Crew, SlopWait } from "@crossy/protocol";
import { waitScreen } from "@crossy/protocol";
import { useCrewsDesk } from "../crews/desk";
import { crewName } from "../crews/words";
import { tokenOf } from "./api";
import type { SlopApi, WhyNot } from "./api";
import { forget, latelyIn, remember } from "./lately";
import { isOver } from "./say";
import { usePuzzlesLeft } from "./usePuzzlesLeft";
import type { PuzzlesLeft } from "./usePuzzlesLeft";
import { NOTHING_ASKED } from "./asking";
import type { Asking } from "./asking";

/** Whom a puzzle is for. */
export interface Whom {
  readonly you: string;
  /** Every crew there is to choose. With none there is nothing to choose, and nothing is drawn. */
  readonly crews: readonly Crew[];
  /** The crew that is asked, or null for just this person. */
  readonly crew: Crew | null;
  readonly name: string | null;
}

export interface Ask {
  readonly asking: Asking;
  readonly change: (to: Partial<Asking>) => void;
  readonly whom: Whom;
  /** Resolves once there is an answer. A yes leads away. */
  readonly send: (request: AskSlopRequest) => Promise<void>;
  /** Why the last ask came to nothing. */
  readonly refused: WhyNot | null;
  readonly left: PuzzlesLeft;
}

/** What both drawings of an ask are given. */
export interface AskShows {
  readonly ask: Ask;
  readonly onLeave: () => void;
  /** Deals the jokes, the same ones for as long as the tab is open. */
  readonly visit: string;
}

const NO_CREWS: readonly Crew[] = [];

export function useAsk({
  api,
  you,
  from,
  onRoom,
}: {
  api: SlopApi;
  you: string;
  /** The crew whose page led here. Asking a crew notifies people, so no other is chosen but by hand. */
  from: string | null;
  /** Into a waiting room, by its link's token. */
  onRoom: (token: string) => void;
}): Ask {
  const [asking, setAsking] = useState<Asking>(() => ({
    ...NOTHING_ASKED,
    crewId: from,
  }));
  const [refused, setRefused] = useState<WhyNot | null>(null);
  const left = usePuzzlesLeft(api);
  const desk = useCrewsDesk();
  const crews = desk?.crews.phase === "ready" ? desk.crews.data : NO_CREWS;
  // Only a crew whose name is on the screen is asked.
  const crew = crews.find((one) => one.crewId === asking.crewId) ?? null;

  const go = useRef(onRoom);
  go.current = onRoom;
  const enter = useRef((wait: SlopWait): boolean => {
    const token = tokenOf(wait.link);
    if (token === null) return false;
    remember(you, {
      roomId: wait.waitingRoomId,
      token,
      mine: wait.host === you,
    });
    go.current(token);
    return true;
  }).current;

  // Someone with a puzzle being made is taken to it. A browser that does not know finds out by asking.
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const room of latelyIn(you)) {
        if (!room.mine) continue;
        const answer = await api.room(room.roomId);
        if (!live) return;
        if (!answer.ok) {
          if (answer.why === "SLOP_NOT_FOUND") forget(you, room.roomId);
          continue;
        }
        const wait = answer.value.wait!;
        if (wait.gameId !== null) forget(you, room.roomId);
        else if (!isOver(waitScreen(wait.ask, null, true).line)) {
          enter(wait);
          return;
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [api, you, enter]);

  const send = async (request: AskSlopRequest): Promise<void> => {
    setRefused(null);
    const answer = await api.ask(
      crew === null ? request : { ...request, crewId: crew.crewId },
    );
    if (answer.ok) {
      if (!enter(answer.value)) setRefused({ why: "unknown" });
      return;
    }
    const running =
      answer.why === "SLOP_RUNNING" ? answer.body.waitingRoomId : undefined;
    if (running !== undefined) {
      const room = await api.room(running);
      if (room.ok && enter(room.value.wait!)) return;
    }
    if (answer.why === "SLOP_DAY_FULL") await left.found(answer.body.nextAt);
    else
      setRefused(answer.why === "SLOP_RUNNING" ? { why: "unknown" } : answer);
    // They have left the crew, or been removed from it, since the crews were read.
    if (answer.why === "CREW_NOT_FOUND") {
      setAsking((now) => ({ ...now, crewId: null }));
      desk?.reload();
    }
  };

  return {
    asking,
    change: (to) => {
      // Other words, or another crew, take back what was said of the last ones.
      if (
        (to.words ?? asking.words) !== asking.words ||
        (to.crewId === undefined ? asking.crewId : to.crewId) !== asking.crewId
      )
        setRefused(null);
      setAsking((now) => ({ ...now, ...to }));
    },
    whom: { you, crews, crew, name: crew && crewName(crew, you) },
    send,
    refused,
    left,
  };
}
