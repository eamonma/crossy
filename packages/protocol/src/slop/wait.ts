// The wait (PROTOCOL.md section 12e): what each person is sent while a puzzle is being made, what the
// link does, and what a screen draws. Pinned by vectors/slop/wait.json.
//
// What goes in is what the database says, less the two things nobody may be told: no fact below has a
// field for a letter or a clue, so no answer built from them can hold one (INV-6). The one place a
// letter could still ride is a pattern, and `isPattern` turns away anything that is not black squares.
import type { CrewBrief } from "../crews/brief";
import { wholeName } from "../display-name";
import type { Mask } from "../puzzle";
import { entriesOf, isPattern } from "./grid";
import { SLOP_HERE_MS, SLOP_OPEN_MS, SLOP_TRIES_MAX } from "./wire";
import type {
  SlopAsk,
  SlopAskShown,
  SlopLevel,
  SlopLinkView,
  SlopOver,
  SlopPerson,
  SlopSize,
  SlopTry,
  SlopWait,
} from "./wire";

// What is stored

/** An ask, as the API wrote it down. */
export interface AskFacts {
  readonly size: SlopSize;
  /** Null once the account is gone. */
  readonly words: string | null;
  /** What the person who asked has chosen, or null when they have not. */
  readonly wordsPrivate: boolean | null;
  readonly ended: "landed" | "stopped" | "failed" | null;
  readonly ahead: number;
}

/** How far the maker has got, as the maker wrote it down. Null until it takes the ask up. */
export interface MakingFacts {
  readonly state: "words" | "grid" | "clues" | "checks" | "done" | "failed";
  /** The words have been read and passed. Until then they are for the person who typed them. */
  readonly checked: boolean;
  readonly namesSomeone: boolean;
  readonly title: string | null;
  readonly idea: string | null;
  readonly turned: string | null;
  readonly tries: readonly SlopTry[];
  readonly mask: Mask | null;
  readonly failed: "refused" | "noCrossword" | "unfinished" | null;
}

/** The game the puzzle became, and where one person stands in it. */
export interface SlopGameFacts {
  readonly completedAt: string | null;
  readonly abandonedAt: string | null;
  readonly seated: boolean;
  /** The room's host removed them. */
  readonly barred: boolean;
}

// What an ask shows

/** Whether the words are kept to the person who typed them, and whether anyone else may read them. */
export function wordsShown(
  ask: Pick<AskFacts, "words" | "wordsPrivate">,
  making: Pick<MakingFacts, "checked" | "namesSomeone" | "failed"> | null,
  yours: boolean,
): { readonly words: string | null; readonly wordsPrivate: boolean } {
  const checked = making?.checked === true && making.failed !== "refused";
  // Words that name someone are kept until the person who asked says otherwise.
  const kept = ask.wordsPrivate ?? (checked && making.namesSomeone);
  return {
    words: yours || (checked && !kept) ? ask.words : null,
    wordsPrivate: kept,
  };
}

/** `done` is a puzzle finished and saved, with its game a moment away: still being checked, to a reader. */
const STATE = {
  words: "words",
  grid: "grid",
  clues: "clues",
  checks: "checks",
  done: "checks",
  failed: "failed",
} as const satisfies Record<MakingFacts["state"], SlopAskShown["state"]>;

/** What one reader may know of an ask now. `yours`: the reader asked. `landed`: there is a game. */
export function askShown(
  ask: AskFacts,
  making: MakingFacts | null,
  { yours, landed }: { readonly yours: boolean; readonly landed: boolean },
): SlopAskShown {
  const words = wordsShown(ask, making, yours);
  const nothing: SlopAskShown = {
    ...words,
    state: "queued",
    why: null,
    ahead: 0,
    namesSomeone: yours && making?.checked === true && making.namesSomeone,
    title: null,
    idea: null,
    turned: null,
    tries: [],
    mask: null,
    entries: null,
  };

  if (!landed) {
    if (ask.ended === "stopped") return { ...nothing, state: "stopped" };
    if (ask.ended === "failed" || making?.state === "failed") {
      const why = making?.failed ?? "unfinished";
      if (why !== "refused") return { ...nothing, state: "failed", why };
      // That the words were refused is between Slop and whoever typed them.
      return yours
        ? { ...nothing, state: "refused" }
        : { ...nothing, state: "failed", why: "unfinished" };
    }
    if (making === null) return { ...nothing, ahead: ask.ahead };
  }

  const state = landed ? "ready" : STATE[making!.state];
  if (making?.checked !== true) return { ...nothing, state };
  const fits = (mask: Mask | null): boolean =>
    mask !== null && isPattern(mask, ask.size);
  const mask = fits(making.mask) ? making.mask : null;
  return {
    ...nothing,
    state,
    title: making.title,
    idea: making.idea,
    // Of kept words, that they had to be turned would say too much.
    turned: yours || !words.wordsPrivate ? making.turned : null,
    tries:
      state === "grid" && mask === null
        ? // Made again field by field: the builder's own record of a try holds the words it placed.
          making.tries
            .filter((t) => fits(t.mask))
            .slice(-SLOP_TRIES_MAX)
            .map(({ n, mask: tried }) => ({ n, mask: tried }))
        : [],
    mask,
    entries: mask === null ? null : entriesOf(mask).length,
  };
}

