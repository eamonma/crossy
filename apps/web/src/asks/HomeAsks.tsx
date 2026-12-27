// A room somebody asked the reader in, on home (design/solve/ASKING.md A20): whoever asked, the clue's own
// words, and the room they are in. A room the reader has a seat in is this card and no other on the page.
// Pressing the card is coming into the room on the clue.
import { useId } from "react";
import type { AskedRoom } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { usePress } from "../crews/InvitationsProvider";
import { Silhouette } from "../ui/Silhouette";
import { AskFaces, askers } from "./AskFaces";
import type { HomeAsks as Asks } from "./useHomeAsks";
import { clueKey } from "./marks";
import { askedLine, askersNames } from "./words";

/** The clues a card names, before the number in its sentence says the rest. */
const CLUES = 3;

export function HomeAsks({ asks }: { asks: Asks }) {
  if (asks.rooms.length === 0) return null;
  return (
    <ul className="ask-cards">
      {asks.rooms.map((room) => (
        <li
          key={room.gameId}
          data-arrived={asks.arrived(room.gameId) || undefined}
        >
          <AskCard room={room} asks={asks} />
        </li>
      ))}
    </ul>
  );
}

const titleOf = (room: AskedRoom): string =>
  room.name?.trim() ||
  room.title?.trim() ||
  Copy.common.untitledRoom({ cols: room.cols, rows: room.rows });

function AskCard({ room, asks }: { room: AskedRoom; asks: Asks }) {
  const said = useId();
  const title = useId();
  const [busy, open] = usePress(() => asks.open(room));
  const clues = [
    ...new Map(room.asks.map((ask) => [clueKey(ask.clue), ask.clue])).values(),
  ];
  const names = askersNames(room.asks);
  const [clue] = clues;
  if (clue === undefined) return null;
  const people = askers(room.asks).filter(
    (one, i, all) => all.findIndex((p) => p.userId === one.userId) === i,
  );
  return (
    <article className="ask-card" data-ask-card aria-labelledby={said}>
      {/* The whole card is the way in, under the two buttons that stand on it. */}
      <button
        type="button"
        className="ask-card-open"
        aria-labelledby={`${said} ${title}`}
        disabled={busy}
        onClick={open}
      />
      <span className="ask-card-puzzle">
        <Silhouette mask={room.mask} />
      </span>
      <div className="ask-card-words">
        <p id={said} className="ask-card-said">
          <AskFaces people={people} px={24} />
          <span>
            {clues.length === 1
              ? askedLine(names, clue)
              : Copy.asking.home.many({ names, count: clues.length })}
          </span>
        </p>
        {clues.length === 1 ? (
          <p className="ask-card-clue">{clue.text}</p>
        ) : (
          <ul className="ask-card-clues">
            {clues.slice(0, CLUES).map((one) => (
              <li key={clueKey(one)}>
                <span>
                  {Copy.solve.clueTag({
                    number: one.number,
                    direction: one.direction,
                  })}
                </span>
                <span>{one.text}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="ask-card-foot">
          <span id={title} className="ask-card-title">
            {titleOf(room)}
          </span>
          <Button
            variant="ghost"
            size="sm"
            aria-describedby={title}
            onClick={() => asks.mute(room, !room.muted)}
          >
            {room.muted ? Copy.asking.mute.unmute : Copy.asking.mute.mute}
          </Button>
          {!room.inRoom && (
            <Button
              variant="inverse"
              size="sm"
              aria-describedby={title}
              disabled={busy}
              onClick={open}
            >
              {Copy.asking.home.join}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
