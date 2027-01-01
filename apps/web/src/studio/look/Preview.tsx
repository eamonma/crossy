// The puzzle as a room shows it: the board people solve on and then how it ends, by the room's own parts, which are
// given what publishing would give them. The Studio's board has room made for what passes the grid, and a room's
// steps back for it.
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
import { EndingShow } from "../../art/ending/show";
import { StripBoard } from "../../art/ending/StripBoard";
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
  const [plain, setPlain] = useState(false);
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

  /** Each time it plays it is as if the last letter had just landed. */
  const [show, setShow] = useState<EndingShow | null>(null);
  useEffect(() => () => show?.dispose(), [show]);
  const showing = useSyncExternalStore(
    useCallback((tell) => show?.subscribe(tell) ?? NOOP, [show]),
    () => show?.view() ?? null,
  );
  const [solved, setSolved] = useState(false);
  const begin = (): void => {
    const next = new EndingShow({
      ask: () => Promise.resolve(Response.json({ art: [], strip: ending })),
      read: nothing,
      grid: board.puzzle,
    });
    next.want({ plain, reduced: still });
    next.begin(Date.now(), false);
    setSolved(true);
    setShow(next);
  };
  const waits = showing !== null && showing.over === null;
  const again = (): void => {
    setShow(null);
    setSolved(false);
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
  const over = scene.past[0];
  return createPortal(
    <div
      ref={box}
      className="sl-preview ph-no-capture"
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
          style={{
            ["--aspect" as string]: cols / (rows + over),
            ["--over" as string]: `${(over / cols) * 100}%`,
          }}
        >
          <div>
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
            {show !== null && showing?.strip != null && waits && (
              <div
                className="ending"
                data-strip="playing"
                data-held={showing.strip.held || undefined}
                data-shown={showing.shows === "playing" || undefined}
                aria-hidden
              >
                <StripBoard
                  puzzle={board.puzzle}
                  letters={board.letters}
                  show={show}
                  play={showing.strip}
                  playing={showing.shows === "playing"}
                  again={false}
                />
              </div>
            )}
          </div>
        </div>
      </div>
      <footer>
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
