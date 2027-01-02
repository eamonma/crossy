// The parts of a pattern, the top one first: what each is called, its colors on this board, and a button that takes
// the part off. Pressing the board says which part is there, and its row is marked.
import { useEffect, useRef } from "react";
import { TrashIcon } from "@radix-ui/react-icons";
import { Looks } from "@crossy/studio";
import type { LookThing } from "@crossy/protocol/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { partName, words } from "../words";

/** What is picked where no part is: the ground of the black squares. No part has this id, since it is not one. */
export const BACKGROUND = "background ";

export function PatternParts({
  thing: { pattern },
  colors,
  picked,
  disabled,
  onColor,
  onName,
  onTakeOff,
}: {
  thing: LookThing;
  /** Those of this board, by number. */
  colors: readonly string[];
  /** The part that was pressed on the board, or `BACKGROUND`. */
  picked: string | null;
  disabled: boolean;
  onColor: (color: number, to: string) => void;
  onName: (part: string, name: string) => void;
  onTakeOff: (part: string) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView?.({ block: "nearest" });
  }, [picked]);
  if (pattern === undefined) return null;
  const swatch = (color: number, label: string) => {
    const value = colors[color];
    // A number that the puzzle has no color for is not drawn, so there is none to change.
    if (value === undefined) return null;
    return (
      <Swatch
        key={color}
        label={label}
        value={value}
        disabled={disabled}
        onPick={(to) => onColor(color, to)}
      />
    );
  };
  return (
    <section aria-label={words.parts.label}>
      <h2>{words.parts.label}</h2>
      <ul ref={list} className="m-0 grid list-none gap-1 p-0">
        {pattern.parts
          .map((part, i) => ({ part, name: partName(part, i) }))
          .reverse()
          .map(({ part, name }) => {
            const own = Looks.colorsOf(part);
            return (
              <Row
                key={part.id}
                id={part.id}
                picked={picked}
                end={
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={disabled}
                    aria-label={words.things.takeOff({ name })}
                    onClick={() => onTakeOff(part.id)}
                  >
                    <TrashIcon />
                  </Button>
                }
              >
                <Input
                  aria-label={words.parts.name({ part: name })}
                  variant="quiet"
                  className="flex-1"
                  value={part.name ?? ""}
                  placeholder={name}
                  maxLength={40}
                  disabled={disabled}
                  onChange={(e) => onName(part.id, e.target.value)}
                />
                {own.map((color, i) =>
                  swatch(
                    color,
                    own.length === 1
                      ? words.parts.color({ part: name })
                      : words.parts.colorOf({ part: name, number: i + 1 }),
                  ),
                )}
              </Row>
            );
          })}
        {pattern.over === undefined && (
          <Row id={BACKGROUND} picked={picked}>
            <span className="flex-1 px-2 text-ui">
              {words.parts.background}
            </span>
            {swatch(0, words.parts.color({ part: words.parts.background }))}
          </Row>
        )}
      </ul>
    </section>
  );
}

function Row({
  id,
  picked,
  end,
  children,
}: {
  id: string;
  picked: string | null;
  /** What can be done with the part. Its place is kept where there is nothing, so that the colors line up. */
  end?: React.ReactNode;
  children: React.ReactNode;
}) {
  const isPicked = id === picked;
  return (
    <li
      data-part={id}
      aria-current={isPicked || undefined}
      className={cn(
        "flex min-h-7 items-center gap-2 rounded-3",
        isPicked && "bg-fill-quiet",
      )}
    >
      {children}
      <span className="grid w-6 shrink-0 place-items-center">{end}</span>
    </li>
  );
}

/** One color, and the browser's own picker under it. */
function Swatch({
  label,
  value,
  disabled,
  onPick,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onPick: (to: string) => void;
}) {
  return (
    <label
      className="focus-host relative size-5 shrink-0 rounded-2 border border-border-strong"
      style={{ background: value }}
    >
      <input
        type="color"
        aria-label={label}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        value={value}
        disabled={disabled}
        onChange={(e) => onPick(e.target.value)}
      />
    </label>
  );
}
