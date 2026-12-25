// Where a puzzle is asked for: on a phone the poster (poster/PosterAsk.tsx), and on a wide screen the
// Galleria's red wall, the words on paper, and the mascot. It takes the whole window, as walking into
// another room does. The gallery joins under the form when it is built.
// A look (looks/look.ts) hangs its art round the same form, and its posters can be pressed: that puts a
// poster's words in the field and asks for nothing.
import { lazy, Suspense, useRef, useState } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { useMedia } from "../hooks/useMedia";
import type { SlopApi } from "./api";
import { AskForm } from "./AskForm";
import { Art } from "./looks/Art";
import type { Look } from "./looks/look";
import { dealOf } from "./looks/pick";
import { useLook } from "./looks/useLook";
import { visitId } from "./looks/visit";
import { Mascot } from "./Mascot";
import type { Pose } from "./poses";
import { useAsk } from "./useAsk";
import type { AskShows } from "./useAsk";

/** A phone has the poster, and the look's art stays on wide screens. */
const PHONE = "(max-width: 47.99rem)";
const wall = <div className="slop-wall min-h-dvh" aria-busy />;

export function AskPage({
  api,
  you,
  from,
  asked,
  onRoom,
  onLeave,
}: {
  api: SlopApi;
  you: string;
  /** The crew whose page led here. */
  from: string | null;
  /** A look by name, for whoever has Slop (`?look=`). */
  asked: string | null;
  /** Into a waiting room, by its link's token. */
  onRoom: (token: string) => void;
  onLeave: () => void;
}) {
  const [visit] = useState(visitId);
  const ask = useAsk({ api, you, from, onRoom });
  const phone = useMedia(PHONE);
  return phone ? (
    <Suspense fallback={wall}>
      <AskPoster ask={ask} onLeave={onLeave} visit={visit} />
    </Suspense>
  ) : (
    <Dressed ask={ask} onLeave={onLeave} visit={visit} asked={asked} />
  );
}

/** The poster, loaded on a phone and nowhere else. A phone that cannot load the poster has the plain page. */
const AskPoster = lazy(() =>
  import("./poster/PosterAsk").catch(() => ({ default: Plain })),
);
function Plain(shows: AskShows) {
  return <AskWall {...shows} look={null} broke={() => {}} />;
}

function Dressed({ asked, ...shows }: AskShows & { asked: string | null }) {
  const { look, soon, broke } = useLook(shows.visit, "ask", asked);
  return soon ? wall : <AskWall {...shows} look={look} broke={broke} />;
}

export function AskWall({
  ask,
  onLeave,
  visit,
  look,
  broke,
}: AskShows & {
  look: Look | null;
  broke: () => void;
}) {
  const still = useReducedMotion();
  const { asking, change, refused, left, whom } = ask;
  const page = useRef<HTMLElement>(null);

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
    change({ words });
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
            onChange={change}
            onAsk={ask.send}
            refused={refused}
            left={left}
            whom={whom}
            crew={whom.name}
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
