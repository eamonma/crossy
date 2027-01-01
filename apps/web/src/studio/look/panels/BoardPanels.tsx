// What can be changed about the letters of a board, and about the board itself.
import { useId } from "react";
import { CopyIcon, TrashIcon } from "@radix-ui/react-icons";
import { Looks } from "@crossy/studio";
import type { LitLetters, LookValue } from "@crossy/protocol/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { joinList } from "@crossy/studio-desk";
import { lettersDifferences } from "../differences";
import type { Difference } from "../differences";
import type { Scene } from "../scene";
import { boardName, seconds, words } from "../words";
import { Differences } from "./Differences";
import { Panel, Slide } from "./controls";

export function LettersPanel({
  scene,
  k,
  disabled,
  onLit,
  onUndo,
}: {
  scene: Scene;
  k: number;
  disabled: boolean;
  onLit: (lit: LitLetters | null) => void;
  onUndo: (difference: Difference) => void;
}) {
  const id = useId();
  const { look, board } = scene;
  const lit = Looks.litOf(Looks.flatOf(look, k));
  const { missing } =
    lit?.line === undefined
      ? { missing: [] }
      : Looks.spell(lit.line, board.grid);
  const line = lit?.line ?? Looks.litOn(lit, board.grid)?.line ?? "";
  return (
    <Panel head={<h2>{words.letters.name}</h2>}>
      <div className="sl-field">
        <label htmlFor={id}>{words.letters.line}</label>
        <Input
          id={id}
          value={line}
          placeholder={words.letters.example}
          maxLength={Looks.LINE_MAX}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          disabled={disabled}
          aria-invalid={missing.length > 0 && board.filled}
          aria-describedby={`${id}-says`}
          onChange={(e) => {
            const to = e.target.value.replace(/[a-z]/g, (c) => c.toUpperCase());
            onLit(to.trim() === "" ? null : { line: to });
          }}
        />
        <em id={`${id}-says`} role="status">
          {missing.length === 0
            ? ""
            : board.filled
              ? words.letters.missing({
                  letters: joinList(
                    [...new Set(missing)].map((letter) =>
                      words.letters.many({ letter }),
                    ),
                  ),
                })
              : words.letters.notYet}
        </em>
      </div>
      {lit !== null && (
        <Button
          variant="secondary"
          size="lg"
          disabled={disabled}
          onClick={() => onLit(null)}
        >
          {words.letters.putOut}
        </Button>
      )}
      <Differences
        look={look}
        k={k}
        all={lettersDifferences(look, k)}
        disabled={disabled}
        onUndo={onUndo}
      />
    </Panel>
  );
}

export function BoardPanel({
  scene,
  k,
  quiet,
  disabled,
  onSet,
  onHold,
  onCopy,
  onTakeAway,
}: {
  scene: Scene;
  k: number;
  /** Something colors an open square of the board people solve. */
  quiet: boolean;
  disabled: boolean;
  onSet: (property: string, value: LookValue) => void;
  onHold: (ms: number) => void;
  onCopy: () => void;
  onTakeAway: () => void;
}) {
  const id = useId();
  const { look, length } = scene;
  const last = k === look.boards.length - 1;
  const hold = Looks.holdOf(look, k);
  const name = boardName(look, k);
  const room = Looks.hasRoom(look);
  return (
    <Panel
      head={<h2>{name}</h2>}
      {...(k > 0 &&
        !last && {
          actions: (
            <Button
              variant="ghost"
              size="icon"
              disabled={disabled}
              aria-label={words.board.takeAway({ board: name })}
              onClick={onTakeAway}
            >
              <TrashIcon />
            </Button>
          ),
        })}
    >
      {k > 0 && (
        <div className="sl-switch">
          <label htmlFor={id}>{words.board.lights}</label>
          <Switch
            id={id}
            disabled={disabled}
            checked={
              Looks.readOf<number>(Looks.flatOf(look, k), Looks.BOARD, "dark") >
              0.5
            }
            onCheckedChange={(on) => onSet("dark", on ? 1 : 0)}
          />
        </div>
      )}
      {k > 0 && !last && (
        <Slide
          label={words.board.stays}
          value={hold / 1000}
          min={0}
          max={Math.max(
            hold / 1000,
            Math.min(4, (Looks.MOST.ms - length + hold) / 1000),
          )}
          step={0.1}
          say={seconds(hold)}
          disabled={disabled}
          onSlide={(s) => onHold(Math.round(s * 1000))}
        />
      )}
      {k === 0 && quiet && <p className="sl-hint">{words.board.quiet}</p>}
      <Button
        variant="secondary"
        size="lg"
        disabled={disabled || !room}
        onClick={onCopy}
      >
        <CopyIcon />
        {words.board.copy}
      </Button>
      {!room && <p className="sl-hint">{words.board.full}</p>}
    </Panel>
  );
}