// Who is there

export interface WaitingPersonFacts {
  readonly userId: string;
  readonly name: string | null;
  readonly avatarUrl: string | null;
  readonly joinedAt: string;
  readonly seenAt: string;
  /** The square they picked, and the ask whose pattern it was picked on. */
  readonly start: { readonly askId: string; readonly cell: number } | null;
}

const byArrival = (a: WaitingPersonFacts, b: WaitingPersonFacts): number =>
  Date.parse(a.joinedAt) - Date.parse(b.joinedAt) ||
  (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0);

/** The people of a waiting room, in the order they came, which is the order they are seated in. */
export function peopleShown(
  people: readonly WaitingPersonFacts[],
  at: {
    readonly now: string;
    /** Who is asking, and so is here. */
    readonly reader: string;
    readonly askId: string;
    /** The pattern this ask shows. */
    readonly mask: Mask | null;
  },
): SlopPerson[] {
  const squares = at.mask?.join("") ?? "";
  return [...people].sort(byArrival).map((p) => ({
    userId: p.userId,
    name: p.name,
    avatarUrl: p.avatarUrl,
    here:
      p.userId === at.reader ||
      Date.parse(at.now) - Date.parse(p.seenAt) <= SLOP_HERE_MS,
    start:
      p.start?.askId === at.askId && squares[p.start.cell] === "."
        ? p.start.cell
        : null,
  }));
}

export interface WaitFacts {
  readonly now: string;
  readonly reader: string;
  readonly waitingRoomId: string;
  readonly link: string;
  readonly host: string;
  readonly gameId: string | null;
  readonly people: readonly WaitingPersonFacts[];
  /** The latest ask. */
  readonly ask: AskFacts & {
    readonly askId: string;
    readonly level: SlopLevel;
    readonly askedAt: string;
  };
  readonly making: MakingFacts | null;
  readonly usuallySeconds: number | null;
  /** The waiting room's crew, already null for a reader not in it. Absent is null. */
  readonly crew?: CrewBrief | null;
}

/** All that `reader` is sent. */
export function slopWait(facts: WaitFacts): SlopWait {
  const { ask, gameId } = facts;
  const shown: SlopAsk = {
    ...askShown(ask, facts.making, {
      yours: facts.reader === facts.host,
      landed: gameId !== null,
    }),
    askId: ask.askId,
    size: ask.size,
    level: ask.level,
    askedAt: ask.askedAt,
    usuallySeconds: facts.usuallySeconds,
  };
  return {
    waitingRoomId: facts.waitingRoomId,
    link: facts.link,
    host: facts.host,
    people: peopleShown(facts.people, {
      now: facts.now,
      reader: facts.reader,
      askId: ask.askId,
      mask: shown.mask,
    }),
    ask: shown,
    gameId,
    crew: facts.crew ?? null,
  };
}

// The link

export interface SlopJoinFacts {
  readonly now: string;
  /** Already in the waiting room. */
  readonly waiting: boolean;
  /** When the latest ask ended with no puzzle. Null while one is running. */
  readonly endedAt: string | null;
  /** When the room was closed, because the account that asked is gone. */
  readonly closedAt: string | null;
  readonly game: SlopGameFacts | null;
}

export type SlopJoin =
  /** Into the waiting room, or already there. */
  | { readonly join: "wait" }
  /** Into the game, or already there. */
  | { readonly join: "game" }
  | { readonly join: "denied" }
  | { readonly join: "over"; readonly how: SlopOver };

