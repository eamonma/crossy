// The poster on a phone. Next lowers the keyboard, and the choices and Make come up under the whole poster.
// Pressing the words goes back to typing.
import { useId, useLayoutEffect, useRef } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import { SLOP_WORDS_MAX } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Metal } from "../looks/kit/Metal";
import { ShowPrompt } from "../ShowPrompt";
import { Cast } from "./Cast";
import { Count, Left, More, Picture } from "./parts";
import { Plate } from "./Plate";
import { ABOUT, promiseOf } from "./promises";
import type { Poster } from "./usePoster";
import { useViewport } from "./useViewport";
import "@fontsource/anton/latin-400.css";
import "@fontsource/bowlby-one/latin-400.css";
import "../looks/kit/kit.css";
import "./poster.css";

const C = Copy.slop.ask;

export function PhonePoster({
  poster,
  onLeave,
}: {
  poster: Poster;
  onLeave: () => void;
}) {
  const { ask, count, here, choosing, busy, blocked, problem, goOn } = poster;
  const { asking, change, whom, left } = ask;
  const { words, show } = asking;
  const id = useId();
  const page = useRef<HTMLElement>(null);
  const foot = useRef<HTMLFormElement>(null);
  const keysGo = useRef<() => void>(() => {});
  keysGo.current = useViewport(page);
  // The keyboard goes with the field's focus, which is on the choices from here.
  useLayoutEffect(() => {
    if (!choosing) return;
    keysGo.current();
    foot.current?.focus({ preventScroll: true });
  }, [choosing]);

  const promise = promiseOf(poster.deal);
  return (
    <main
      ref={page}
      className="sp slop-wall"
      data-choosing={choosing || undefined}
      data-still={poster.still || undefined}
      style={{ ["--quiet" as string]: poster.quiet }}
    >
      <Picture />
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
              example={poster.typing || blocked ? null : poster.example}
              done={choosing || count >= SLOP_WORDS_MAX}
              field={poster.field}
              readOnly={blocked || busy}
              onType={poster.type}
              onEnter={goOn}
              onFocus={() => {
                poster.setTyping(true);
                if (!blocked && !busy) poster.setChoosing(false);
              }}
              onBlur={() => poster.setTyping(false)}
              wrong={problem === null ? null : `${id}why`}
            />
          </label>
          {!choosing && <More poster={poster} />}
          {!choosing && <Count count={count} />}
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
            className="sp-foot outline-none"
            tabIndex={-1}
            aria-label={Copy.slop.newGame.make}
            onSubmit={(e) => {
              e.preventDefault();
              poster.make();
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
        <Left line={left.line} />
      </div>
    </main>
  );
}
