// Where a puzzle is asked for: the Galleria's red wall, the words on paper, and the mascot. It takes the
// whole window, as walking into another room does. The gallery joins under the form when it is built.
// A look (looks/look.ts) hangs its art round the same form, and its posters can be pressed: that puts a
// poster's words in the field and asks for nothing.
import { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import type { AskSlopRequest, SlopWait } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { tokenOf } from "./api";
import type { SlopApi, WhyNot } from "./api";
import { AskForm, NOTHING_ASKED } from "./AskForm";
import { forget, latelyIn, remember } from "./lately";
import { Art } from "./looks/Art";
import type { Look } from "./looks/look";
import { dealOf } from "./looks/pick";
import { useLook } from "./looks/useLook";
import { visitId } from "./looks/visit";
import { Mascot } from "./Mascot";
import type { Pose } from "./poses";
import { waitScreen } from "@crossy/protocol";
import { isOver } from "./say";
import { usePuzzlesLeft } from "./usePuzzlesLeft";

interface Asks {
  api: SlopApi;
  you: string;
  /** Into a waiting room, by its link's token. */
  onRoom: (token: string) => void;
  onLeave: () => void;
}

export function AskPage({
  asked,
  ...asks
}: Asks & {
  /** A look by name, for whoever has Slop (`?look=`). */
  asked: string | null;
}) {
  const [visit] = useState(visitId);
  const { look, soon, broke } = useLook(visit, "ask", asked);
  if (soon) return <div className="slop-wall min-h-dvh" aria-busy />;
  return <AskWall {...asks} visit={visit} look={look} broke={broke} />;
}

export function AskWall({
  api,
  you,
  onRoom,
  onLeave,
  visit,
  look,
  broke,
}: Asks & {
  visit: string;
  look: Look | null;
  broke: () => void;
}) {
  const still = useReducedMotion();
  const [asking, setAsking] = useState(NOTHING_ASKED);
  const left = usePuzzlesLeft(api);
  const [refused, setRefused] = useState<WhyNot | null>(null);
  const page = useRef<HTMLElement>(null);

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
    if (answer.why === "SLOP_DAY_FULL") await left.found(answer.body.nextAt);
    else
      setRefused(answer.why === "SLOP_RUNNING" ? { why: "unknown" } : answer);
  };

  const pose: Pose =
    refused?.why === "SLOP_CLOSED"
      ? "back"
      : refused?.why === "SLOP_BUSY"
        ? "kick"
        : left.full !== null ||
            (refused !== null && refused.why !== "SLOP_WORDS")
          ? "stuck"
          : asking.words.trim() === ""
            ? "stand"
            : "lean";

  const shown = { deal: dealOf(visit), pose, still };
  const place = (at: "Ground" | "Name" | "Foot") => {
    const Piece = look?.ask[at];
    return (
      Piece !== undefined && (
        <Art at={at.toLowerCase()} broke={broke}>
          <Piece {...shown} />
        </Art>
      )
    );
  };
  const type = (words: string): void => {
    setRefused(null);
    setAsking((now) => ({ ...now, words }));
    page.current?.querySelector("textarea")?.focus({ preventScroll: true });
  };
  return (
    <main
      ref={page}
      className={cn("slop-page", look === null && "slop-wall")}
      data-dressed={look !== null || undefined}
      data-still={still || undefined}
    >
      {place("Ground")}
      <div className="slop-out">
        <Button variant="secondary" size="lg" onClick={onLeave}>
          <ChevronLeftIcon />
          {Copy.slop.ask.leave}
        </Button>
      </div>
      {look !== null && (
        <div className="slop-hung">
          {look.ask.posters.map(({ words, Picture }) => (
            <button
              key={words}
              type="button"
              aria-label={Copy.slop.ask.poster({ words })}
              onClick={() => type(words)}
            >
              <Art at="poster" broke={broke}>
                <Picture {...shown} />
              </Art>
            </button>
          ))}
        </div>
      )}
      <section className="slop-hero">
        <h1>
          <span className={cn(look?.ask.Name !== undefined && "sr-only")}>
            {Copy.slop.name}
          </span>
          {place("Name")}
        </h1>
        {look === null ? (
          <Mascot pose={pose} still={still} />
        ) : (
          <div className="slop-hero-him">
            <Art at="him" broke={broke}>
              <look.Him {...shown} flip={false} />
            </Art>
          </div>
        )}
        <div className="slop-card">
          <AskForm
            asking={asking}
            onChange={(next) => {
              if (next.words !== asking.words) setRefused(null);
              setAsking(next);
            }}
            onAsk={ask}
            refused={refused}
            left={left}
          />
        </div>
      </section>
      {/* He runs through with a square as somebody walks in. */}
      {!still && look === null && (
        <div className="slop-runner">
          <Mascot pose="carry" />
        </div>
      )}
      {place("Foot")}
    </main>
  );
}