/** What pressing the link does, read under the waiting room's lock. */
export function joinSlop(facts: SlopJoinFacts): SlopJoin {
  const { game } = facts;
  if (game !== null) {
    if (game.barred) return { join: "denied" };
    if (game.seated) return { join: "game" };
    // A finished board is the answer. No seat is ever made in a room that is over (INV-6).
    if (game.completedAt !== null) return { join: "over", how: "solved" };
    if (game.abandonedAt !== null) return { join: "over", how: "closed" };
    return { join: "game" };
  }
  const old =
    facts.endedAt !== null &&
    Date.parse(facts.now) - Date.parse(facts.endedAt) >= SLOP_OPEN_MS;
  return facts.closedAt !== null || (old && !facts.waiting)
    ? { join: "over", how: "neverMade" }
    : { join: "wait" };
}

export interface SlopLinkFacts {
  readonly now: string;
  readonly host: string | null;
  /** Display names: who is waiting, or once there is a game who has a seat, or had one at the solve. */
  readonly people: readonly (string | null)[];
  readonly endedAt: string | null;
  readonly closedAt: string | null;
  readonly game: Pick<SlopGameFacts, "completedAt" | "abandonedAt"> | null;
  readonly ask: AskFacts;
  readonly making: MakingFacts | null;
}

/** What the link's page is sent, for somebody nobody has let in: what a stranger may read. */
export function linkShown(facts: SlopLinkFacts): SlopLinkView {
  const { game } = facts;
  const to = joinSlop({
    now: facts.now,
    waiting: false,
    endedAt: facts.endedAt,
    closedAt: facts.closedAt,
    game: game === null ? null : { ...game, seated: false, barred: false },
  });
  const state =
    to.join === "over" ? to.how : to.join === "wait" ? "waiting" : "on";
  if (state === "neverMade")
    return {
      state,
      host: null,
      people: [],
      title: null,
      words: null,
      wordsPrivate: false,
    };
  const { title, words, wordsPrivate } = askShown(facts.ask, facts.making, {
    yours: false,
    landed: game !== null,
  });
  return {
    state,
    host: wholeName(facts.host),
    people: state === "closed" ? [] : facts.people.map(wholeName),
    title,
    words,
    wordsPrivate,
  };
}

// What a screen draws

export interface WaitScreen {
  /** The game to go to. Everything else is then only what the screen leaves from. */
  readonly open: string | null;
  /**
   * What stands in the middle. `asking`, that somebody is asking; `words`, their words; `note`, words we
   * cannot see; `tries`, the patterns tried, played at the screen's own pace; `pattern`, the one settled.
   */
  readonly stage: "asking" | "words" | "note" | "tries" | "pattern";
  /** What is being done, or how it ended. Each app has its own words for each. */
  readonly line:
    | "ahead"
    | "finding"
    | "placing"
    | "writing"
    | "checking"
    | "ready"
    | "stopped"
    | "unfinished"
    | "noCrossword"
    | "refused";
  /** What this person can press. */
  readonly may: readonly (
    "start" | "stop" | "again" | "keepWords" | "showWords"
  )[];
}

function lineOf(ask: SlopAskShown): WaitScreen["line"] {
  switch (ask.state) {
    case "queued":
      return ask.ahead > 0 ? "ahead" : "finding";
    case "words":
      return "finding";
    case "grid":
      return "placing";
    case "clues":
      return "writing";
    case "checks":
      return "checking";
    case "failed":
      return ask.why ?? "unfinished";
    default:
      return ask.state;
  }
}

/** What to draw for an answer. `yours`: the reader asked. */
export function waitScreen(
  ask: SlopAskShown,
  gameId: string | null,
  yours: boolean,
): WaitScreen {
  const stage =
    ask.mask !== null
      ? "pattern"
      : ask.tries.length > 0
        ? "tries"
        : ask.words !== null
          ? "words"
          : ask.wordsPrivate
            ? "note"
            : "asking";
  if (gameId !== null) return { open: gameId, stage, line: "ready", may: [] };
  const line = lineOf(ask);
  const over =
    ask.state === "stopped" ||
    ask.state === "failed" ||
    ask.state === "refused";
  const may: WaitScreen["may"][number][] = [];
  if (ask.mask !== null) may.push("start");
  if (yours) {
    may.push(over ? "again" : "stop");
    if (ask.words !== null && ask.state !== "refused")
      may.push(ask.wordsPrivate ? "showWords" : "keepWords");
  }
  return { open: null, stage, line, may };
}
