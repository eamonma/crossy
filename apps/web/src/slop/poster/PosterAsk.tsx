// Asking for a puzzle on a phone. The poster is the text box: the words are cast in gold where they are
// typed, with nothing else in the way. Next lowers the keyboard, and whom for, how large, how hard, the one
// switch and Make come up under the whole poster. Pressing the words goes back to typing.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import { askedWords, SLOP_WORDS_MAX } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import type { WhyNot } from "../api";
import { COUNT_FROM, lengthOf, requestOf } from "../asking";
import { Art } from "../looks/Art";
import { Crop } from "../looks/kit/Crop";
import { Metal } from "../looks/kit/Metal";
import { Rays } from "../looks/kit/Rays";
import { dealOf } from "../looks/pick";
import { isVague, sayWhyNot } from "../say";
import { ShowPrompt } from "../ShowPrompt";
import type { AskShows } from "../useAsk";
import { Cast } from "./Cast";
import { Plate } from "./Plate";
import { ABOUT, promiseOf } from "./promises";
import { useFaces } from "./useFaces";
import { useViewport } from "./useViewport";
import "@fontsource/anton/latin-400.css";
import "@fontsource/bowlby-one/latin-400.css";
import "../looks/kit/kit.css";
import "./poster.css";

const C = Copy.slop.ask;
const VAGUE = [
  ["with", C.vagueWith],
  ["in", C.vagueIn],
  ["but", C.vagueBut],
] as const;
/** The three ways to say more come once the typing has stopped. */
const PAUSE_MS = 1100;
/** Longer than this, and three of them have no room. */
const VAGUE_MOST = 24;

/** Pressing Make could come to nothing else, so there is nothing to type and nothing to press. */
const blocks = (refused: WhyNot | null): boolean =>
  refused?.why === "SLOP_CLOSED" ||
  refused?.why === "FULL_ACCOUNT_REQUIRED" ||
  refused?.why === "notOpen";

export default function PosterAsk({ ask, onLeave, visit }: AskShows) {
  const { asking, change, whom, refused, left, send } = ask;
  const { words, show } = asking;
  const id = useId();
  const still = useReducedMotion();
  const page = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const foot = useRef<HTMLFormElement>(null);
  const here = useFaces();
  const keysGo = useRef<() => void>(() => {});
  keysGo.current = useViewport(page);
  const [choosing, setChoosing] = useState(false);
  const [typing, setTyping] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [broken, setBroken] = useState(false);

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

  const goOn = (): void => {
    if (choosing || words === "" || blocked) return;
    setTried(true);
    if (no === null) setChoosing(true);
  };
  // The keyboard goes with the field's focus, which is on the choices from here.
  useLayoutEffect(() => {
    if (!choosing) return;
    keysGo.current();
    foot.current?.focus({ preventScroll: true });
  }, [choosing]);
  const make = async (): Promise<void> => {
    if (busy || blocked || "no" in typed) return setTried(true);
    setBusy(true);
    await send(requestOf({ ...asking, words: typed.words }));
    setBusy(false);
  };
  const add = (joiner: string): void => {
    const next = `${words.trim()} ${joiner} `;
    change({ words: next });
    requestAnimationFrame(() => {
      field.current?.focus({ preventScroll: true });
      field.current?.setSelectionRange(next.length, next.length);
    });
  };

  const promise = promiseOf(dealOf(visit));
  const more =
    problem === null &&
    paused &&
    isVague(words) &&
    words.trim().length <= VAGUE_MOST;
  return (
    <main
      ref={page}
      className="sp slop-wall"
      data-choosing={choosing || undefined}
      data-still={still || undefined}
      // The more there is to read, the quieter the rays are behind.
      style={{
        ["--quiet" as string]: Math.min(1, Math.max(0, (count - 24) / 90)),
      }}
    >
      {!broken && (
        <Art at="poster" broke={() => setBroken(true)}>
          <Rays count={72} tones={4} />
          <Crop of="sun" />
        </Art>
      )}
      <div className="sp-stage">
        <header className="sp-bar">
          <button
            type="button"
            className="sp-back"
            aria-label={C.leave}
            onClick={onLeave}
          >
            <ChevronLeftIcon />
          </button>
          {here && words !== "" && (
            <div className="sp-line" aria-hidden>
              <Metal text={promise.join(" ")} metal="chrome" tall={40} />
              <Metal text={ABOUT} tall={33} />
            </div>
          )}
          {!choosing && (
            <button
              type="button"
              className="sp-next"
              disabled={words === "" || blocked}
              // The field keeps the keyboard when the words cannot be taken.
              onPointerDown={(e) => e.preventDefault()}
              onClick={goOn}
            >
              {C.next}
            </button>
          )}
        </header>
        <div className="sp-zone">
          {/* A press anywhere on the poster is a press on the words. */}
          <label className="sp-press">
            {here && words === "" && (
              <span className="sp-promise" aria-hidden>
                {promise.map((row) => (
                  <Metal
                    key={row}
                    text={row}
                    metal="chrome"
                    most={18}
                    share={91}
                    tall={23}
                  />
                ))}
                {!blocked && (
                  <Metal text={ABOUT} most={8} share={91} tall={9} />
                )}
              </span>
            )}
            <Cast
              words={words}
              here={here}
              example={!typing && !blocked}
              field={field}
              readOnly={blocked || busy}
              onType={(next) => {
                setTried(false);
                change({ words: next });
              }}
              onEnter={goOn}
              onFocus={() => {
                setTyping(true);
                if (!blocked && !busy) setChoosing(false);
              }}
              onBlur={() => setTyping(false)}
              wrong={problem === null ? null : `${id}why`}
            />
          </label>
          {!choosing && more && (
            <div className="sp-more ph-no-capture">
              {VAGUE.map(([joiner, label]) => (
                <button
                  key={joiner}
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => add(joiner)}
                >
                  {label({ words: words.trim() })}
                </button>
              ))}
            </div>
          )}
          {!choosing && count > COUNT_FROM && (
            <p
              className="sp-count"
              data-over={count > SLOP_WORDS_MAX || undefined}
            >
              {C.count({ count, max: SLOP_WORDS_MAX })}
            </p>
          )}
        </div>
        {problem !== null && (
          <p id={`${id}why`} className="sp-slip" role="alert">
            {problem}
          </p>
        )}
        {!choosing && words === "" && problem === null && (
          <p className="sp-note" aria-hidden={left.line !== null}>
            {left.line ?? C.about}
          </p>
        )}
        {choosing && (
          <form
            ref={foot}
            className="sp-foot"
            tabIndex={-1}
            aria-label={Copy.slop.newGame.make}
            onSubmit={(e) => {
              e.preventDefault();
              void make();
            }}
          >
            <Plate ask={ask} disabled={blocked || busy} />
            <ShowPrompt
              on={show}
              onChange={(on) => change({ show: on })}
              crew={whom.name}
              disabled={blocked || busy}
            />
            <button
              type="submit"
              className="sp-make"
              disabled={blocked || busy}
            >
              {busy ? C.making : C.make}
            </button>
            {left.line !== null && <p aria-hidden>{left.line}</p>}
            <p>{C.about}</p>
          </form>
        )}
        {/* Always there, so a count that resets under an open page is announced. */}
        <p className="sr-only" role="status">
          {left.line}
        </p>
      </div>
    </main>
  );
}
