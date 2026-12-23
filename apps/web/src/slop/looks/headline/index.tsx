// Headline: the type is the picture. Each scene is a boast in metal letters for one crossword, over the
// posters' own rays.
import type { CSSProperties } from "react";
import type { AskShown, Look, RoomShown, Step } from "../look";
import { Burst } from "../kit/Burst";
import { Crop } from "../kit/Crop";
import { card, deal } from "../kit/deal";
import { Him } from "../kit/Him";
import { canCast, FONTS, Metal } from "../kit/Metal";
import type { MetalKind } from "../kit/Metal";
import { srcsOf } from "../kit/pictures";
import type { PictureName } from "../kit/pictures";
import { Rays } from "../kit/Rays";
import { SEALS } from "../kit/seals";
import { BOASTS, PROMISES } from "./decks";
import "@fontsource/anton/latin-400.css";
import "@fontsource/bowlby-one/latin-400.css";
import "@fontsource/saira-extra-condensed/latin-800.css";
import "../kit/kit.css";
import "./headline.css";

const PLATES: Readonly<Record<Step, readonly PictureName[]>> = {
  ahead: ["jury", "cart", "king"],
  finding: ["muse", "sun", "marlin", "cherub"],
  placing: ["strongman", "shuttle", "fountain", "lid"],
  writing: ["octopus", "singer", "cherub", "books"],
  checking: ["judge", "jury", "lobster", "lawyer"],
  ready: ["fountain", "singer"],
  over: ["fork", "lobster"],
};
/** Printed over the rays, so the ground is never bare. */
const BACKDROPS: Readonly<Record<Step, PictureName>> = {
  ahead: "lawyer",
  finding: "sun",
  placing: "sun",
  writing: "lawyer",
  checking: "lawyer",
  ready: "sun",
  over: "sun",
};
/** Four colours by turns. */
const RAYS = { count: 72, tones: 4 } as const;

const boastOf = ({ scenes, deal: seed }: RoomShown, i: number): string => {
  const { suit, n } = scenes[i]!;
  return card(BOASTS[suit], seed, n);
};

/** The newest boast, shouted. */
function Boast({
  text,
  metal,
  most,
  tall,
}: {
  text: string;
  metal: MetalKind;
  most: number;
  tall: number;
}) {
  const rows = text.split("|");
  return (
    <div className="hl-boast" key={text}>
      {rows.map((row) => (
        <Metal
          key={row}
          text={row}
          metal={metal}
          most={most}
          tall={tall / rows.length}
        />
      ))}
    </div>
  );
}
const metalOf = ({ scenes }: RoomShown): MetalKind =>
  scenes.length % 2 === 1 ? "chrome" : "gold";

/** The longest line there is metal for. */
const CAST_MOST = 34;
/** For one crossword, and what about. Whatever somebody typed has to fit: long words, one long word, other
 * alphabets and emoji are set on a plate, which wraps. */
function Tail({ words, kept, step }: RoomShown) {
  if (step === "over") return null;
  const what = words !== null ? `about ${words}` : kept ? "about a secret" : "";
  const long = [...what].length;
  return (
    <div className="hl-tail">
      <Metal text="for one crossword" most={11} tall={13} />
      {what === "" ? null : long <= CAST_MOST && canCast(what) ? (
        <Metal text={what} most={11} tall={11} />
      ) : (
        <p data-length={long < 48 ? "s" : long < 90 ? "m" : "l"}>{what}</p>
      )}
    </div>
  );
}

function Ground({ step }: RoomShown) {
  return (
    <div className="hl-ground">
      <Rays {...RAYS} />
      {step !== "over" && (
        <div className="hl-print" key={BACKDROPS[step]}>
          <Crop of={BACKDROPS[step]} />
        </div>
      )}
      <div className="hl-shade" />
    </div>
  );
}

function Words(shown: RoomShown) {
  return (
    <div className="hl-bill">
      <Boast
        text={boastOf(shown, shown.scenes.length - 1)}
        metal={metalOf(shown)}
        most={26}
        tall={54}
      />
      <Tail {...shown} />
    </div>
  );
}

/** The boasts before, which are the small print. */
const SMALL_PRINT = 6;
function Window(shown: RoomShown) {
  const { board, scenes, step, act, still, deal: seed } = shown;
  const text = boastOf(shown, scenes.length - 1);
  const before = scenes.slice(0, -1).map((_, i) => boastOf(shown, i));
  const plates = PLATES[step];
  const plate = plates[(seed + scenes.at(-1)!.inStep) % plates.length]!;
  return (
    <>
      {before.length > 0 && (
        <p className="hl-print-small">
          {before
            .slice(-SMALL_PRINT)
            .map((one) => `${one.replaceAll("|", " ")}. `)}
        </p>
      )}
      {board ? (
        <div className="hl-bill">
          <div className="hl-rows">
            <Boast text={text} metal={metalOf(shown)} most={25} tall={46} />
          </div>
          {/* A phone has a strip of it, and there the boast is one row. */}
          <div className="hl-row">
            <Boast
              text={text.replaceAll("|", " ")}
              metal={metalOf(shown)}
              most={15}
              tall={40}
            />
          </div>
          <Tail {...shown} />
        </div>
      ) : (
        step !== "over" && (
          <div className="hl-plate" key={plate}>
            <Crop of={plate} className="art-gilt" />
          </div>
        )
      )}
      <div className="hl-seal" key={step}>
        <Burst text={card(SEALS[step], seed, 0)} kind="seal" />
      </div>
      {act.on === "bill" && (
        <div className="hl-him">
          <Him deal={seed} pose={act.pose} flip={false} still={still} />
        </div>
      )}
    </>
  );
}

function Beside({ act, still, deal: seed }: RoomShown) {
  return act.on === "panel" ? (
    <Him deal={seed} pose={act.pose} flip={false} still={still} />
  ) : null;
}

const HUNG = [
  ["ham", "harnessed"],
  ["shrimp law", "court"],
  ["renaissance raccoons", "can"],
] as const;

function Promised({ deal: seed }: AskShown) {
  const [first = "", ...rest] = card(PROMISES, seed, 0).split("|");
  return (
    <div className="hl-promise">
      <Boast
        text={`${first} ${rest[0]}|${rest.slice(1).join(" ")}`}
        metal="chrome"
        most={16}
        tall={100}
      />
      <Metal text="for one crossword about" most={9} share={92} />
    </div>
  );
}
function AskGround({ deal: seed }: AskShown) {
  const [one, two] = deal(SEALS.ahead, seed);
  return (
    <div className="hl-ground">
      <Rays {...RAYS} />
      <div className="hl-ask-seal">
        <Burst text={one!} kind="star" />
      </div>
      <div className="hl-ask-seal" data-second>
        <Burst text={two!} kind="red" />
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
    Beside,
  },
  ask: {
    Ground: AskGround,
    Name: Promised,
    posters: HUNG.map(([words, of], i) => ({
      words,
      Picture: () => (
        <Crop
          of={of}
          className="art-gilt"
          style={{ "--i": i } as CSSProperties}
        />
      ),
    })),
  },
  decks: { boasts: BOASTS, seals: SEALS },
  lines: { promises: PROMISES },
  needs: {
    fonts: Object.values(FONTS),
    room: srcsOf("sun"),
    ask: srcsOf(...HUNG.map(([, of]) => of)),
  },
};
