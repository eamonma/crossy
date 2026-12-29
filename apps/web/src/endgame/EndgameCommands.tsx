// The finished room's rows in the command menu (commandRows.tsx), contributed from inside the
// endgame's own providers: LiveApp mounts this at the endgame's head. It subscribes to one word of
// the player, what the play button offers now, so a replay in progress renders and publishes
// nothing until that word changes.
//
// None while the answers are on their way, nor for a person without the keystrokes, whose room has
// no play and opens no word, nor over the titles.
//
// The menu hands focus back to where it was opened from. A button there (the sidebar's entry) would
// keep Space for itself, so after a row that starts or opens something to play, focus goes to the
// room's play button, where Space does what the row's key says.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useCommands } from "../commands/CommandMenuProvider";
import { isMacPlatform } from "../commands/hotkey";
import { useLatest } from "../hooks/useLatest";
import { endgameCommands } from "./commandRows";
import { chooseClue, playOffer } from "./controls";
import type { EndgamePlayer } from "./player";
import { useMaybeEngine } from "./playerContext";
import { useRestingTitles } from "./titles/TitlesSection";
import { useWordFold } from "./wordFold";

export function EndgameCommands({
  heading,
  titlesPlaying,
}: {
  /** The room's name. */
  heading: string;
  /** Whether the titles are playing, or may be about to. */
  titlesPlaying: boolean;
}) {
  const engine = useMaybeEngine();
  return engine === null || titlesPlaying ? null : (
    <Rows heading={heading} engine={engine} />
  );
}

function Rows({ heading, engine }: { heading: string; engine: EndgamePlayer }) {
  const offer = () => playOffer(engine.getSnapshot());
  const play = useSyncExternalStore(engine.subscribe, offer, offer);
  const wordOpen = play === "pauseWord" || play === "resumeWord";
  const offered = useWordFold();
  const fold = wordOpen ? offered : null;
  const folded = fold !== null;
  const titles = useRestingTitles();
  // The word's remote has no clue list, so no control that plays the titles again.
  const again = titles !== null && !folded;
  const now = useLatest({ fold, titles });

  // Counted rather than done in the handler: a word opening draws a new play button, which this
  // effect runs after.
  const [ran, setRan] = useState(0);
  useEffect(() => {
    if (ran > 0) focusPlay();
  }, [ran]);

  const commands = useMemo(() => {
    const { acrossClues, downClues } = engine.room.puzzle;
    return endgameCommands({
      heading,
      mac: isMacPlatform(navigator.userAgent),
      clues: [...acrossClues, ...downClues],
      play,
      folded,
      onClue: (clue) => {
        chooseClue(engine, clue);
        setRan((n) => n + 1);
      },
      onPlay: () => {
        const { fold } = now.current;
        if (fold === null) engine.toggle();
        else fold.play();
        setRan((n) => n + 1);
      },
      onTitles: again ? () => now.current.titles?.play() : null,
    });
  }, [heading, engine, play, folded, again, now]);
  useCommands(commands);
  return null;
}

/** Focus to the room's play button, from a button outside the room that would keep Space. */
function focusPlay(): void {
  const at = document.activeElement;
  if (at === null || at.closest("button, [role=button]") === null) return;
  if (at.closest(".er-room") !== null) return;
  document
    .querySelector<HTMLElement>(".er-room .er-play")
    ?.focus({ preventScroll: true });
}
