// The party TV's solve screen on a synthetic room, behind `?demo=party-tv`: the production TV
// (party/tv/PartyTv.tsx) on the real store, fed in memory the frames a session would send
// (partyTvRoom.ts). It exists so Roll call, the activity glow, the open clues and the join code can
// be looked at without a room to hand. Query parameters set where it starts:
//
//   open=78 | 60 | 25 | 8 | 3
//                         build the board with that many clues still open (default: mid-solve)
//   clues=1               the room's Show open clues is on (PROTOCOL.md §9b): the clue view, each
//                         open clue with its row of squares
//   marks=1               pencil letters and a room check's wrong marks on the board, and Mara
//                         typing in pencil
//   wide=1                the 21 by 21, its top row one 21-letter answer
//   rebus=1               rebus squares of two to ten letters among the standing letters
//   join=1                the room's Show the join code is on
//   names=hard            names that are long, short, not Latin and not letters (hardNames.ts)
//   lobby=1               nobody has typed yet: the faces under the board (with drive=0)
//   drive=0               nobody types: the room goes quiet, and the TV stalls (phase.ts stallMs)
//   rest=Ivo              that person stops after warming up, so their glow fades a minute later
//   chrome=0              no panel, for a clean screen
//   phone=1               a member's room toolbar instead, its room door holding the TV list and
//                         the two switches (the TV list is the API's; with no backend it reads
//                         empty unless the page's requests are answered, as the proof script does)
//   screening=1           the finished room's screening, as a Page (party/tv/ScreeningPage.tsx), on
//                         the 21 by 21 folded to six people (partyTvScreening.ts); with
//     word=6D|46A|48D|40D a word shown, or none for the replay paused part way
//     play=1              the plain replay playing, no word up
//     at=0.55             where the replay stands, as a share of its rows; 1 is the end row
//     fresh=1             nobody has pressed: the TV rests on the finished board until a word
//                         goes up, at the end row, as a room's first Show on TV does
//     names=long          every member's name long; names=hard, as above
//                         `window.partyTvLab.show("6D" | null)` and `.play(row)` move it from a script.
//
// On the solve screen `window.partyTvLab.react("Mara", "🔥")` sends a reaction from that person on
// their own square, and `react("Ivo", "🐐", "done")` on a square whose words are both full;
// `receive(frame)` hands the store any other frame a session would send: a person with a picture, a
// check vote, the finish.
//
// The panel flips the two switches the way a member's phone would, by the room's notice. Reduced
// motion follows the app's setting. No networking happens here.
import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import type { ScreenOptions, ServerMessage } from "@crossy/protocol";
import { PartyTv } from "../party/tv/PartyTv";
import { buildShareUrl } from "../domain/invite";
import { GameToolbar } from "../ui/GameToolbar";
import { endgameFixture } from "./endgameFixtures";
import { LAB_CODE, LAB_NAME, labRoom } from "./partyTvRoom";
import { callIn } from "./flareRoom";
import { SCREENING_WORDS, screeningLab } from "./partyTvScreening";
import type { ScreeningWordKey } from "./partyTvScreening";

const OPEN_PRESETS = ["", "78", "60", "25", "8", "3"] as const;
/** How often someone in the room types or moves while the driver runs. */
const STEP_MS = 1400;

export default function PartyTvLab({ params }: { params: URLSearchParams }) {
  if (params.get("screening") === "1") return <ScreeningLab params={params} />;
  return <SolveLab params={params} />;
}

/** The finished room's screening: a word up, or the plain replay. */
function ScreeningLab({ params }: { params: URLSearchParams }) {
  const reduced = useReducedMotion();
  const at = Number(params.get("at") ?? "0.55");
  const fresh = params.get("fresh") === "1";
  const names = params.get("names");
  const lab = useMemo(
    () =>
      screeningLab({
        reduced,
        at: fresh ? 1 : Number.isFinite(at) ? at : 0.55,
        names: names === "long" || names === "hard" ? names : "usual",
      }),
    [reduced, at, fresh, names],
  );
  useEffect(() => () => lab.dispose(), [lab]);
  useEffect(() => {
    (
      window as {
        partyTvLab?: {
          show(word: ScreeningWordKey | null): void;
          play(row: number): void;
        };
      }
    ).partyTvLab = { show: lab.show, play: lab.play };
    const word = params.get("word");
    if (params.get("play") === "1")
      lab.play(Math.floor(lab.screening.player.log.rows.length * at));
    else if (word !== null && word in SCREENING_WORDS)
      lab.show(word as ScreeningWordKey);
    else if (!fresh) lab.show(null);
  }, [lab, params, at, fresh]);
  return (
    <PartyTv
      store={lab.store}
      puzzle={lab.puzzle}
      code={LAB_CODE}
      name={lab.name}
      screening={lab.screening}
    />
  );
}

