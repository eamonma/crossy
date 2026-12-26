// The poster in its frame, on the wall, where there is room for one: a desk, a tablet, a phone on its side.
// Nothing on it moves from the first letter to Make but the size of the words. A brass plate on the frame has
// Next, which opens it into whom for, how large, how hard and Make, with the switch under the frame. Nothing
// has to make room for typing here, so the plate stays open and the words can still be changed.
import { useCallback, useId, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
import { ChevronLeftIcon } from "@radix-ui/react-icons";
import { SLOP_WORDS_MAX } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Art } from "../looks/Art";
import { Him } from "../looks/kit/Him";
import { Metal } from "../looks/kit/Metal";
import type { Pose } from "../poses";
import { ShowPrompt } from "../ShowPrompt";
import type { Ask } from "../useAsk";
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
import "./wide.css";

const C = Copy.slop.ask;
/** Longer than this, and the words have the whole poster: he goes. */
const HIM_MOST = 48;

const poseOf = ({ asking, refused, left }: Ask): Pose => {
  if (refused?.why === "SLOP_CLOSED") return "back";
  if (refused?.why === "SLOP_BUSY") return "kick";
  if (left.full !== null || (refused !== null && refused.why !== "SLOP_WORDS"))
    return "stuck";
  return asking.words === "" ? "stand" : "lean";
};

export function WidePoster({
  poster,
  onLeave,
}: {
  poster: Poster;
  onLeave: () => void;
}) {
  const { ask, field, count, here, still, choosing, busy, blocked, problem } =
    poster;
  const { asking, change, whom, left } = ask;
  const { words, show } = asking;
  const id = useId();
  const page = useRef<HTMLElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const keysGo = useRef<() => void>(() => {});
  keysGo.current = useViewport(page);

  const toPlate = useCallback((): void => {
    keysGo.current();
    plate.current?.querySelector("button")?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    if (choosing) toPlate();
  }, [choosing, toPlate]);
  // Back to the words. An open list is not on the page, and takes its own Escape.
  const back = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.key === "Escape" && plate.current?.contains(e.target as Node))
      field.current?.focus({ preventScroll: true });
  };

  const off = blocked || busy;
  const why = problem !== null && (
    <p id={`${id}why`} className="sp-slip" role="alert">
      {problem}
    </p>
  );
  /** There are no words, and none can be typed. */
  const none = blocked && words === "";
  return (
    <main
      ref={page}
      className="sp sw slop-wall"
      data-still={still || undefined}
      style={{ ["--quiet" as string]: poster.quiet }}
      onKeyDown={back}
    >
      <div className="sw-stage">
        <h1 className="sr-only">{Copy.slop.name}</h1>
        <div className="sw-out">
          <Button variant="secondary" size="lg" onClick={onLeave}>
            <ChevronLeftIcon />
            <span>{C.leave}</span>
          </Button>
        </div>
        <form
          noValidate
          aria-label={Copy.slop.newGame.make}
          onSubmit={(e) => {
            e.preventDefault();
            poster.make();
          }}
        >
          <div className="sw-poster">
            <Picture />
            {/* A press anywhere on the poster is a press on the words. */}
            <label className="sw-press">
              <span className="sw-promise" aria-hidden>
                {here && (
                  <>
                    <Metal
                      text={promiseOf(poster.deal).join(" ")}
                      metal="chrome"
                      most={6.2}
                      tall={52}
                    />
                    {!none && <Metal text={ABOUT} most={3.4} tall={27} />}
                  </>
                )}
              </span>
              <Cast
                words={words}
                here={here}
                example={blocked ? null : poster.example}
                done={(choosing && !poster.typing) || count >= SLOP_WORDS_MAX}
                field={field}
                readOnly={off}
                onType={poster.type}
                onEnter={choosing ? toPlate : poster.goOn}
                onFocus={() => poster.setTyping(true)}
                onBlur={() => poster.setTyping(false)}
                wrong={problem === null ? null : `${id}why`}
              />
            </label>
            {/* When he goes he goes down behind the frame. */}
            <Art at="him" broke={() => {}}>
              <div className="sw-him" data-away={count > HIM_MOST || undefined}>
                <Him
                  deal={poster.deal}
                  pose={poseOf(ask)}
                  flip={false}
                  still={still}
                />
              </div>
            </Art>
            {none && <div className="sw-no">{why}</div>}
            <More poster={poster} />
            <Count count={count} />
          </div>
          <div
            ref={plate}
            className="sw-plate"
            data-open={choosing || undefined}
          >
            <i aria-hidden />
            {/* Another plate, so that it opens from the start. */}
            <div className="sw-brass" key={String(choosing)}>
              {choosing ? (
                <>
                  <Plate ask={ask} across disabled={off} />
                  {/* It stands under the frame, and comes before Make for whoever goes by the keyboard. */}
                  <div className="sw-switch">
                    <ShowPrompt
                      on={show}
                      onChange={(on) => change({ show: on })}
                      crew={whom.name}
                      disabled={off}
                    />
                  </div>
                  <button
                    type="submit"
                    className="sw-go"
                    disabled={off || words === "" || count > SLOP_WORDS_MAX}
                  >
                    {busy ? C.making : C.make}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="sw-go"
                  disabled={off || words === ""}
                  // The field keeps the caret when the words cannot be taken.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={poster.goOn}
                >
                  {C.next}
                </button>
              )}
            </div>
          </div>
          <div className="sw-under">
            {!none && problem !== null ? (
              why
            ) : (
              <div>
                {left.line !== null && <p aria-hidden>{left.line}</p>}
                <p>{C.about}</p>
              </div>
            )}
            {/* The switch's own room in the row, so that the two never meet. */}
            {choosing && (
              <p className="sw-held" aria-hidden>
                {whom.name === null ? C.show : C.showTo({ crew: whom.name })}
              </p>
            )}
          </div>
        </form>
        <Left line={left.line} />
      </div>
    </main>
  );
}
