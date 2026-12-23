// Compute: the posters' own instrument panel, for one crossword. The four steps are the real ones, and a
// tick is only ever for one that is done. The effort beside each, the suns and the news are nonsense.
import { useMemo } from "react";
import type { CSSProperties } from "react";
import type { AskShown, Look, RoomShown, Step } from "../look";
import { Crop } from "../kit/Crop";
import { card, deal as dealt, dice } from "../kit/deal";
import { Him } from "../kit/Him";
import { FONTS, Metal } from "../kit/Metal";
import { Numbers, useSeconds } from "../kit/Numbers";
import { srcsOf } from "../kit/pictures";
import type { PictureName } from "../kit/pictures";
import { READOUTS } from "../kit/readouts";
import { NEWS } from "./news";
import "@fontsource/bowlby-one/latin-400.css";
import "@fontsource/saira-extra-condensed/latin-800.css";
import "../kit/kit.css";
import "./compute.css";

const JOBS = [
  ["finding", "Words found"],
  ["placing", "Black squares placed"],
  ["writing", "Clues written"],
  ["checking", "Clues checked"],
] as const;
/** How many of them are done. */
const DONE: Readonly<Record<Step, number>> = {
  ahead: -1,
  finding: 0,
  placing: 1,
  writing: 2,
  checking: 3,
  ready: 4,
  over: -1,
};
/** Seconds of effort before a step, for whoever comes in late. */
const BEFORE: Readonly<Record<Step, number>> = {
  ahead: 0,
  finding: 0,
  placing: 14,
  writing: 28,
  checking: 55,
  ready: 70,
  over: 0,
};
const ON_SCREEN: Readonly<Record<Step, readonly PictureName[]>> = {
  ahead: ["jury", "king", "shuttle"],
  finding: ["muse", "sun", "marlin", "cherub"],
  placing: ["strongman", "fountain", "shuttle", "lid"],
  writing: ["octopus", "books", "singer", "astronaut"],
  checking: ["judge", "jury", "lobster", "lawyer"],
  ready: ["solve", "fountain"],
  over: ["fork"],
};

const written = (n: number): string => n.toLocaleString("en-GB");

/** Suns in use. The dial is full at six, and the needle leans on its stop from then on. */
function Dial({ suns }: { suns: number }) {
  const share = Math.min(1.08, suns / 6);
  return (
    <div className="cs-dial">
      <h3>Suns in use</h3>
      <div className="cs-gauge">
        <svg viewBox="0 0 200 112">
          {Array.from({ length: 8 }, (_, i) => {
            const at = (u: number): string => {
              const a = Math.PI * (1 - u);
              return `${(100 + 78 * Math.cos(a)).toFixed(1)} ${(100 - 78 * Math.sin(a)).toFixed(1)}`;
            };
            return (
              <path
                key={i}
                data-tone={i}
                d={`M${at(i / 8 + 0.006)}A78 78 0 0 1 ${at((i + 1) / 8 - 0.006)}`}
              />
            );
          })}
        </svg>
        <div
          className="cs-needle"
          data-full={share > 1 || undefined}
          style={
            { "--at": `${(-90 + share * 180).toFixed(1)}deg` } as CSSProperties
          }
        >
          <i />
        </div>
      </div>
      <p>{suns < 10 ? suns.toFixed(1) : written(Math.round(suns))} suns</p>
    </div>
  );
}

function Status({
  step,
  deal,
  seconds,
}: {
  step: Step;
  deal: number;
  seconds: number;
}) {
  const done = DONE[step];
  const base = useMemo(() => {
    const roll = dice(deal);
    return JOBS.map(() => 180 + Math.round(roll() * 560));
  }, [deal]);
  return (
    <div className="cs-status">
      <h3>
        Compute status <small>One crossword division</small>
      </h3>
      <ul>
        {JOBS.map(([job, name], i) => {
          const state = i < done ? "done" : i === done ? "doing" : "waiting";
          const effort =
            state === "waiting"
              ? 0
              : base[i]! + (state === "doing" ? seconds : 40 + i * 9) * 31;
          return (
            <li
              key={job}
              data-state={state}
              // The one there is room for in a strip.
              data-now={
                i === Math.min(Math.max(done, 0), JOBS.length - 1) || undefined
              }
            >
              <i>
                {state === "done" && (
                  <svg viewBox="0 0 12 12">
                    <path d="M2 6.5l3 3 5-7" />
                  </svg>
                )}
              </i>
              <span>{name}</span>
              <b>{written(effort)}%</b>
            </li>
          );
        })}
      </ul>
      <p>
        Output <b>{done === JOBS.length ? "1 crossword" : "0 crosswords"}</b>
      </p>
    </div>
  );
}

