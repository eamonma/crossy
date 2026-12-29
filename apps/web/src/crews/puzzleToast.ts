// What is said of a puzzle that joined a crew by a press that led away from the finish: choosing the next
// one, or making a crew. No puzzle joins without a line on the screen (PROTOCOL.md section 12d).
import type { RoomCrew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { toast } from "@/components/ui/sonner";
import type { CrewsApi } from "./api";
import { sayJoined } from "./puzzleWords";

/** One line for all that is said of it, so Undo gives way to what became of it. */
export const PUZZLE_TOAST = "crew-puzzle";
const UNDO_MS = 8_000;

export function toastJoined({
  api,
  crew,
  gameId,
  puzzle,
  you,
  onUndone,
}: {
  api: Pick<CrewsApi, "removePuzzle">;
  crew: RoomCrew;
  gameId: string;
  puzzle: string;
  you: string;
  onUndone: () => void;
}): void {
  const undo = async (): Promise<void> => {
    const answer = await api.removePuzzle(crew.crewId, gameId);
    if (answer.ok) onUndone();
    toast({
      id: PUZZLE_TOAST,
      tone: answer.ok ? "neutral" : "error",
      message: answer.ok
        ? Copy.crews.said.puzzleRemoved({ puzzle })
        : Copy.crews.error.removePuzzle({ puzzle }),
    });
  };
  toast({
    id: PUZZLE_TOAST,
    tone: "success",
    message: sayJoined(puzzle, crew, you),
    duration: UNDO_MS,
    ...(crew.canRemovePuzzle && {
      action: { label: Copy.crews.said.undo, onPress: () => void undo() },
    }),
  });
}
