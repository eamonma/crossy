// The puzzle as a room shows it: the board people solve on and then how it ends, by the room's own parts, which are
// given what publishing would give them. A room's board steps back for what passes its grid. Here there is room for all
// of it from the start, so the board stays where it is, and the ending begins as the board that is there already.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { Cross2Icon, PlayIcon, TrackNextIcon } from "@radix-ui/react-icons";
import { cutStrip } from "@crossy/boards";
import { Button } from "@/components/ui/button";
import { BoardArtProvider } from "../../art/BoardArt";
import { EndingProvider, useEndingShow } from "../../art/ending/EndingProvider";
import type { EndingShow } from "../../art/ending/show";
import { pastOf } from "../../art/ending/stripPlay";
import { EndingLayer } from "../../art/ending/EndingLayer";
import { usePlainGrid } from "../../art/plainGrid";
import type { Puzzle } from "../../domain/types";
import { CrosswordGrid } from "../../ui/CrosswordGrid";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { useTheme } from "../../ui/useTheme";
import type { Scene } from "./scene";
import { words } from "./words";
import "../../art/ending/ending.css";

const NOBODY = new Map<number, never>();
const NONE: ReadonlyMap<number, string> = new Map();
const NOOP = (): void => {};
/** A look has no picture of anybody's to fetch. */
const nothing = (): Promise<Response> =>
  Promise.resolve(new Response(null, { status: 404 }));

/** One ending as it plays, from the last letter on, as if that had just landed. */
function Ending({
  scene: { board },
  still,
  onShow,
}: {
  scene: Scene;
  still: boolean;
  onShow: (show: EndingShow) => void;
}) {
  const show = useEndingShow()!;
  const begin = useRef({ still, onShow });
  useEffect(() => {
    const { still, onShow } = begin.current;
    const off = show.subscribe(() => {
      const { strip } = show.view();
      // Nothing has to step back, so nothing of it waits for the board to.
      if (strip?.passes === true)
        Object.defineProperty(strip, "passes", { value: false });
    });
    show.want({ plain: false, reduced: still });
    show.begin(Date.now(), false);
    onShow(show);
    return off;
  }, [show]);
  return <EndingLayer puzzle={board.puzzle} letters={board.letters} />;
}

export function Preview({
  scene,
  title,
  onClose,
}: {
  scene: Scene;
  title: string;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const { theme } = useTheme();
  const [night, setNight] = useState(theme === "dark");
  // Somebody who has Plain grid on sees no drawing anywhere, and so none here.
  const own = usePlainGrid();
  const [chosen, setPlain] = useState(false);
  const plain = own || chosen;
  const [still, setStill] = useState(reduced);
  const { art, ending } = useMemo(() => cutStrip(scene.strip), [scene]);
  const { board } = scene;
  const puzzle = useMemo<Puzzle>(
    () => ({ ...board.puzzle, ...(art !== null && !plain && { art }) }),
    [board, art, plain],
  );

  // The page itself is by day or by night, so that every color of it is.
  useEffect(() => {
    const { dataset } = document.documentElement;
    const was = dataset["theme"];
    dataset["theme"] = night ? "dark" : "light";
    return () => {
      if (was === undefined) delete dataset["theme"];
      else dataset["theme"] = was;
    };
  }, [night]);

  /** The ending that plays, and the one before for as long as that takes to go. */
  const [plays, setPlays] = useState<readonly number[]>([]);
  const [show, setShow] = useState<EndingShow | null>(null);
  const waits = useSyncExternalStore(
    useCallback((tell) => show?.subscribe(tell) ?? NOOP, [show]),
    () => show !== null && show.view().over === null,
  );
  const solved = plays.length > 0;
  const begin = (): void =>
    setPlays((all) => [...all, (all.at(-1) ?? 0) + 1].slice(-2));
  const again = (): void => {
    setPlays([]);
    setShow(null);
  };

  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);
  const toggles = [
    [words.preview.night, night, setNight],
    [words.preview.plain, plain, setPlain],
    [words.preview.still, still, setStill],
  ] as const;
  const { cols, rows } = board.puzzle;
  const [top, right, bottom, left] = scene.past;
  const [across, down] = [cols + left + right, rows + top + bottom];
  /** More than a line of what people solve on is outside the grid. */
  const outside = pastOf(
    { ...scene.strip, boards: scene.strip.boards.slice(0, 1) },
    board.puzzle,
  ).some((squares) => squares > 0.5);
  return createPortal(
    <div
      ref={box}
      className="sl-preview ph-no-capture outline-none"
      role="dialog"
      aria-modal
      aria-label={words.preview.title({ title })}
      tabIndex={-1}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          if (waits) show?.skip();
          else onClose();
          return;
        }
        if (e.key !== "Tab") return;
        // Nothing behind it is reached while it is open.
        const all = [...box.current!.querySelectorAll<HTMLElement>("button")];
        const edge = e.shiftKey ? all[0] : all.at(-1);
        if (
          document.activeElement !== edge &&
          document.activeElement !== box.current
        )
          return;
        e.preventDefault();
        (e.shiftKey ? all.at(-1) : all[0])?.focus();
      }}
    >
      <header>
        <div className="sl-chips">
          {toggles.map(([name, on, set]) => (
            <button
              key={name}
              type="button"
              aria-pressed={on}
              disabled={own && name === words.preview.plain}
              onClick={() => {
                again();
                set(!on);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={words.preview.close}
          onClick={onClose}
        >
          <Cross2Icon />
        </Button>
      </header>
      <div className="sl-preview-stage">
        <div
          key={`${night}`}
          className="sl-preview-board"
          style={{ ["--aspect" as string]: across / down }}
        >
          <div
            style={{
              left: `${(left / across) * 100}%`,
              top: `${(top / down) * 100}%`,
              width: `${(cols / across) * 100}%`,
            }}
          >
            <BoardArtProvider puzzle={puzzle} read={nothing}>
              <CrosswordGrid
                puzzle={puzzle}
                fills={solved ? board.letters : NONE}
                selection={null}
                presence={NOBODY}
                flashes={NOBODY}
                onCellClick={NOOP}
                onFlashEnd={NOOP}
              />
            </BoardArtProvider>
            {plays.map((n) => (
              <EndingProvider
                key={n}
                ask={() =>
                  Promise.resolve(Response.json({ art: [], strip: ending }))
                }
                read={nothing}
                grid={board.puzzle}
              >
                <Ending scene={scene} still={still} onShow={setShow} />
              </EndingProvider>
            ))}
          </div>
        </div>
      </div>
      <footer>
        {outside && !plain && (
          // It keeps its place once it is said, so that the board does not move as the ending begins.
          <p className="sl-hint" data-said={solved}>
            {words.preview.outside}
          </p>
        )}
        {ending === null ? (
          <p className="sl-hint">{words.preview.nothing}</p>
        ) : (
          <Button
            variant="secondary"
            size="lg"
            disabled={plain}
            onClick={() => (waits ? show?.skip() : begin())}
          >
            {waits ? <TrackNextIcon /> : <PlayIcon />}
            {waits ? words.preview.skip : words.preview.solve}
          </Button>
        )}
      </footer>
    </div>,
    // Over the bar too, and the app's sidebar beside it.
    document.body,
  );
}
