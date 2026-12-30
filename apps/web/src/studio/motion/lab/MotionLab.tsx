// Autofill's animation on runs that really happened: recorded ones, or a live search with the word
// list. The session, the store and the board are the Studio's own; only the filler is played back.
// Dev only (index.html). Its words are for us, so they are not in the catalog.
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSource } from "../../../grid/source";
import { ThemeProvider } from "../../../ui/useTheme";
import { useDesk } from "../../desk/useDesk";
import {
  drawn,
  fakeFill,
  fakePreferences,
  fakeServices,
  fakeStudio,
} from "../../contracts/fakes";
import type { AutofillAnimation, FillPort } from "../../contracts";
import { openFill } from "../../fill";
import { AnimationChoice, AutofillBoard } from "..";
import { HowAutofillWorks } from "../HowAutofillWorks";
import { unpackRun } from "../recorded/format";
import type { PackedRun, RecordedRun } from "../recorded/format";
import buildEleven from "../recorded/buildEleven.json";
import buildFifteen from "../recorded/buildFifteen.json";
import fifteen from "../recorded/fifteen.json";
import small from "../recorded/small.json";
import twentyOne from "../recorded/twentyOne.json";
import { recordedPort } from "./recordedPort";
import "../../../styles.css";
import "../../studio.css";

const params = new URLSearchParams(window.location.search);
if (params.get("theme") === "dark")
  document.documentElement.setAttribute("data-theme", "dark");
const slower = Number(params.get("slower") ?? 1);
const RUNS: Record<string, { title: string; run: RecordedRun }> = {
  buildFifteen: {
    title: "15 by 15, three theme entries",
    run: read(buildFifteen),
  },
  buildEleven: {
    title: "11 by 11, three theme entries",
    run: read(buildEleven),
  },
  fifteen: { title: "15 by 15, letters only", run: read(fifteen) },
  small: { title: "5 by 5, letters only", run: read(small) },
  twentyOne: { title: "21 by 21, letters only", run: read(twentyOne) },
};
function read(packed: unknown): RecordedRun {
  return unpackRun(packed as PackedRun);
}

let live: FillPort | null = null;
const preferences = fakePreferences({
  autofillAnimation: (params.get("show") ?? "letters") as AutofillAnimation,
});
/** Storage that says every puzzle here has had its first search. */
const SEARCHED = {
  getItem: () => '["a-puzzle"]',
  setItem: () => {},
} as unknown as Storage;
const phone = params.has("phone");

function Puzzle({ name, isLive }: { name: string; isLive: boolean }) {
  const { run } = RUNS[name]!;
  const studio = useMemo(() => {
    const made = fakeStudio(
      drawn(run.pattern, { symmetry: "rotational", preset: "american" }),
    );
    for (const answer of run.themeEntries)
      made.run({ type: "addThemeEntry", answer });
    return made;
  }, [run]);
  const device = useMemo(
    () => ({
      services: {
        fill: isLive
          ? (live ??= openFill())
          : recordedPort(run, slower, fakeFill()),
        preferences,
        ownWords: fakeServices().ownWords,
      },
      storage: params.has("later") ? SEARCHED : null,
      now: () => Date.now(),
    }),
    [run, isLive],
  );
  const autofill = useDesk(studio, device).autofill;
  const services = useMemo(
    () => fakeServices({ autofill, preferences }),
    [autofill],
  );
  const state = useSource(autofill.run);
  const begin = () =>
    run.themeEntries.length > 0 ? autofill.build() : autofill.start();
  return (
    <>
      <div className="flex items-center gap-2">
        <Button onClick={begin} id="go">
          Autofill
        </Button>
        <span className="text-ui text-text-muted" id="state">
          {state.status}
          {state.status === "ended" && ` ${state.ending} ${state.placed}`}
        </span>
      </div>
      <div
        className={phone ? "w-full" : "min-h-0 w-full flex-1"}
        style={phone ? { height: 392 } : undefined}
      >
        <AutofillBoard
          studio={studio}
          services={services}
          form={phone ? "phone" : "desktop"}
        />
      </div>
    </>
  );
}

function MotionLab() {
  const [name, setName] = useState(params.get("run") ?? "buildFifteen");
  const [round, setRound] = useState(0);
  const [isLive, setLive] = useState(params.has("live"));
  const [explaining, setExplaining] = useState(params.has("explain"));
  return (
    <main className="flex h-dvh flex-col gap-3 bg-background p-4 text-text">
      <div className="flex flex-wrap gap-2">
        {Object.entries(RUNS).map(([id, { title }]) => (
          <Button
            key={id}
            variant={id === name ? "secondary" : "ghost"}
            onClick={() => setName(id)}
          >
            {title}
          </Button>
        ))}
        <Button variant="outline" onClick={() => setRound(round + 1)}>
          Start over
        </Button>
        <Button variant="outline" onClick={() => setLive(!isLive)}>
          {isLive ? "Live search" : "Recorded"}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AnimationChoice preferences={preferences} />
        <Button variant="outline" onClick={() => setExplaining(true)}>
          How autofill works
        </Button>
      </div>
      <HowAutofillWorks open={explaining} onOpenChange={setExplaining} />
      <Puzzle key={`${name}${round}${isLive}`} name={name} isLive={isLive} />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <TooltipProvider>
        <MotionLab />
      </TooltipProvider>
    </ThemeProvider>
  </StrictMode>,
);
