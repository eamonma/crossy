// What the poster knows, however large it is drawn (PhonePoster.tsx, WidePoster.tsx): whether the words can
// be taken and why not, whether the choices are out, and what Next, Make and a word more do. Turning a tablet
// on its side changes the drawing and nothing here.
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { askedWords, SLOP_WORDS_MAX } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { lengthOf, requestOf } from "../asking";
import { dealOf } from "../looks/pick";
import { isVague, sayWhyNot } from "../say";
import type { Refused } from "../say";
import type { Ask } from "../useAsk";
import { exampleOf } from "./examples";
import { useFaces } from "./useFaces";

/** The three ways to say more come once the typing has stopped. */
const PAUSE_MS = 1100;
/** Longer than this, and three of them have no room. */
const VAGUE_MOST = 24;

/** Pressing Make could come to nothing else, so there is nothing to type and nothing to press. */
const blocks = (refused: Refused | null): boolean =>
  refused?.why === "SLOP_CLOSED" ||
  refused?.why === "FULL_ACCOUNT_REQUIRED" ||
  refused?.why === "notOpen";

export interface Poster {
  readonly ask: Ask;
  readonly field: RefObject<HTMLTextAreaElement | null>;
  /** How many characters are typed. */
  readonly count: number;
  /** The more there is to read, the quieter the rays are behind: 0 to 1. */
  readonly quiet: number;
  /** Deals the promise and the costume. */
  readonly deal: number;
  /** Something to type, one to a visit. */
  readonly example: string;
  /** The poster's faces have come. */
  readonly here: boolean;
  /** Less motion. */
  readonly still: boolean;
  /** Next has been pressed, and the choices are out. */
  readonly choosing: boolean;
  readonly setChoosing: (choosing: boolean) => void;
  /** The field has the caret. */
  readonly typing: boolean;
  readonly setTyping: (typing: boolean) => void;
  /** Make has been pressed, and there is no answer yet. */
  readonly busy: boolean;
  readonly blocked: boolean;
  /** Why the words, or the ask, cannot be taken. */
  readonly problem: string | null;
  /** One or two words are typed, and there is a moment to say more. */
  readonly more: boolean;
  readonly type: (words: string) => void;
  /** Next. */
  readonly goOn: () => void;
  readonly make: () => void;
  readonly add: (joiner: string) => void;
}

export function usePoster(ask: Ask, visit: string): Poster {
  const { asking, change, whom, refused, left, send } = ask;
  const { words } = asking;
  const still = useReducedMotion();
  const here = useFaces();
  const field = useRef<HTMLTextAreaElement>(null);
  const [choosing, setChoosing] = useState(false);
  const [typing, setTyping] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);

  const count = lengthOf(words);
  const blocked = left.full !== null || blocks(refused);
  const typed = askedWords(words);
  const no = "no" in typed ? typed.no : null;
  const problem =
    refused !== null
      ? sayWhyNot(refused, whom.crew !== null)
      : (left.full ??
        (count > SLOP_WORDS_MAX
          ? Copy.slop.no.long
          : tried && no !== null
            ? Copy.slop.no[no]
            : null));

  // A mouse has no keyboard to bring up, so the field is ready. A phone brings its keyboard only for a press.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches)
      field.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    setPaused(false);
    if (words === "") return;
    const timer = setTimeout(() => setPaused(true), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [words]);

  const make = async (): Promise<void> => {
    if (busy || blocked || "no" in typed) return setTried(true);
    setBusy(true);
    await send(requestOf({ ...asking, words: typed.words }));
    setBusy(false);
  };
  const deal = dealOf(visit);
  return {
    ask,
    field,
    count,
    quiet: Math.min(1, Math.max(0, (count - 24) / 90)),
    deal,
    example: exampleOf(deal),
    here,
    still,
    choosing,
    setChoosing,
    typing,
    setTyping,
    busy,
    blocked,
    problem,
    more:
      problem === null &&
      paused &&
      isVague(words) &&
      words.trim().length <= VAGUE_MOST,
    type: (next) => {
      setTried(false);
      change({ words: next });
    },
    goOn: () => {
      if (choosing || words === "" || blocked) return;
      setTried(true);
      if (no === null) setChoosing(true);
    },
    make: () => void make(),
    add: (joiner) => {
      const next = `${words.trim()} ${joiner} `;
      change({ words: next });
      requestAnimationFrame(() => {
        field.current?.focus({ preventScroll: true });
        field.current?.setSelectionRange(next.length, next.length);
      });
    },
  };
}
