// Where a puzzle is asked for: the Galleria's red wall, the words on paper, and the mascot. It takes the
// whole window, as walking into another room does. The gallery joins under the form when it is built.
import { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import type { AskSlopRequest, SlopWait } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { tokenOf } from "./api";
import type { SlopApi, WhyNot } from "./api";
import { AskForm, NOTHING_ASKED } from "./AskForm";
import { forget, latelyIn, remember } from "./lately";
import { Mascot } from "./Mascot";
import type { Pose } from "./poses";
import { waitScreen } from "@crossy/protocol";
import { isOver } from "./say";

export function AskPage({
  api,
  you,
  onRoom,
  onLeave,
}: {
  api: SlopApi;
  you: string;
  /** Into a waiting room, by its link's token. */
  onRoom: (token: string) => void;
  onLeave: () => void;
}) {
  const still = useReducedMotion();
  const [asking, setAsking] = useState(NOTHING_ASKED);
  const [refused, setRefused] = useState<WhyNot | null>(null);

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

  const ask = async (request: AskSlopRequest): Promise<void> => {
    setRefused(null);
    const answer = await api.ask(request);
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
    setRefused(answer.why === "SLOP_RUNNING" ? { why: "unknown" } : answer);
  };

  const pose: Pose =
    refused?.why === "SLOP_CLOSED"
      ? "back"
      : refused?.why === "SLOP_BUSY"
        ? "kick"
        : refused !== null && refused.why !== "SLOP_WORDS"
          ? "stuck"
          : asking.words.trim() === ""
            ? "stand"
            : "lean";
  return (
    <main className="slop-wall slop-page">
      <div className="slop-out">
        <Button variant="secondary" size="lg" onClick={onLeave}>
          <ChevronLeftIcon />
          {Copy.slop.ask.leave}
        </Button>
      </div>
      <section className="slop-hero">
        <h1>
          <span>{Copy.slop.name}</span>
        </h1>
        <Mascot pose={pose} still={still} />
        <div className="slop-card">
          <AskForm
            asking={asking}
            onChange={(next) => {
              if (next.words !== asking.words) setRefused(null);
              setAsking(next);
            }}
            onAsk={ask}
            refused={refused}
          />
        </div>
      </section>
      {/* He runs through with a square as somebody walks in. */}
      {!still && (
        <div className="slop-runner">
          <Mascot pose="carry" />
        </div>
      )}
    </main>
  );
}
