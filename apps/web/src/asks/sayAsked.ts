// Who asked the reader about what, for home's card and the message on other pages (design/solve/ASKING.md
// A20, A24): the one clue by name, or how many.
import type { AskedRoom, ClueAsk } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { askers } from "./AskFaces";
import { clueKey } from "./marks";
import type { Askable } from "./people";
import { askedLine, askersNames } from "./words";

export interface Asked {
  /** Everybody who asked, once each, the latest first. */
  readonly people: readonly Askable[];
  /** Each clue once, the latest asked about first. */
  readonly clues: readonly ClueAsk["clue"][];
  readonly title: string;
}

export function sayAsked(
  rooms: readonly Pick<AskedRoom, "gameId" | "asks">[],
): Asked {
  const asks = rooms.flatMap((room) => room.asks);
  const clues = [
    ...new Map(
      rooms.flatMap(({ gameId, asks: own }) =>
        own.map((ask) => [`${gameId} ${clueKey(ask.clue)}`, ask.clue] as const),
      ),
    ).values(),
  ];
  const people = [...new Map(askers(asks).map((p) => [p.userId, p])).values()];
  const names = askersNames(asks);
  return {
    people,
    clues,
    title:
      clues.length === 1
        ? askedLine(names, clues[0]!)
        : Copy.asking.home.many({ names, count: clues.length }),
  };
}