function SolveLab({ params }: { params: URLSearchParams }) {
  const [open, setOpen] = useState(params.get("open") ?? "");
  const [drive, setDrive] = useState(params.get("drive") !== "0");
  const [options, setOptions] = useState<ScreenOptions>({
    openClues: params.get("clues") === "1",
    joinCode: params.get("join") === "1",
  });
  const chrome = params.get("chrome") !== "0";
  if (params.get("phone") === "1")
    return <PhoneMenu options={options} setOptions={setOptions} />;

  const rest = params.get("rest");
  const marks = params.get("marks") === "1";
  const rebus = params.get("rebus") === "1";
  const wide = params.get("wide") === "1";
  const hardNames = params.get("names") === "hard";
  const lobby = params.get("lobby") === "1";
  const room = useMemo(
    () =>
      labRoom(
        7,
        open === "" ? undefined : Number(open),
        rest === null ? [] : rest.split(","),
        { marks, wide, rebus, hardNames, lobby },
      ),
    [open, rest, marks, wide, rebus, hardNames, lobby],
  );
  // A handle for proof scripts: one step of the room, the letter that ends a stall; and a
  // reaction from someone, on their own square or on a square whose words are both full.
  useEffect(() => {
    (
      window as {
        partyTvLab?: {
          step(): void;
          call(name: string, tag: string, at?: number): void;
          react(name: string, emoji: string, at?: "own" | "done"): void;
          receive(frame: ServerMessage): void;
        };
      }
    ).partyTvLab = {
      step: () => room.step(),
      // A call to the room from someone in it (design/solve/FLARE.md F19).
      call: (name, tag, at) => callIn(room.store, room.puzzle, name, tag, at),
      react: (name, emoji, at) => room.react(name, emoji, at),
      receive: (frame) => room.store.receive(frame),
    };
  }, [room]);

  // The room's switches, as the session would send them to every screen.
  useEffect(() => {
    room.store.receive({
      type: "screenOptions",
      ...options,
      ...(options.joinCode ? { inviteCode: LAB_CODE } : {}),
    });
  }, [room, options]);

  // The people at it light at once, as their phones move; then the driver keeps the room going.
  useEffect(() => {
    const warm = window.setTimeout(() => room.warm(), 50);
    return () => window.clearTimeout(warm);
  }, [room]);
  useEffect(() => {
    if (!drive) return;
    const id = window.setInterval(() => room.step(), STEP_MS);
    return () => window.clearInterval(id);
  }, [room, drive]);

  return (
    <>
      <PartyTv
        key={open}
        store={room.store}
        puzzle={room.puzzle}
        code={LAB_CODE}
        name={LAB_NAME}
      />
      {chrome && (
        <div
          data-part="party-tv-lab"
          className="fixed top-4 right-4 z-50 flex flex-col gap-2 rounded-3 bg-panel p-3 text-ui text-text shadow-md [&_label]:flex [&_label]:items-center [&_label]:gap-2"
        >
          <label>
            Open clues to start
            <Select value={open} onChange={(e) => setOpen(e.target.value)}>
              {OPEN_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {p === "" ? "mid-solve" : p}
                </option>
              ))}
            </Select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={drive}
              onChange={(e) => setDrive(e.target.checked)}
            />
            Room typing
          </label>
          <label>
            <input
              type="checkbox"
              checked={options.openClues}
              onChange={(e) =>
                setOptions((o) => ({ ...o, openClues: e.target.checked }))
              }
            />
            Show open clues
          </label>
          <label>
            <input
              type="checkbox"
              checked={options.joinCode}
              onChange={(e) =>
                setOptions((o) => ({ ...o, joinCode: e.target.checked }))
              }
            />
            Show the join code
          </label>
        </div>
      )}
    </>
  );
}

/** The room seen from a member's phone: the toolbar, whose room door carries the room's TVs and the
 * two switches. Flipping one here is what the room's notice would carry to every TV. */
function PhoneMenu({
  options,
  setOptions,
}: {
  options: ScreenOptions;
  setOptions: (f: (o: ScreenOptions) => ScreenOptions) => void;
}) {
  const members = useMemo(() => endgameFixture("five").members, []);
  return (
    <div className="flex h-dvh flex-col bg-background">
      <GameToolbar
        title={LAB_NAME}
        timer="23:44"
        members={members}
        selfId={members[0]?.userId ?? null}
        shareUrl={buildShareUrl({ code: LAB_CODE })}
        inviteCode={LAB_CODE}
        admin={{
          apiBase: "https://lab.invalid",
          gameId: "lab",
          bearer: { getToken: async () => "lab", refresh: async () => null },
        }}
        tvOptions={{
          value: options,
          set: (patch) => setOptions((o) => ({ ...o, ...patch })),
        }}
        onBack={() => window.location.assign("/")}
      />
    </div>
  );
}
