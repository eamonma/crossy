// The ready-made looks, each a picture of the puzzle at hand in it, and the colors the chosen one comes in.
import { memo, useMemo } from "react";
import { Looks } from "@crossy/studio";
import { Still } from "./board/Still";
import type { View } from "./board/Still";
import { sceneOf } from "./scene";
import type { Board } from "./scene";
import { colorsName, lookName, words } from "./words";

/** A look whose ending is most of it is pictured there, and the part of the plane that says the most. */
const PICTURED: Readonly<
  Record<string, { readonly at: number; readonly up: number }>
> = {
  "window-box": { at: 0.37, up: 0.48 },
};

const Card = memo(function Card({
  look,
  board,
  on,
  focused,
  disabled,
  onPick,
}: {
  look: string;
  board: Board;
  on: boolean;
  /** The one that Tab comes to. */
  focused: boolean;
  disabled: boolean;
  onPick: (look: string) => void;
}) {
  const scene = useMemo(
    () => sceneOf(Looks.dress(undefined, look), board),
    [look, board],
  );
  const { at, up } = PICTURED[look] ?? { at: 0, up: 0 };
  const { cols, rows } = board.puzzle;
  const side = Math.max(cols, rows);
  const view: View = {
    x: (cols - side) / 2,
    y: up > 0 ? -side * up : (rows - side) / 2,
    w: side,
    h: side,
  };
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      tabIndex={focused ? 0 : -1}
      disabled={disabled}
      data-look={look}
      className="sl-card"
      onClick={() => onPick(look)}
    >
      <span className="sl-card-board">
        <Still scene={scene} ms={at * scene.length} view={view} />
      </span>
      <span>{lookName(look)}</span>
    </button>
  );
});

/** Arrow keys go round the choices of a group, as in any set of radio buttons. */
export function byArrows(
  e: React.KeyboardEvent<HTMLElement>,
  pick: (el: HTMLButtonElement) => void,
): void {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (by === undefined) return;
  e.preventDefault();
  e.stopPropagation();
  const all = [
    ...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
  ];
  const from = all.indexOf(document.activeElement as HTMLButtonElement);
  const to = all[(from + by + all.length) % all.length];
  to?.focus();
  if (to !== undefined) pick(to);
}

export const LookCards = memo(function LookCards({
  board,
  chosen,
  disabled,
  onPick,
}: {
  board: Board;
  chosen: string | null;
  disabled: boolean;
  onPick: (look: string) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={words.looks}
      className="sl-cards"
      // A look is put on by a press and not in passing: each is a step to undo.
      onKeyDown={(e) => byArrows(e, () => {})}
    >
      {Looks.LOOK_NAMES.map((look, i) => (
        <Card
          key={look}
          look={look}
          board={board}
          on={look === chosen}
          focused={chosen === null ? i === 0 : look === chosen}
          disabled={disabled}
          onPick={onPick}
        />
      ))}
    </div>
  );
});

/** The sets of colors a drawing comes in. */
export function ColorChoice({
  drawn,
  value,
  onPick,
}: {
  drawn: string;
  /** Null where there are several, or one with no name. */
  value: string | null;
  onPick: (colors: string) => void;
}) {
  const all = Looks.colorNames(drawn);
  if (all.length < 2) return null;
  return (
    <div
      role="radiogroup"
      aria-label={words.colors.label}
      className="sl-chips"
      onKeyDown={(e) => byArrows(e, (el) => el.click())}
    >
      {all.map((name, i) => {
        const { day } = Looks.colorsNamed(drawn, name)!;
        // Two that say the most of it: the river's water and clay, and a flower and its leaf.
        const [a, b] = drawn === "river" ? [day[1], day[4]] : [day[4], day[1]];
        return (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={name === value}
            tabIndex={(value === null ? i === 0 : name === value) ? 0 : -1}
            onClick={() => onPick(name)}
          >
            <b
              aria-hidden
              style={{
                background: `linear-gradient(135deg, ${a} 50%, ${b} 50%)`,
              }}
            />
            {colorsName(name)}
          </button>
        );
      })}
    </div>
  );
}
