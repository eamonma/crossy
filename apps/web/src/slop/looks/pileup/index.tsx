// Pile-up: the page starts nearly calm and gets worse with every step. Seals, pictures and arrows land and
// stay. At its worst the puzzle is ready, everything is swept off, and the quiet board is left.
import { useMemo } from "react";
import type { CSSProperties } from "react";
import type { Look, RoomShown } from "../look";
import { Burst } from "../kit/Burst";
import { Crop } from "../kit/Crop";
import { Him } from "../kit/Him";
import { FONTS } from "../kit/Metal";
import { Numbers } from "../kit/Numbers";
import { srcsOf } from "../kit/pictures";
import { Rays } from "../kit/Rays";
import { READOUTS } from "../kit/readouts";
import { SEALS } from "../kit/seals";
import { HEAT, pileOf } from "./pile";
import type { Landed } from "./pile";
import "@fontsource/saira-extra-condensed/latin-800.css";
import "../kit/kit.css";
import "./pileup.css";

/** It points at the board from wherever it stands. */
const Arrow = ({ x, y }: { x: number; y: number }) => (
  <svg
    viewBox="0 0 100 60"
    className="pu-arrow"
    style={{
      transform: `rotate(${(Math.atan2(50 - y, 50 - x) * 180) / Math.PI}deg)`,
    }}
  >
    <path d="M2 18h54V2l42 28-42 28V42H2z" />
  </svg>
);

function Pile({
  shown: { scenes, deal },
  where,
}: {
  shown: RoomShown;
  where: Landed["where"];
}) {
  const all = useMemo(() => pileOf(scenes, deal), [scenes, deal]);
  return (
    <div className="pu-pile" data-where={where}>
      {all
        .filter((one) => one.where === where)
        .map(({ key, x, y, turn, size, nth, before, what }, i) => (
          <div
            key={key}
            className="pu-landed"
            data-is={what.is === "burst" ? what.kind : what.is}
            data-before={before || undefined}
            style={
              {
                left: `${x}%`,
                top: `${y}%`,
                "--turn": `${turn}deg`,
                "--size": size,
                "--nth": nth,
                "--i": i,
                "--away": `${(x - 50) * 3}vw`,
              } as CSSProperties
            }
          >
            <div>
              {what.is === "burst" ? (
                <Burst text={what.text} kind={what.kind} />
              ) : what.is === "picture" ? (
                <Crop
                  of={what.of}
                  className={what.round ? "round" : "square"}
                />
              ) : (
                <Arrow x={x} y={y} />
              )}
            </div>
          </div>
        ))}
    </div>
  );
}

function Ground({ step }: RoomShown) {
  return (
    <div
      className="pu-ground"
      style={{ "--heat": HEAT[step] } as CSSProperties}
    >
      <div className="pu-hot" />
      <Rays count={62} tones={2} />
    </div>
  );
}

function Frame(shown: RoomShown) {
  return (
    <>
      {HEAT[shown.step] > 0.5 && shown.board && (
        <div className="art-board-frame" />
      )}
      <Pile shown={shown} where="stage" />
    </>
  );
}

/** Still quite calm: the words, in the app's own letters. */
function Words({ step, words, kept, act, still, deal }: RoomShown) {
  const text =
    step === "over"
      ? "No crossword"
      : (words ?? (kept ? "A secret crossword" : "A crossword"));
  const long = [...text].length;
  return (
    <>
      <p
        className="pu-words"
        data-length={long < 14 ? "s" : long < 30 ? "m" : long < 64 ? "l" : "xl"}
      >
        {text}
      </p>
      {act.on === "bill" && (
        <div className="pu-words-him">
          <Him deal={deal} pose={act.pose} flip={false} still={still} />
        </div>
      )}
    </>
  );
}

function Window(shown: RoomShown) {
  const { act, still, deal } = shown;
  return (
    <>
      <Pile shown={shown} where="window" />
      <div className="pu-number">
        <Numbers shown={shown} most={1} />
      </div>
      {act.on === "panel" && (
        <div className="pu-him">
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

export const look: Look = {
  Him,
  room: { Ground, Frame, Words, Window },
  ask: {
    Ground: () => (
      <div className="pu-ground pu-ask">
        <div className="pu-calm">
          <Burst text="Quite calm" kind="seal" />
        </div>
      </div>
    ),
    posters: HUNG.map(([words, of]) => ({
      words,
      Picture: () => <Crop of={of} className="pu-print" />,
    })),
  },
  decks: { seals: SEALS, readouts: READOUTS },
  needs: {
    fonts: [FONTS.panel],
    room: srcsOf("muse", "sun"),
    ask: srcsOf(...HUNG.map(([, of]) => of)),
  },
};
