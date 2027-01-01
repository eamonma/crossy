// What the panels of the Look step share: a slider, a set of choices, and the frame of a panel.
import { useId } from "react";
import type { ReactNode } from "react";
import { Looks } from "@crossy/studio";
import type { Way } from "@crossy/protocol/boards";
import { byArrows } from "../LookCards";
import { sayWay, words } from "../words";

export function Panel({
  head,
  actions,
  children,
}: {
  head: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="sl-panel">
      <header>
        {head}
        {actions !== undefined && <span>{actions}</span>}
      </header>
      <div>{children}</div>
    </div>
  );
}

export function Slide({
  label,
  value,
  min,
  max,
  step,
  say,
  ends,
  disabled,
  onSlide,
  onDone,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  say: string;
  /** Words for the two ends, each a button, in place of a number. */
  ends?: readonly [string, string];
  disabled: boolean;
  onSlide: (value: number) => void;
  /** It was let go. */
  onDone?: () => void;
}) {
  const id = useId();
  const share = ((value - min) / Math.max(1e-6, max - min)) * 100;
  return (
    <div className="sl-field">
      {ends === undefined ? (
        <label htmlFor={id}>
          {label} <i>{say}</i>
        </label>
      ) : (
        <div className="sl-ends">
          {([min, max] as const).map((end, i) => (
            <button
              key={end}
              type="button"
              aria-pressed={value === end}
              disabled={disabled}
              onClick={() => {
                onSlide(end);
                onDone?.();
              }}
            >
              {ends[i]}
            </button>
          ))}
        </div>
      )}
      <input
        id={id}
        type="range"
        className="sl-range"
        aria-label={label}
        aria-valuetext={say}
        {...{ min, max, step, value, disabled }}
        style={{ ["--at" as string]: `${share}%` }}
        onChange={(e) => onSlide(Number(e.target.value))}
        onPointerUp={onDone}
        onKeyUp={onDone}
      />
    </div>
  );
}

/** The ways a change can happen. One way is no choice. */
export function WayChoice({
  change,
  said,
  value,
  disabled,
  onPick,
}: {
  change: Looks.Change;
  /** The change in words. */
  said: string;
  value: Way;
  disabled: boolean;
  onPick: (way: Way) => void;
}) {
  const all = Looks.waysFor(change);
  if (all.length < 2) return null;
  return (
    <div
      role="radiogroup"
      aria-label={words.way.label({ change: said })}
      className="sl-chips"
      onKeyDown={(e) => byArrows(e, (el) => el.click())}
    >
      {all.map((way) => (
        <button
          key={way}
          type="button"
          role="radio"
          aria-checked={way === value}
          tabIndex={way === value ? 0 : -1}
          disabled={disabled}
          onClick={() => onPick(way)}
        >
          {sayWay(way)}
        </button>
      ))}
    </div>
  );
}
