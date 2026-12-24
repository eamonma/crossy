// Band: the remote for the room's replay on web (docs/design/brand-log, 2026-12-15). The room's
// state said in words at the head of the finished room, like a sign over a door. Two fixed lines,
// so nothing below moves as the state changes: what this screen is doing with the room, then who
// moved it last, or, once the person has looked around on their own, the way back. While a member
// has a word up on the TV, the second line says so instead, and a tap opens that word here. The
// Together switch sits on the first line.
//
// It draws a FollowerView and decides nothing: the follower (src/party/follower) owns the state.
// The transport itself is the endgame's own bar; Band only says what that bar now drives.
import { useId } from "react";
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import type { PlaybackWord } from "@crossy/protocol";
import { TvMinimal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { richParts } from "../../ui/richText";
import type { FollowerView, MoverLine, ShownWord } from "../follower/follower";
import "./remote.css";

export interface BandProps {
  readonly view: FollowerView;
  nameOf(userId: string): string | null;
  colorOf(userId: string): string;
  onWatching(on: boolean): void;
  onBack(): void;
  onPlayFromHere(): void;
  /** The member reading the band; null before the welcome names them. */
  readonly selfId: string | null;
  /** The shown-word line's tap: open that word on this screen. */
  onOpenWord(word: PlaybackWord): void;
}

function headline(view: FollowerView): string {
  if (view.mode === "alone") return Copy.remote.state.alone;
  if (view.mode === "out")
    return view.outOfDate ? Copy.remote.state.outOfDate : Copy.remote.state.out;
  if (view.room === null) return Copy.remote.state.waiting;
  return view.room.state === "playing"
    ? Copy.remote.state.playing
    : Copy.remote.state.paused;
}

/** Who moved the room: their dot, then the sentence, the name giving way before the verb. */
function Mover({
  line,
  named,
  nameOf,
  colorOf,
}: {
  line: MoverLine;
  named: number;
  nameOf: BandProps["nameOf"];
  colorOf: BandProps["colorOf"];
}) {
  const name = line.self ? null : (nameOf(line.userId) ?? Copy.common.someone);
  const parts =
    name === null
      ? [{ text: Copy.remote.mover.you({ verb: line.verb }) }]
      : richParts(
          (a: Record<"name", string>) =>
            Copy.remote.mover.them({ verb: line.verb, name: a.name }),
          ["name"],
        );
  return (
    <span
      // A new mover replays the highlight; the same mover's next verb does not.
      key={named}
      className="remote-line flex min-w-0 items-center gap-1.5"
      data-fresh={line.self ? undefined : ""}
    >
      <span
        aria-hidden
        data-part="mover-dot"
        className="size-2 shrink-0 rounded-full"
        style={{ background: colorOf(line.userId) } as CSSProperties}
      />
      <span className="flex min-w-0">
        {parts.map((p, i) =>
          "arg" in p ? (
            <span key={i} className="min-w-0 truncate">
              {name}
            </span>
          ) : (
            <span key={i} className="shrink-0 whitespace-pre">
              {p.text}
            </span>
          ),
        )}
      </span>
    </span>
  );
}

/** The word up on the room's TV, and who put it there: a tap opens it on this screen. */
function Shown({
  shown,
  selfId,
  nameOf,
  colorOf,
  onOpen,
}: {
  shown: ShownWord;
  selfId: string | null;
  nameOf: BandProps["nameOf"];
  colorOf: BandProps["colorOf"];
  onOpen: BandProps["onOpenWord"];
}) {
  const self = shown.by === selfId;
  const label = Copy.solve.clueName({
    number: shown.word.num,
    direction: shown.word.dir,
  });
  const name = self ? null : (nameOf(shown.by) ?? Copy.common.someone);
  const parts =
    name === null
      ? [{ text: Copy.remote.shown.you({ label }) }]
      : richParts(
          (a: Record<"name", string>) =>
            Copy.remote.shown.them({ name: a.name, label }),
          ["name"],
        );
  return (
    <button
      // Each show replays the highlight, as a new mover does.
      key={shown.take}
      type="button"
      data-part="shown-word"
      className="remote-line remote-shown flex min-w-0 cursor-pointer items-center gap-1.5 border-0 bg-transparent text-left text-caption text-text-muted"
      data-fresh={self ? undefined : ""}
      onClick={() => onOpen(shown.word)}
    >
      <TvMinimal
        aria-hidden
        className="size-3.5 shrink-0"
        style={{ color: colorOf(shown.by) } as CSSProperties}
      />
      <span className="flex min-w-0 underline decoration-dashed underline-offset-4">
        {parts.map((p, i) =>
          "arg" in p ? (
            <span key={i} className="min-w-0 truncate">
              {name}
            </span>
          ) : (
            <span key={i} className="shrink-0 whitespace-pre">
              {p.text}
            </span>
          ),
        )}
      </span>
    </button>
  );
}

export function Band({
  view,
  nameOf,
  colorOf,
  onWatching,
  onBack,
  onPlayFromHere,
  selfId,
  onOpenWord,
}: BandProps) {
  const switchId = useId();
  const together = view.mode !== "alone";

  let second;
  if (view.mode === "out")
    second = (
      <div className="flex items-center gap-4">
        {!view.outOfDate && (
          <Button variant="quietLink" onClick={onBack}>
            {Copy.remote.back}
          </Button>
        )}
        <Button variant="quietLink" onClick={onPlayFromHere}>
          {Copy.remote.playFromHere}
        </Button>
      </div>
    );
  else if (view.mode === "alone")
    second = <span className="truncate">{Copy.remote.alone}</span>;
  else if (view.shown !== null)
    second = (
      <Shown
        shown={view.shown}
        selfId={selfId}
        nameOf={nameOf}
        colorOf={colorOf}
        onOpen={onOpenWord}
      />
    );
  else if (view.line === null)
    second = <span className="truncate">{Copy.remote.first}</span>;
  else
    second = (
      <Mover
        line={view.line}
        named={view.named}
        nameOf={nameOf}
        colorOf={colorOf}
      />
    );

  return (
    <section
      aria-label={Copy.remote.name}
      data-part="remote-band"
      data-mode={view.mode}
      className="remote-band flex shrink-0 flex-col gap-0.5 border-b border-dashed border-border-dashed bg-panel px-4 py-2"
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <p
          role="status"
          className="m-0 flex min-w-0 items-center gap-2 text-ui font-semibold text-text"
        >
          <span
            aria-hidden
            className="remote-lamp size-2 shrink-0 rounded-full"
            data-mode={view.mode}
          />
          <span className="truncate">{headline(view)}</span>
        </p>
        <div className="flex shrink-0 items-center gap-1.5 text-caption font-medium text-text-muted">
          <TvMinimal aria-hidden className="size-3.5" />
          <label htmlFor={switchId} className="cursor-pointer">
            {Copy.remote.together}
          </label>
          <Switch
            id={switchId}
            aria-label={Copy.remote.togetherSwitch}
            checked={together}
            onCheckedChange={onWatching}
          />
        </div>
      </div>
      <div
        aria-live="polite"
        className="flex h-6 min-w-0 items-center text-caption text-text-muted"
      >
        {second}
      </div>
    </section>
  );
}
