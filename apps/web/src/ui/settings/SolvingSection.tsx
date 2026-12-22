// Solving (design/settings/UX.md, "Solving"), rendered from the Solving registry
// (solvingRegistry.ts, pinned to vectors/settings/solving.json). The page is its groups, in the
// manifest's order: Within a word, led by the CROSS trace, then Between clues, led by the clue
// hop, then Board, led by the picture of the board making room. Each group is a card: the demo at
// its head, then its settings, a switch (title over the explanation that follows the value) or a
// choice (a segmented control with the selected option's explanation beneath). Every pref is per
// browser and client-local (useNavPrefs) and applies live. No Touch section on web.
//
// Motion: still until touched. At rest each demo is a finished diagram. Changing a setting whose
// registry entry names a demo plays that demo once (about 640 ms per step), then rests; Replay
// replays. Nothing loops. The Board picture is moved by its switch directly, from wherever it is.
// Under prefers-reduced-motion there is no playback and no Replay: the finished diagram is the
// design.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { UpdateIcon } from "@radix-ui/react-icons";
import { useNavPrefs } from "../useNavPrefs";
import { useTheme } from "../useTheme";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { Divider } from "../primitives";
import { Copy } from "@crossy/copy/web";
import { Section, Segmented } from "./layout";
import { ClueHopDiagram } from "./ClueHopDiagram";
import { clueHop } from "./clueHop";
import { MakeRoomDiagram } from "./MakeRoomDiagram";
import { makeRoomFrame, nextMoment } from "./makeRoom";
import { RouteDiagram } from "./RouteDiagram";
import { routeTrace } from "./routeTrace";
import {
  SOLVING_GROUPS,
  copyText,
  settingsIn,
  type ChoiceSetting,
  type SolvingDemo,
  type SolvingGroup,
  type SwitchSetting,
} from "./solvingRegistry";
import { useReducedMotion } from "./useReducedMotion";

const COPY = Copy.settings.solving;
const STEP_MS = 640;

