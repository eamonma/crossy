// A version in the grid's place, read only, with what differs from the puzzle outlined. It is the
// Studio's own board over a store of its own that nothing saves. While the grid is the same shape it
// shares the puzzle's cursor, so the panels beside it stay on the square being looked at.
import { useMemo } from "react";
import { createSource } from "../../grid/source";
import { NO_MARKS, StudioBoard } from "../board";
import { useStudio } from "../contracts";
import type {
  StudioBoardProps,
  StudioDocument,
  StudioStore,
} from "../contracts";
import { createStudioStore } from "../store/studioStore";
import { differences } from "./differences";

export function VersionBoard({
  document,
  ...props
}: Pick<StudioBoardProps, "studio" | "services" | "form" | "strip"> & {
  document: StudioDocument;
}) {
  const { studio } = props;
  const puzzle = useStudio(studio, (s) => s.document);
  const version = useMemo((): StudioStore => {
    const { id } = studio.read();
    const store = createStudioStore(
      { id, document, savedAt: 0, editable: false },
      () => 0,
    );
    const { grid } = studio.read().document;
    const alike =
      grid.rows === document.grid.rows && grid.cols === document.grid.cols;
    return alike ? { ...store, session: studio.session } : store;
  }, [studio, document]);
  const marks = useMemo(
    () =>
      createSource({
        ...NO_MARKS,
        changed: differences(document, puzzle).squares,
      }),
    [document, puzzle],
  );
  return <StudioBoard {...props} studio={version} marks={marks} />;
}
