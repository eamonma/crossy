// Your colour while your own place is pressed: the free ones to stand round the board, and the change to
// one of them. What is free is asked as the board steps back, so that the press finds the answer here. The page paints it at once, as a letter is, and puts it back if the answer is no.
import { useCallback, useEffect, useRef, useState } from "react";
import type { CrewBrief, RoomColour } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { crewName } from "../crews/words";
import { slotForWireColor } from "../ui/identityRoster";
import type { StackMember } from "../ui/primitives";
import { useLatest } from "../hooks/useLatest";
import {
  askColour,
  changeColour,
  colourName,
  colourTitle,
  wireOf,
} from "./colour";
import type { RoomApi } from "./colour";
import { standing } from "./places";

/** The most people a crew has, and so how many colours its people can hold. */
const FULL_CREW = 12;

export interface YourColourInput {
  /** The board is stepped back, or on its way there or home. */
  readonly on: boolean;
  /** Your own place is pressed. */
  readonly pressed: boolean;
  /** Everyone's colours. What is free is asked again when one changes. */
  readonly key: string;
  readonly api: RoomApi;
  readonly selfId: string | null;
  readonly members: readonly StackMember[];
  /** The room's crew, for somebody in it. */
  readonly crew: CrewBrief | null;
  readonly recolour: (userId: string, wire: string) => void;
}

export interface YourColour {
  /** The free colours, in the order they stand in. */
  readonly free: readonly number[];
  /** What the line says of your colour. */
  readonly says: string;
  /** Said once, for somebody who cannot see it. */
  readonly heard: string;
  readonly take: (slot: number) => void;
}

export function useYourColour(input: YourColourInput): YourColour {
  const { on, pressed, key, selfId, members, crew } = input;
  const now = useLatest(input);
  const [known, setKnown] = useState<RoomColour | null>(null);
  const [order, setOrder] = useState<readonly number[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [heard, setHeard] = useState("");
  const asked = useRef(0);
  /** The turn of an ask that has not been answered, or 0. */
  const asking = useRef(0);
  const changing = useRef(false);

  const learn = useCallback((colour: RoomColour | null) => {
    setKnown(colour);
    setOrder((was) => (colour === null ? [] : standing(was, colour.free)));
  }, []);

  const ask = useCallback(() => {
    const turn = ++asked.current;
    asking.current = turn;
    void askColour(now.current.api).then((colour) => {
      if (asking.current === turn) asking.current = 0;
      if (turn !== asked.current || changing.current) return;
      // Nobody could say: what was free a moment ago is the best there is.
      if (colour !== null) learn(colour);
    });
  }, [now, learn]);

  useEffect(() => {
    if (!on) {
      asked.current += 1;
      setKnown(null);
      setOrder([]);
      return;
    }
    if (!changing.current) ask();
  }, [on, key, ask]);
  // Asked again by a press that finds no answer and none on its way.
  const unknown = known === null;
  useEffect(() => {
    if (on && pressed && unknown && asking.current === 0 && !changing.current)
      ask();
    // Once for each press, however the answers go.
  }, [on, pressed]);
  // What was said is over with the press it was said of.
  useEffect(() => {
    if (pressed) return;
    setNote(null);
    setHeard("");
  }, [pressed]);

  const take = useCallback(
    (slot: number) => {
      const { selfId: self, members: all, api, recolour } = now.current;
      const me = all.find((m) => m.userId === self);
      if (me === undefined || changing.current) return;
      changing.current = true;
      asked.current += 1;
      setNote(null);
      const had = slotForWireColor(me.color);
      recolour(me.userId, wireOf(me.userId, slot));
      setKnown((was) => {
        if (was === null) return was;
        const free = was.free.filter((one) => one !== slot);
        if (had !== null) free.push(had);
        setOrder((stood) => standing(stood, free));
        return { slot, free };
      });
      void changeColour(api, slot).then((answer) => {
        changing.current = false;
        if (answer !== "failed" && "colour" in answer) {
          recolour(me.userId, wireOf(me.userId, answer.colour.slot));
          learn(answer.colour);
          setHeard(Copy.room.around.now({ colour: colourName(slot) }));
          return;
        }
        recolour(me.userId, me.color);
        if (answer === "failed") {
          setNote(Copy.room.around.failed);
          void askColour(api).then((colour) => {
            if (!changing.current) learn(colour);
          });
          return;
        }
        setNote(Copy.room.around.taken({ colour: colourName(slot) }));
        learn(answer.taken);
      });
    },
    [now, learn],
  );

  const me = members.find((m) => m.userId === selfId);
  const slot = me === undefined ? null : slotForWireColor(me.color);
  let says = slot === null ? "" : colourTitle(slot);
  if (note !== null) says = note;
  else if (known !== null && known.free.length === 0)
    says =
      crew !== null && crew.people.length >= FULL_CREW
        ? Copy.room.around.fullCrew({ crew: crewName(crew, selfId) })
        : Copy.room.around.full;
  else if (crew !== null && slot !== null)
    says = Copy.room.around.inCrew({
      colour: says,
      crew: crewName(crew, selfId),
    });
  return { free: order, says, heard, take };
}
