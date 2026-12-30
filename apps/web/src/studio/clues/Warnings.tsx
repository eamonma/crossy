// The warnings beside a clue. Each says what is true, can be ignored, and goes to the other entry
// it names.
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { warningId } from "@crossy/clues";
import type { ClueWarning } from "@crossy/clues";
import { useClueDesk } from "./useClueDesk";
import {
  nameOf as entryName,
  warningTarget,
  warningText,
} from "@crossy/studio-desk";

export function Warnings({
  id,
  warnings,
}: {
  id?: string;
  warnings: readonly ClueWarning[];
}) {
  const { entries, act, editable } = useClueDesk();
  const text = Copy.studioClues.warning;
  if (warnings.length === 0) return null;
  return (
    <ul
      id={id}
      aria-label={text.title}
      className="m-0 flex list-none flex-col gap-3 p-0"
    >
      {warnings.map((warning) => {
        const target = warningTarget(warning);
        return (
          <li key={warningId(warning)} className="sc-warning text-ui">
            <span className="sc-state" data-state="warning" aria-hidden />
            <div className="min-w-0">
              <p className="m-0 text-text">{warningText(warning, entries)}</p>
              <p className="m-0 flex flex-wrap gap-x-4">
                {warning.code === "starsMissing" && warning.count > 0 && (
                  <Button
                    variant="quietLink"
                    disabled={!editable}
                    onClick={() => act.setStars(true)}
                  >
                    {Copy.studioClues.stars.add}
                  </Button>
                )}
                {target !== null && (
                  <Button
                    variant="quietLink"
                    onClick={() => act.select(target)}
                  >
                    {text.goTo({ entry: entryName(entries[target]!) })}
                  </Button>
                )}
                <Button
                  variant="quietLink"
                  disabled={!editable}
                  onClick={() => act.ignore(warning)}
                >
                  {text.ignore}
                </Button>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
