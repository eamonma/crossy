// What became of dropped or chosen files, where there is something to say: which were not added and why,
// and what an added one lost. Each line is a file's name and what is said of the file. One file that was
// added whole is on the board, and needs no words.
import { Cross2Icon } from "@radix-ui/react-icons";
import { CircleAlertIcon, InfoIcon } from "lucide-react";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";

const C = Copy.create.add;

export interface FileLine {
  readonly file: string;
  readonly says: string;
}
export interface Outcome {
  /** How many files were given at once. */
  readonly given: number;
  readonly added: number;
  readonly refused: readonly FileLine[];
  /** Added, but for something Crossy does not keep. */
  readonly without: readonly FileLine[];
}

/** Whether an outcome has to be read, since the board does not show it. */
export const isNews = (one: Outcome): boolean =>
  one.refused.length + one.without.length > 0;

export function FileNews({
  outcome: { given, added, refused, without },
  onClose,
}: {
  outcome: Outcome;
  onClose: () => void;
}) {
  return (
    <div className="ng-news" role={refused.length > 0 ? "alert" : "status"}>
      {given > 1 && (
        <p className="ng-news-head">
          {added === 0
            ? C.noneAdded
            : [
                C.added({ count: added }),
                ...(refused.length > 0
                  ? [C.notAdded({ count: refused.length })]
                  : []),
              ].join(" · ")}
        </p>
      )}
      <span className="ng-news-close">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={C.closeFiles}
          onClick={onClose}
        >
          <Cross2Icon />
        </Button>
      </span>
      {/* A long list scrolls, and the keyboard can scroll it. */}
      <ul tabIndex={refused.length + without.length > 3 ? 0 : undefined}>
        {refused.map((line, i) => (
          <Line key={`r${i}`} line={line} refused />
        ))}
        {without.map((line, i) => (
          <Line key={`w${i}`} line={line} />
        ))}
      </ul>
    </div>
  );
}

function Line({ line, refused }: { line: FileLine; refused?: boolean }) {
  return (
    <li data-refused={refused}>
      {refused === true ? (
        <CircleAlertIcon aria-hidden />
      ) : (
        <InfoIcon aria-hidden />
      )}
      <div>
        {line.file !== "" && <p className="ng-news-file">{line.file}</p>}
        <p>{line.says}</p>
      </div>
    </li>
  );
}
