// How one board becomes the next: how long all of it takes, and when and how each part of it happens.
import { useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import {
  ChevronDownIcon,
  PlayIcon,
  PlusIcon,
  StopIcon,
} from "@radix-ui/react-icons";
import type { Part, Way } from "@crossy/protocol/boards";
import { Looks } from "@crossy/studio";
import { Button } from "@/components/ui/button";
import type { Scene } from "../scene";
import { sayChange, seconds, stepName, words } from "../words";
import { Panel, Slide, WayChoice } from "./controls";

export function StepPanel({
  scene,
  k,
  playing,
  disabled,
  onPlay,
  onTime,
  onWhen,
  onWay,
  onUsual,
  onAdd,
  onDone,
}: {
  scene: Scene;
  k: number;
  playing: boolean;
  disabled: boolean;
  onPlay: () => void;
  onTime: (ms: number) => void;
  onWhen: (of: string, when: Part, gesture: string) => void;
  onWay: (of: string, way: Way) => void;
  onUsual: () => void;
  onAdd: () => void;
  /** Something was let go, and can be seen. */
  onDone: () => void;
}) {
  const { look, board, length } = scene;
  const { grid } = board;
  const changes = Looks.changesTo(look, k, grid);
  const spans = Looks.spansOf(look, k, grid);
  const long = Looks.timeOf(look, k, grid);
  /** The change whose way and times are open. */
  const [open, setOpen] = useState<string | null>(null);
  const wayChoice = (change: Looks.Change) => (
    <WayChoice
      change={change}
      said={sayChange(look, k, change)}
      value={Looks.wayOf(look, k, change)}
      disabled={disabled}
      onPick={(way) => {
        onWay(change.of, way);
        onDone();
      }}
    />
  );
  const name = stepName(look, k);
  const [only] = changes;
  return (
    <Panel head={<h2>{name}</h2>}>
      {only === undefined ? (
        <p className="sl-hint">{words.board.same}</p>
      ) : (
        <>
          <Button variant="secondary" size="lg" onClick={onPlay}>
            {playing ? <StopIcon /> : <PlayIcon />}
            {playing ? words.play.stop : words.play.one({ step: name })}
          </Button>
          <Slide
            label={words.time.label}
            value={long / 1000}
            min={0.2}
            max={Math.max(long, Looks.MOST.ms - (length - long)) / 1000}
            step={0.1}
            say={seconds(long)}
            disabled={disabled}
            onSlide={(s) => onTime(Math.round(s * 1000))}
            onDone={onDone}
          />
          {changes.length === 1 ? (
            wayChoice(only)
          ) : (
            <ul className="sl-each">
              {[...changes]
                .sort((a, b) => spans[a.of]![0] - spans[b.of]![0])
                .map((change) => {
                  const said = sayChange(look, k, change);
                  const span = spans[change.of]!;
                  const mine = open === change.of;
                  return (
                    <li key={change.of} data-open={mine || undefined}>
                      <button
                        type="button"
                        aria-expanded={mine}
                        onClick={() => setOpen(mine ? null : change.of)}
                      >
                        <span>{said}</span>
                        <ChevronDownIcon aria-hidden />
                        {!mine && (
                          <i aria-hidden>
                            <b
                              style={{
                                left: `${span[0] * 100}%`,
                                width: `${(span[1] - span[0]) * 100}%`,
                              }}
                            />
                          </i>
                        )}
                      </button>
                      {mine && (
                        <div>
                          <Span
                            said={said}
                            ms={long}
                            span={span}
                            disabled={disabled}
                            onSpan={(to, gesture) =>
                              onWhen(change.of, to, gesture)
                            }
                            onDone={onDone}
                          />
                          <p>
                            <span>
                              {words.time.begins({
                                time: seconds(span[0] * long),
                              })}
                            </span>
                            <span>
                              {words.time.ends({
                                time: seconds(span[1] * long),
                              })}
                            </span>
                          </p>
                          {wayChoice(change)}
                        </div>
                      )}
                    </li>
                  );
                })}
            </ul>
          )}
          {Looks.isTimed(look, k) && (
            <Button
              variant="quietLink"
              disabled={disabled}
              onClick={() => {
                onUsual();
                onDone();
              }}
            >
              {words.time.usual}
            </Button>
          )}
          <Button
            variant="secondary"
            size="lg"
            disabled={disabled || !Looks.hasRoom(look)}
            onClick={onAdd}
          >
            <PlusIcon />
            {words.board.add}
          </Button>
          {!Looks.hasRoom(look) && (
            <p className="sl-hint">{words.board.full}</p>
          )}
        </>
      )}
    </Panel>
  );
}

/** The whole of a bar, or one of its ends. */
type End = 0 | 1 | null;
/** When one change begins and ends: a bar, dragged whole or by either end. */
function Span({
  said,
  ms,
  span,
  disabled,
  onSpan,
  onDone,
}: {
  said: string;
  ms: number;
  span: Part;
  disabled: boolean;
  onSpan: (span: Part, gesture: string) => void;
  onDone: () => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const held = useRef<{
    readonly x: number;
    readonly span: Part;
    readonly end: End;
    readonly gesture: string;
  } | null>(null);
  const [from, to] = span;
  /** Never so short that nobody sees what happens. */
  const least = Math.min(1, 200 / ms);
  const moved = (end: End, [a, b]: Part, by: number): Part => {
    const short = (v: number): number => Math.round(v * 1e4) / 1e4;
    if (end === 0) return [short(Math.max(0, Math.min(b - least, a + by))), b];
    if (end === 1) return [a, short(Math.min(1, Math.max(a + least, b + by)))];
    const d = Math.max(-a, Math.min(1 - b, by));
    return [short(a + d), short(b + d)];
  };
  const start = (end: End) => (e: PointerEvent<HTMLElement>) => {
    if (disabled || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = { x: e.clientX, span, end, gesture: `${e.timeStamp}` };
  };
  const events = {
    onPointerMove: (e: PointerEvent): void => {
      const h = held.current;
      if (h === null) return;
      const by = (e.clientX - h.x) / bar.current!.clientWidth;
      onSpan(moved(h.end, h.span, by), h.gesture);
    },
    onPointerUp: (): void => {
      if (held.current === null) return;
      held.current = null;
      onDone();
    },
    onPointerCancel: (): void => void (held.current = null),
  };
  const key = (end: End) => (e: KeyboardEvent) => {
    const by = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key];
    if (by === undefined || disabled) return;
    e.preventDefault();
    e.stopPropagation();
    onSpan(moved(end, span, by), "keys");
  };
  const slider = (label: string, value: number, text: string) => ({
    tabIndex: 0,
    role: "slider",
    "aria-label": label,
    "aria-valuemin": 0,
    "aria-valuemax": ms / 1000,
    "aria-valuenow": Math.round(value * ms) / 1000,
    "aria-valuetext": text,
    "aria-disabled": disabled || undefined,
  });
  return (
    <div ref={bar} className="sl-span">
      <div
        style={{ left: `${from * 100}%`, width: `${(to - from) * 100}%` }}
        {...slider(
          words.time.span({ change: said }),
          from,
          words.time.between({
            from: seconds(from * ms),
            to: seconds(to * ms),
          }),
        )}
        onPointerDown={start(null)}
        onKeyDown={key(null)}
        {...events}
      />
      {([0, 1] as const).map((end) => (
        <span
          key={end}
          data-end={end}
          style={{ left: `${(end === 0 ? from : to) * 100}%` }}
          {...slider(
            (end === 0 ? words.time.from : words.time.to)({ change: said }),
            end === 0 ? from : to,
            seconds((end === 0 ? from : to) * ms),
          )}
          onPointerDown={start(end)}
          onKeyDown={key(end)}
          {...events}
        />
      ))}
    </div>
  );
}
