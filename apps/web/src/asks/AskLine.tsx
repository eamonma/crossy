// The one quiet line when somebody asks while the reader is in the room (design/solve/ASKING.md A14): who
// asked, about what, and the clue's words. Pressing it goes to the clue; after going it offers the way
// back. Its close dismisses the clue (A26).
import { Copy } from "@crossy/copy/web";
import { identityColor } from "../ui/identityRoster";
import { useTheme } from "../ui/useTheme";
import { RoomLine } from "../flare/RoomLine";
import { SaidOfClue } from "../flare/SaidOfClue";
import type { LineAct } from "../flare/RoomLine";
import { AskFaces } from "./AskFaces";
import type { AskShown } from "./useAskLine";
import type { Clue } from "../domain/types";
import type { Askable } from "./people";
import { wordTag } from "../flare/lines";
import { askedLine, clueName } from "./words";

export function AskLine({
  clue,
  went,
  reduced,
  people,
  names,
  onClue,
  onGo,
  onBack,
  onDismiss,
  onFocusLost,
}: {
  clue: Clue;
  went: AskShown["went"];
  reduced: boolean;
  people: readonly Askable[];
  names: string;
  /** The reader's cursor is on the clue already. */
  onClue: boolean;
  onGo: () => void;
  onBack: () => void;
  onDismiss: () => void;
  onFocusLost: () => void;
}) {
  const isDark = useTheme().theme === "dark";
  const go: LineAct | null =
    went !== null || onClue
      ? null
      : { label: Copy.asking.goTo({ label: clueName(clue) }), run: onGo };
  return (
    <RoomLine
      about="ask"
      phase={went?.phase ?? "on"}
      reduced={reduced}
      who={identityColor(people[0]?.color ?? "", isDark)}
      go={go}
      back={
        went === null || went.word === null
          ? null
          : {
              label: Copy.room.flare.back({ label: clueName(went.word) }),
              run: onBack,
            }
      }
      close={{
        label: Copy.asking.dismiss.clue({ label: clueName(clue) }),
        run: onDismiss,
      }}
      onFocusLost={onFocusLost}
    >
      <AskFaces people={people} px={22} />
      <SaidOfClue
        name={names}
        ways={[
          (args) => askedLine(args.name, clue),
          (args) => Copy.asking.tag({ names: args.name }),
        ]}
        namesClue
        tag={wordTag(clue)}
        clue={went === null ? (clue.text ?? "") : null}
      />
    </RoomLine>
  );
}
