// The line outside the board (design/solve/FLARE.md F11, F12, F17, F18): who is here and where. The line
// itself is the go (its spoken label "Go to 12 Across"); after going it offers the way back for a few
// seconds. What it shares with the line about an ask is RoomLine.tsx.
import { initialOf } from "@crossy/protocol";
import type { Direction } from "@crossy/engine";
import { Copy } from "@crossy/copy/web";
import { FacePhoto } from "../ui/FacePhoto";
import { identityColor } from "../ui/identityRoster";
import { initialInk } from "../ui/initialInk";
import { callerNames, hereLine, wordName, wordTag } from "./lines";
import { onCalledWord } from "./model";
import type { FlareCaller, FlareShown } from "./model";
import { RoomLine } from "./RoomLine";

/** A caller's picture leaves a rim of their colour, as wide as a round face's (PersonAvatar.tsx). */
const RIM = 2.5;
const PHOTO = {
  inset: RIM,
  width: `calc(100% - ${RIM * 2}px)`,
  height: `calc(100% - ${RIM * 2}px)`,
};

export function FlareLine({
  shown,
  phase,
  isDark,
  reduced,
  cursor,
  onGo,
  onBack,
  onDismiss,
  onFocusLost,
  className,
}: {
  shown: FlareShown;
  phase: "on" | "fading";
  isDark: boolean;
  reduced: boolean;
  /** The viewer's cursor: on the called word already, the line offers no go (F12). */
  cursor: { readonly cell: number; readonly direction: Direction };
  onGo: () => void;
  onBack: () => void;
  onDismiss: () => void;
  onFocusLost?: () => void;
  className?: string;
}) {
  const names = callerNames(shown);
  const goable = shown.went === null && !onCalledWord(shown, cursor);
  const paint = ({ color }: FlareCaller): string =>
    color === null ? "var(--color-sand-9)" : identityColor(color, isDark);
  return (
    <RoomLine
      about="flare"
      phase={phase}
      reduced={reduced}
      who={paint(shown.callers[shown.callers.length - 1]!)}
      go={
        goable
          ? {
              label: Copy.room.flare.goTo({ label: wordName(shown.clue) }),
              run: onGo,
            }
          : null
      }
      back={
        shown.went?.word === undefined
          ? null
          : {
              label: Copy.room.flare.back({ label: wordName(shown.went.word) }),
              run: onBack,
            }
      }
      close={{ label: Copy.room.flare.dismiss, run: onDismiss }}
      onFocusLost={onFocusLost}
      className={className}
    >
      <span className="flex shrink-0 -space-x-1" aria-hidden>
        {shown.callers.map((c, i) => {
          const colour = paint(c);
          return (
            <span
              key={c.userId}
              className="relative flex size-5 items-center justify-center rounded-2 text-caption font-medium ring-2 ring-panel"
              style={{
                background: colour,
                color: initialInk(colour, isDark),
              }}
            >
              {initialOf(names[i] ?? "")}
              <FacePhoto
                avatarUrl={c.avatarUrl}
                className="absolute rounded-xs object-cover"
                style={PHOTO}
              />
            </span>
          );
        })}
      </span>
      <span className="min-w-0 truncate font-semibold text-text">
        {hereLine(shown)}
      </span>
      <span className="shrink-0 text-caption font-bold tabular-nums text-text-subtle">
        {wordTag(shown.clue)}
      </span>
      {/* After going the clue is yours, in the clue bar: the line keeps room for the way back. */}
      {shown.went === null && (
        <span className="min-w-0 shrink-99 truncate text-text-muted">
          {shown.clue.text ?? ""}
        </span>
      )}
    </RoomLine>
  );
}