/** One demo's playback: null at rest (the finished diagram), else keystrokes played so far. */
function usePlayback(
  length: number,
  reduced: boolean,
): { at: number | null; play: () => void } {
  const [at, setAt] = useState<number | null>(null);
  const [playId, setPlayId] = useState(0);

  useEffect(() => {
    if (playId === 0 || reduced) return;
    let played = 0;
    setAt(0);
    const timer = window.setInterval(() => {
      played += 1;
      if (played >= length) {
        window.clearInterval(timer);
        setAt(null);
      } else setAt(played);
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [playId, reduced, length]);

  return {
    at: reduced ? null : at,
    play: () => {
      if (!reduced) setPlayId((n) => n + 1);
    },
  };
}

/** The Board picture's Replay: milliseconds in, or null at rest. Changing the switch ends one. */
function useMakeRoomReplay(on: boolean): {
  at: number | null;
  play: () => void;
} {
  const [run, setRun] = useState<{ on: boolean; at: number } | null>(null);
  const at = run !== null && run.on === on ? run.at : null;
  useEffect(() => {
    if (run === null || at === null) return;
    const next = nextMoment(on, at);
    if (next === null) {
      setRun(null);
      return;
    }
    const id = window.setTimeout(() => setRun({ on, at: next }), next - at);
    return () => window.clearTimeout(id);
  }, [run, on, at]);
  // A new run even at the same moment, so a second press starts over.
  return { at, play: () => setRun({ on, at: 0 }) };
}

export function SolvingSection() {
  const { prefs, setSetting } = useNavPrefs();
  const reduced = useReducedMotion();
  const route = useMemo(() => routeTrace(prefs), [prefs]);
  const hop = useMemo(() => clueHop(prefs), [prefs]);
  const routePlay = usePlayback(route.length, reduced);
  const hopPlay = usePlayback(hop.length, reduced);
  const isDark = useTheme().theme === "dark";
  const room = useMakeRoomReplay(prefs.makeRoom);

  const play = (demo: SolvingDemo | null): void => {
    if (demo === "route") routePlay.play();
    if (demo === "clueHop") hopPlay.play();
  };

  const demoOf = (group: SolvingGroup): ReactNode => {
    if (group.demo === "route")
      return (
        <Demo reduced={reduced} onReplay={routePlay.play}>
          <RouteDiagram
            steps={route}
            at={routePlay.at}
            nextLabel={COPY.endOfWord.nextClue}
          />
        </Demo>
      );
    if (group.demo === "clueHop")
      return (
        <Demo reduced={reduced} onReplay={hopPlay.play}>
          <ClueHopDiagram steps={hop} at={hopPlay.at} />
        </Demo>
      );
    if (group.demo === "makeRoom") {
      const frame = makeRoomFrame(prefs.makeRoom, reduced ? null : room.at);
      return (
        <QuietDemo reduced={reduced} onReplay={room.play}>
          <MakeRoomDiagram
            frame={reduced ? { ...frame, leg: null } : frame}
            on={prefs.makeRoom}
            isDark={isDark}
          />
        </QuietDemo>
      );
    }
    return null;
  };

  return (
    <Section id="solving" title={COPY.title} footer={COPY.footer}>
      {SOLVING_GROUPS.map((group, g) => (
        <div
          key={group.id}
          role="group"
          aria-labelledby={`solving-${group.id}-title`}
          className={g === 0 ? "mt-2" : "mt-6"}
        >
          <h3
            id={`solving-${group.id}-title`}
            className="m-0 font-sans text-ui font-medium text-text-muted"
          >
            {copyText(group.title)}
          </h3>
          <div className="mt-2 rounded-5 border border-border px-4 pt-4 sm:px-5">
            {demoOf(group)}
            {settingsIn(group.id).map((entry, i) => (
              <div key={entry.id}>
                {i > 0 && <Divider />}
                {entry.kind === "switch" ? (
                  <SwitchRow
                    entry={entry}
                    on={entry.read(prefs)}
                    onChange={(on) => {
                      setSetting(entry, on);
                      play(entry.replays);
                    }}
                  />
                ) : (
                  <ChoiceRow
                    entry={entry}
                    value={entry.read(prefs)}
                    onChange={(value) => {
                      if (value === entry.read(prefs)) return;
                      setSetting(entry, value);
                      play(entry.replays);
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </Section>
  );
}

/** A demo at the head of its group's card, with Replay unless motion is reduced. */
function Demo({
  reduced,
  onReplay,
  children,
}: {
  reduced: boolean;
  onReplay: () => void;
  children: ReactNode;
}) {
  return (
    <div className="rounded-4 bg-background px-3 py-2 sm:px-4">
      {!reduced && (
        <button
          type="button"
          onClick={onReplay}
          className={cn(REPLAY, "-ml-1 gap-1.5 px-2")}
          style={{ height: "1.75rem" }}
        >
          <UpdateIcon aria-hidden className="size-3" />
          {COPY.replay}
        </button>
      )}
      <div className="flex justify-center">{children}</div>
    </div>
  );
}

const REPLAY =
  "inline-flex items-center rounded-3 text-caption font-medium text-text-muted transition-colors hover:bg-sand-3 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

/** The Board picture at the head of its card. Replay is an icon in the corner, so that the picture
 * keeps its one thing to look at (design/settings/UX.md, "Board"). */
function QuietDemo({
  reduced,
  onReplay,
  children,
}: {
  reduced: boolean;
  onReplay: () => void;
  children: ReactNode;
}) {
  return (
    <div className="relative flex justify-center rounded-4 bg-background px-3 pt-6 pb-4 sm:px-4">
      {!reduced && (
        <div className="absolute top-1 right-1 flex">
          <button
            type="button"
            onClick={onReplay}
            aria-label={COPY.replay}
            className={cn(REPLAY, "hit-target justify-center")}
            style={{ height: "1.75rem", width: "1.75rem" }}
          >
            <UpdateIcon aria-hidden className="size-3" />
          </button>
        </div>
      )}
      {children}
    </div>
  );
}

function SwitchRow({
  entry,
  on,
  onChange,
}: {
  entry: SwitchSetting;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const label = `solving-${entry.id}-label`;
  const explanation = `solving-${entry.id}-explanation`;
  return (
    <div className="flex items-center gap-x-5 py-4">
      <div className="min-w-0 flex-1">
        <div
          id={label}
          className="text-body font-medium text-balance text-text"
        >
          {copyText(entry.copy.title)}
        </div>
        <div id={explanation} className="mt-0.5 text-ui text-text-muted">
          {copyText(on ? entry.copy.on : entry.copy.off)}
        </div>
      </div>
      <Switch
        aria-labelledby={label}
        aria-describedby={explanation}
        checked={on}
        onCheckedChange={onChange}
      />
    </div>
  );
}

function ChoiceRow({
  entry,
  value,
  onChange,
}: {
  entry: ChoiceSetting;
  value: string;
  onChange: (value: string) => void;
}) {
  const label = `solving-${entry.id}-label`;
  const selected = entry.options.find((o) => o.value === value);
  return (
    <div className="py-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div
          id={label}
          className="min-w-[10rem] flex-1 text-body font-medium text-text"
        >
          {copyText(entry.copy.title)}
        </div>
        <div className="ml-auto">
          <Segmented<string>
            ariaLabelledBy={label}
            value={value}
            options={entry.options.map((o) => ({
              value: o.value,
              label: copyText(o.label),
            }))}
            onChange={onChange}
          />
        </div>
      </div>
      {selected?.explanation !== undefined && (
        <p className="mt-2 mb-0 text-ui text-text-muted" aria-live="polite">
          {copyText(selected.explanation)}
        </p>
      )}
    </div>
  );
}
