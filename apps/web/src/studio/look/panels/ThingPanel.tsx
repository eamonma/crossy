// What can be changed about one thing on this board.
import { ArrowDownIcon, ArrowUpIcon, TrashIcon } from "@radix-ui/react-icons";
import { Looks } from "@crossy/studio";
import type {
  Look,
  LookThing,
  LookValue,
  StudioDocument,
} from "@crossy/protocol/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { byArrows, ColorChoice } from "../LookCards";
import { differencesOf } from "../differences";
import type { Difference } from "../differences";
import { paintsFor } from "../paints";
import { drawingName, endsOf, percent, thingName, words } from "../words";
import { Differences } from "./Differences";
import { PatternParts } from "./PatternParts";
import { Panel, Slide } from "./controls";

export function ThingPanel({
  look,
  grid,
  k,
  thing,
  paint,
  part,
  disabled,
  onPaint,
  onLook,
  onSet,
  onName,
  onTakeOff,
  onOrder,
  onUndo,
  onBoth,
}: {
  look: Look;
  grid: StudioDocument["grid"];
  k: number;
  thing: LookThing;
  /** The color a pressed square gets, or null to take one away. */
  paint: string | null;
  /** The part of a pattern that was pressed on the board. */
  part: string | null;
  disabled: boolean;
  onPaint: (color: string | null) => void;
  /** The look with a part of its pattern changed. `gesture` joins the steps of one change. */
  onLook: (look: Look, gesture?: string) => void;
  /** One thing about it on this board. `gesture` joins the steps of one slide. */
  onSet: (property: string, value: LookValue, gesture?: string) => void;
  onName: (name: string) => void;
  onTakeOff: () => void;
  onOrder: (to: number) => void;
  onUndo: (difference: Difference) => void;
  onBoth: () => void;
}) {
  const { id, drawn } = thing;
  const flat = Looks.flatOf(look, k);
  const of = <T extends LookValue>(property: string): T =>
    Looks.readOf<T>(flat, id, property);
  const name = thingName(thing);
  const ends = endsOf(thing);
  const colors = of<string | null>("colors");
  const [shown, strength, state] = [
    of<number>("shown"),
    of<number>("strength"),
    of<number>("state"),
  ];
  const at = look.things.indexOf(thing);
  return (
    <Panel
      head={
        <Input
          aria-label={words.things.name}
          value={thing.name ?? ""}
          placeholder={drawingName(drawn)}
          maxLength={40}
          disabled={disabled}
          onChange={(e) => onName(e.target.value)}
        />
      }
      actions={
        <>
          {look.things.length > 1 && (
            <>
              <Button
                variant="ghost"
                size="icon"
                disabled={disabled || at === look.things.length - 1}
                aria-label={words.things.raise({ name })}
                onClick={() => onOrder(at + 1)}
              >
                <ArrowUpIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={disabled || at === 0}
                aria-label={words.things.lower({ name })}
                onClick={() => onOrder(at - 1)}
              >
                <ArrowDownIcon />
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            size="icon"
            disabled={disabled}
            aria-label={words.things.takeOff({ name })}
            onClick={onTakeOff}
          >
            <TrashIcon />
          </Button>
        </>
      }
    >
      {drawn === Looks.SQUARES && (
        <>
          <p className="sl-hint" id={`${id}-how`}>
            {words.paint.how}
          </p>
          <Paints look={look} k={k} paint={paint} onPaint={onPaint} />
          {k === 0 && <p className="sl-hint">{words.board.quiet}</p>}
        </>
      )}
      {drawn === Looks.PATTERN && (
        <PatternParts
          thing={thing}
          colors={Looks.patternColors(look, k, id)}
          picked={part}
          disabled={disabled}
          onColor={(color, to) =>
            onLook(
              Looks.colorPattern(look, k, thing, color, to),
              `${id} color ${color} ${k}`,
            )
          }
          onName={(part, name) =>
            onLook(Looks.namePart(look, id, part, name), `${id} ${part} name`)
          }
          onTakeOff={(part) => onLook(Looks.takePart(look, id, part))}
        />
      )}
      {Looks.isDrawing(drawn) && (
        <ColorChoice
          drawn={drawn}
          value={
            colors === null
              ? Looks.colorNames(drawn)[0]!
              : Looks.isColors(colors)
                ? null
                : colors
          }
          onPick={(to) => onSet("colors", to)}
        />
      )}
      {ends !== null && (
        <Slide
          label={words.state.label({ low: ends[0], high: ends[1] })}
          ends={ends}
          say={percent(state)}
          value={state}
          min={0}
          max={1}
          step={0.01}
          disabled={disabled}
          onSlide={(to) => onSet("state", to, "state")}
        />
      )}
      {shown < 1 && (
        <Slide
          label={words.things.showing}
          value={shown}
          min={0.01}
          max={1}
          step={0.01}
          say={percent(shown)}
          disabled={disabled}
          onSlide={(to) => onSet("shown", to, "shown")}
        />
      )}
      <Slide
        label={words.things.strength}
        value={strength}
        min={0.05}
        max={1}
        step={0.05}
        say={percent(strength)}
        disabled={disabled}
        onSlide={(to) => onSet("strength", to, "strength")}
      />
      <Differences
        look={look}
        k={k}
        all={differencesOf(look, k, thing, grid)}
        disabled={disabled}
        onUndo={onUndo}
        onBoth={onBoth}
      />
    </Panel>
  );
}

function Paints({
  look,
  k,
  paint,
  onPaint,
}: {
  look: Look;
  k: number;
  paint: string | null;
  onPaint: (color: string | null) => void;
}) {
  const own = paintsFor(look, k);
  const isOwn = own.some(({ color }) => color === paint);
  return (
    <div
      className="sl-paints"
      role="radiogroup"
      aria-label={words.paint.label}
      onKeyDown={(e) => byArrows(e, (el) => el.click())}
    >
      {own.map(({ color, name }, i) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={paint === color}
          aria-label={name}
          tabIndex={(isOwn ? paint === color : i === 0) ? 0 : -1}
          style={{ background: color }}
          onClick={() => onPaint(color)}
        />
      ))}
      <label
        className="sl-any focus-host"
        data-on={(paint !== null && !isOwn) || undefined}
        style={paint !== null && !isOwn ? { background: paint } : undefined}
      >
        <input
          type="color"
          aria-label={words.paint.any}
          value={paint ?? own[0]!.color}
          onChange={(e) => onPaint(e.target.value)}
        />
      </label>
      <button
        type="button"
        role="radio"
        className="sl-eraser"
        aria-checked={paint === null}
        aria-label={words.paint.erase}
        tabIndex={paint === null ? 0 : -1}
        onClick={() => onPaint(null)}
      />
    </div>
  );
}
