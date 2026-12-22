// The board, or the version chosen from the list in its place. The frame mounts this where it would
// mount the board, and the puzzle's own board stays as it was behind it.
import { useSyncExternalStore } from "react";
import type { ComponentType } from "react";
import type { StudioBoardProps } from "../contracts";
import { VersionBoard } from "./VersionBoard";

const never = (): (() => void) => () => {};

export function withVersions(
  Board: ComponentType<StudioBoardProps>,
): ComponentType<StudioBoardProps> {
  return function BoardOrVersion(props) {
    const versions = props.services.online?.versions;
    const document = useSyncExternalStore(
      versions?.subscribe ?? never,
      () => versions?.read().chosen?.document ?? null,
    );
    return (
      <>
        {document !== null && (
          <VersionBoard
            document={document}
            studio={props.studio}
            services={props.services}
            form={props.form}
            strip={props.strip ?? null}
          />
        )}
        {/* Kept as it is and out of the way, so autofill's drawing and the zoom are not lost. It
            comes second, so whoever looks for the grid on screen finds the one that shows. */}
        <div className="sv-behind" hidden={document !== null}>
          <Board {...props} />
        </div>
      </>
    );
  };
}
