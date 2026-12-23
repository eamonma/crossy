// Camera: the pictures hang on one long wall behind the page, and a camera moves along it. Each scene is
// another picture, with something written under it.
import { memo, useMemo } from "react";
import type { CSSProperties } from "react";
import type { AskShown, Look, RoomShown, Scene } from "../look";
import { Crop } from "../kit/Crop";
import { card } from "../kit/deal";
import { Him } from "../kit/Him";
import { FONTS } from "../kit/Metal";
import { Numbers } from "../kit/Numbers";
import { srcsOf } from "../kit/pictures";
import type { PictureName } from "../kit/pictures";
import { READOUTS } from "../kit/readouts";
import { CAPTIONS, partsOf, SHOTS } from "./captions";
import { roundOf, seenFrom, shotOf, SIZE, viewOf, WALL } from "./wall";
import type { Shot } from "./wall";
import "@fontsource/saira-extra-condensed/latin-800.css";
import "../kit/kit.css";
import "./camera.css";

const takeOf = ({ suit, n }: Scene, deal: number): [PictureName, string] =>
  partsOf(card(SHOTS[suit], deal, n));

const here = () => viewOf(window.innerWidth, window.innerHeight);

const Wall = memo(function Wall({
  shot,
  seen,
  turn,
}: {
  shot: Shot;
  /** The pictures that have been in view. */
  seen: string;
  turn: number;
}) {
  const loaded = new Set(seen.split(" "));
  return (
    <div
      className="cam-wall"
      style={
        {
          width: SIZE.w,
          height: SIZE.h,
          "--x": `${-shot.x}px`,
          "--y": `${-shot.y}px`,
          "--zoom": shot.zoom.toFixed(3),
          "--turn": `${turn}deg`,
        } as CSSProperties
      }
    >
      {WALL.filter(({ of }) => loaded.has(of)).map(({ of, x, y, w, h }) => (
        <div
          key={`${x} ${y}`}
          className="cam-hung"
          style={{ left: x, top: y, width: w, height: h }}
        >
          <Crop of={of} />
        </div>
      ))}
    </div>
  );
});

function Ground({ scenes, deal }: RoomShown) {
  const [of] = takeOf(scenes.at(-1)!, deal);
  const seen = useMemo(
    () =>
      [
        ...new Set(
          scenes
            // What was over before this screen came was never in view.
            .filter(({ before }) => !before)
            .flatMap((scene) =>
              seenFrom(shotOf(takeOf(scene, deal)[0]), here()),
            ),
        ),
      ].join(" "),
    [scenes, deal],
  );
  const beat = scenes.length % 2;
  return (
    <div className="cam-ground">
      <div className="cam-spot" data-beat={beat}>
        <div className="cam-drift">
          <Wall shot={shotOf(of)} seen={seen} turn={beat === 0 ? -1.6 : 1.4} />
        </div>
      </div>
    </div>
  );
}

function Words({ step, words, kept, act, still, deal }: RoomShown) {
  const text =
    step === "over"
      ? "No crossword"
      : (words ?? (kept ? "A secret crossword" : "A crossword"));
  const long = [...text].length;
  return (
    <>
      <p
        className="cam-title"
        data-length={long < 14 ? "s" : long < 30 ? "m" : long < 64 ? "l" : "xl"}
      >
        {text}
      </p>
      {act.on === "bill" && (
        <div className="cam-title-him">
          <Him deal={deal} pose={act.pose} flip={false} still={still} />
        </div>
      )}
    </>
  );
}

function Window(shown: RoomShown) {
  const { scenes, act, still, deal } = shown;
  const [, says] = takeOf(scenes.at(-1)!, deal);
  return (
    <>
      <div className="cam-numbers">
        <Numbers shown={shown} most={2} />
      </div>
      <p className="cam-caption" key={says}>
        {says}
      </p>
      {act.on === "panel" && (
        <div className="cam-him">
          <Him deal={deal} pose={act.pose} flip={false} still={still} />
        </div>
      )}
    </>
  );
}

const HUNG = [
  ["ham", "harnessed"],
  ["shrimp law", "court"],
  ["renaissance raccoons", "can"],
] as const;
/** Close to the middle of the wall: it is in the dark, and every picture in view has to load. */
const DARK: Shot = { x: SIZE.w / 2, y: SIZE.h / 2, zoom: 1.7 };

function AskGround({ deal }: AskShown) {
  return (
    <div className="cam-ground cam-ask">
      <div className="cam-spot">
        <div className="cam-drift">
          <Wall
            shot={DARK}
            seen={seenFrom(
              DARK,
              roundOf(window.innerWidth, window.innerHeight),
            ).join(" ")}
            turn={deal % 2 === 0 ? -3 : 3}
          />
        </div>
      </div>
    </div>
  );
}

export const look: Look = {
  Him,
  room: {
    Ground,
    Frame: ({ board }) => board && <div className="art-board-frame" />,
    Words,
    Window,
  },
  ask: {
    Ground: AskGround,
    posters: HUNG.map(([words, of]) => ({
      words,
      Picture: () => <Crop of={of} className="cam-print" />,
    })),
  },
  decks: { captions: CAPTIONS, readouts: READOUTS },
  needs: {
    fonts: [FONTS.panel],
    room: srcsOf("sun"),
    ask: srcsOf(...HUNG.map(([, of]) => of)),
  },
};