function Screen({ shown, says }: { shown: RoomShown; says: boolean }) {
  const { step, scenes, deal } = shown;
  const scene = scenes.at(-1)!;
  if (step === "over")
    return (
      <div className="cs-screen" data-off>
        <span>No signal</span>
      </div>
    );
  const pictures = ON_SCREEN[step];
  // The small screen is on another channel from the large one.
  const of =
    pictures[(deal + scene.inStep + (says ? 1 : 0)) % pictures.length]!;
  return (
    <div className="cs-screen">
      <div className="cs-picture" data-of={of} key={of}>
        <Crop of={of} />
      </div>
      {says && <p>{card(NEWS[scene.suit], deal, scene.n)}</p>}
    </div>
  );
}

function Ticker({
  step,
  deal,
  still,
}: {
  step: Step;
  deal: number;
  still: boolean;
}) {
  const lines = useMemo(() => dealt(NEWS[step], deal), [step, deal]);
  const long = lines.join("").length;
  return (
    <div className="cs-ticker">
      <strong>
        Slop <br />
        news
      </strong>
      <div>
        {still ? (
          <p>{lines[0]}</p>
        ) : (
          // Twice over, so that it can go round without a gap.
          <div
            key={step}
            style={
              { "--takes": `${Math.round(long * 0.13)}s` } as CSSProperties
            }
          >
            {[...lines, ...lines].map((line, i) => (
              <span key={i}>{line}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Words(shown: RoomShown) {
  const { step, words, kept, act, still, deal } = shown;
  const text =
    step === "over"
      ? "No crossword"
      : (words ?? (kept ? "A secret crossword" : "A crossword"));
  const long = [...text].length;
  return (
    <>
      <Screen shown={shown} says />
      <p
        className="cs-order"
        data-length={long < 24 ? "s" : long < 60 ? "m" : "l"}
      >
        {text}
      </p>
      {act.on === "bill" && (
        <div className="cs-words-him">
          <Him deal={deal} pose={act.pose} flip={false} still={still} />
        </div>
      )}
    </>
  );
}

function Window(shown: RoomShown) {
  const { step, deal, still } = shown;
  const seconds = useSeconds(still);
  const made = BEFORE[step] + seconds;
  const suns =
    step === "over" || step === "ahead" ? 0 : 1 + (made / 9) ** 1.6 * 1.4;
  return (
    <div className="cs-console">
      <Dial suns={suns} />
      <Screen shown={shown} says={false} />
      <Status step={step} deal={deal} seconds={seconds} />
      <div className="cs-log">
        <Numbers shown={shown} most={6} />
      </div>
    </div>
  );
}

const HUNG = [
  ["ham", "harnessed"],
  ["shrimp law", "court"],
  ["renaissance raccoons", "can"],
] as const;

export const look: Look = {
  Him,
  room: {
    Ground: () => <div className="cs-wall" />,
    Frame: ({ board }) => board && <div className="art-board-frame" />,
    Words,
    Window,
    Beside: ({ act, deal, still }) =>
      act.on === "panel" && (
        <Him deal={deal} pose={act.pose} flip={false} still={still} />
      ),
    Foot: Ticker,
  },
  ask: {
    Ground: () => (
      <div className="cs-wall cs-ask">
        <div className="cs-ask-dial">
          <Dial suns={0} />
        </div>
      </div>
    ),
    Name: () => (
      <div className="cs-name">
        <Metal text="Slop" most={26} />
      </div>
    ),
    posters: HUNG.map(([words, of]) => ({
      words,
      Picture: () => (
        <div className="cs-monitor">
          <Crop of={of} />
        </div>
      ),
    })),
    Foot: ({ deal, still }: AskShown) => (
      <Ticker step="ahead" deal={deal} still={still} />
    ),
  },
  decks: { news: NEWS, readouts: READOUTS },
  needs: {
    fonts: [FONTS.gold, FONTS.panel],
    room: srcsOf("sun"),
    ask: srcsOf(...HUNG.map(([, of]) => of)),
  },
};
