// A new game before it starts: the puzzle, who it is with, the room's name, and what the page has to say.
import { useMemo, useRef, useState } from "react";
import type { Crew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { crewsApi } from "../crews/api";
import type { StartedGame } from "../crews/api";
import { useCrewsDesk } from "../crews/desk";
import { crewsToChoose, keepNewCrew } from "../crews/newCrew";
import type { IdentitySession } from "../identity";
import { NEW_CREW } from "../nav";
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";
import { toastJoined } from "../crews/puzzleToast";
import { puzzleName, sayWhyNot } from "../crews/words";
import type { GameSummary } from "../ui/homeData";
import type { Resource } from "../ui/useResource";
import {
  companiesOf,
  keyOf,
  openingChoice,
  peopleAfter,
  whyNotStarted,
} from "./company";
import type { Company, Mine, WithWhom } from "./company";
import type { Item } from "./library";
import { bodyOfText, packFile, withoutSentence } from "./files";
import { isNews } from "./FileNews";
import type { FileLine, Outcome } from "./FileNews";
import { fileRejection, textRejection } from "./refusals";
import { useLibrary } from "./useLibrary";

/** What the address of the page chose. */
export interface WayIn {
  readonly crewId?: string | undefined;
  readonly afterGameId?: string | undefined;
  readonly puzzleId?: string | undefined;
}

/** The server's bound on a room's name. */
export const NAME_LENGTH = 80;

export type NewGame = ReturnType<typeof useNewGame>;

export function useNewGame({
  apiBase,
  bearer,
  session,
  games,
  way,
  onStarted,
}: {
  apiBase: string;
  bearer: Bearer;
  session: IdentitySession;
  /** The Router's read of the reader's rooms. */
  games: Resource<GameSummary[]> | undefined;
  way: WayIn;
  onStarted: (game: StartedGame) => void;
}) {
  const desk = useCrewsDesk();
  const library = useLibrary(apiBase, bearer, games);
  const { items } = library;
  const api = useMemo(() => crewsApi(apiBase, bearer), [apiBase, bearer]);

  const [chosenId, setChosenId] = useState<string | null>(null);
  const [chosenWhom, setChosenWhom] = useState<WithWhom | null>(null);
  const [name, setName] = useState("");
  const [starting, setStarting] = useState(false);
  /** The file being added, or null. */
  const [adding, setAdding] = useState<{
    readonly number: number;
    readonly count: number;
  } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Why the pasted text was not a puzzle. */
  const [refused, setRefused] = useState<string | null>(null);
  const [news, setNews] = useState<Outcome | null>(null);

  const find = (id: string | null | undefined): Item | null =>
    items.find((item) => item.puzzle.puzzleId === id) ?? null;
  const asked = find(way.puzzleId);
  // A puzzle named by the address may be past the first page, and is waited for.
  const looking = way.puzzleId !== undefined && asked === null;
  const phase =
    library.phase === "error" || (looking && library.rest === "failed")
      ? "error"
      : library.phase === "loading" ||
          games?.phase === "loading" ||
          desk?.crews.phase === "loading" ||
          (looking && library.rest === "loading")
        ? "loading"
        : "ready";

  // Settled once: rooms read later may show that somebody has started this puzzle, and what is on the
  // board does not change by itself.
  const [first, setFirst] = useState<string | null>(null);
  if (phase === "ready" && first === null && items[0] !== undefined)
    setFirst((asked ?? items[0]).puzzle.puzzleId);
  const chosen = find(chosenId) ?? find(first);

  const after =
    games?.phase === "ready" && way.afterGameId !== undefined
      ? games.data.find((game) => game.gameId === way.afterGameId)
      : undefined;
  /** The crew this page made for a game that then did not start. */
  const [made, setMade] = useState<Crew | null>(null);
  const { mine, opened } = useMemo((): {
    mine: Mine;
    opened: string | undefined;
  } => {
    if (desk === null) return { mine: null, opened: way.crewId };
    const { crews, opened } = crewsToChoose(
      desk,
      desk.crews.phase === "ready" ? desk.crews.data : [],
      way.crewId,
    );
    return {
      mine: {
        you: desk.you,
        crews:
          made === null || crews.some((one) => one.crewId === made.crewId)
            ? crews
            : [made, ...crews],
      },
      opened,
    };
  }, [desk, made, way.crewId]);
  const companies = useMemo(
    () => companiesOf(mine, after, session),
    [mine, after, session],
  );
  const whom = chosenWhom ?? openingChoice(opened, after, mine);
  const company =
    companies.find((one) => one.key === keyOf(whom)) ?? companies.at(-1)!;
  const noCrews = desk?.crews.phase === "error";

  const missing =
    looking && chosenId === null
      ? Copy.create.missing
      : opened !== undefined &&
          chosenWhom === null &&
          desk?.crews.phase === "ready" &&
          company.key !== opened
        ? Copy.crews.newGame.missing
        : null;

  const settle = (): void => {
    setProblem(null);
    setRefused(null);
    setNews(null);
  };

  /** Add one puzzle, by the body the server takes. */
  async function post(
    body: string,
    why: (code: string, facts: Record<string, unknown>) => string,
  ): Promise<
    | { readonly puzzleId: string; readonly without: string | null }
    | { readonly why: string }
  > {
    try {
      const answer = await authedFetch(bearer, `${apiBase}/puzzles`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      const said = (await answer.json().catch(() => ({}))) as {
        puzzleId?: string;
        error?: string;
        leftOut?: unknown;
      };
      if (!answer.ok || said.puzzleId === undefined)
        return { why: why(said.error ?? "", said) };
      // One they have already is answered the same way, and is chosen the same way.
      return {
        puzzleId: said.puzzleId,
        without: withoutSentence(said.leftOut),
      };
    } catch {
      return { why: Copy.common.errors.network };
    }
  }
  const busy = useRef(false);
  /** Whether anything was added. The first puzzle added goes on the board. */
  async function add(
    what: { readonly text: string } | readonly File[],
  ): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    settle();
    const isText = "text" in what;
    const files = isText ? [] : what;
    const count = isText ? 1 : files.length;
    const added: string[] = [];
    const refusals: FileLine[] = [];
    const without: FileLine[] = [];
    for (let i = 0; i < count; i += 1) {
      setAdding({ number: i + 1, count });
      const file = files[i];
      const packed = isText
        ? { body: bodyOfText(what.text) }
        : await packFile(file!);
      const answer =
        "why" in packed
          ? packed
          : await post(packed.body, isText ? textRejection : fileRejection);
      const name = file?.name ?? "";
      if ("why" in answer) refusals.push({ file: name, says: answer.why });
      else {
        if (!added.includes(answer.puzzleId)) added.push(answer.puzzleId);
        if (answer.without !== null)
          without.push({ file: name, says: answer.without });
      }
    }
    const [first] = added;
    if (first !== undefined) {
      // The puzzles are the account's now. A list that does not come can be asked for again.
      await library.bring(added).catch(library.retry);
      setChosenId(first);
    }
    busy.current = false;
    setAdding(null);
    if (isText) setRefused(refusals[0]?.says ?? null);
    const outcome: Outcome = {
      given: count,
      added: count - refusals.length,
      refused: isText ? [] : refusals,
      without,
    };
    setNews(isNews(outcome) ? outcome : null);
    return first !== undefined;
  }

  async function start(): Promise<void> {
    if (chosen === null || busy.current) return;
    busy.current = true;
    setStarting(true);
    settle();
    const stop = (why: string): void => {
      busy.current = false;
      setStarting(false);
      setProblem(why);
    };
    let crewId = company.whom.kind === "crew" ? company.whom.crewId : undefined;
    let crew: Crew | null = null;
    if (company.whom.kind === "same" && after !== undefined && desk !== null) {
      // One press makes the crew and starts its puzzle, and each of them hears of it once.
      const answer = await api.make({
        fromGameId: after.gameId,
        people: peopleAfter(after, desk.you).map((person) => person.userId),
      });
      if (!answer.ok) return stop(whyNotStarted(answer, false));
      crew = answer.value.crew;
      crewId = crew.crewId;
      // The puzzle they have just solved is the new crew's first, and that is said wherever the game opens.
      const { puzzleIn } = answer.value;
      if (puzzleIn?.crewId === crewId)
        toastJoined({
          api,
          crew: puzzleIn,
          gameId: after.gameId,
          puzzle: puzzleName({
            title: after.puzzle.title ?? null,
            rows: after.puzzle.rows,
            cols: after.puzzle.cols,
          }),
          you: desk.you,
          onUndone: desk.reload,
        });
    } else if (crewId === NEW_CREW && desk !== null) {
      const answer = await keepNewCrew(desk);
      if (!answer.ok) return stop(sayWhyNot(answer));
      crew = answer.value;
      crewId = crew.crewId;
    }
    const label = name.trim().slice(0, NAME_LENGTH);
    const started = await api.start({
      puzzleId: chosen.puzzle.puzzleId,
      ...(crewId === undefined ? {} : { crewId }),
      ...(label === "" ? {} : { name: label }),
    });
    if (!started.ok) {
      // The crew is there now, whatever became of the game, and is who the next press is for.
      if (crew !== null) {
        setMade(crew);
        setChosenWhom({ kind: "crew", crewId: crew.crewId });
        desk?.reload();
      }
      return stop(whyNotStarted(started, crewId !== undefined));
    }
    onStarted(started.value);
  }

  return {
    phase,
    library,
    items,
    chosen,
    choose: (puzzleId: string): void => {
      setChosenId(puzzleId);
      settle();
    },
    you: desk?.you ?? session.userId,
    companies,
    company,
    /** The crew the page was opened for, which is listed however long ago it last played. */
    opened,
    /** Somebody with nobody to choose between is shown no choice. */
    choosesPeople:
      desk !== null &&
      // Until the crews are here there is room kept for them.
      (companies.length > 1 || desk.crews.phase !== "ready"),
    noCrews,
    reloadCrews: desk?.reload,
    playWith: (next: Company): void => {
      setChosenWhom(next.whom);
      settle();
    },
    name,
    setName,
    add,
    adding: adding !== null,
    /** What stands over Start game while puzzles are being added. */
    addingSays:
      adding === null
        ? null
        : adding.count > 1
          ? Copy.create.add.addingMany(adding)
          : Copy.create.add.adding,
    refused,
    forgetRefused: (): void => {
      setRefused(null);
      setNews(null);
    },
    /** What became of dropped or chosen files, where there is something to say. */
    news,
    forgetNews: (): void => setNews(null),
    start,
    starting,
    /** What stands over Start game. */
    problem,
    missing,
  };
}
