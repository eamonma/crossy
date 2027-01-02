// What is said of a file before it is opened or made: a line with its sign, and the list of what there is no
// place for.
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { cx } from "../../ui/primitives";
import type { ExportNews, OpenLoss } from "@crossy/studio-formats";

type PuzLoss =
  NonNullable<ExportNews["lostInPuz"]> extends ReadonlyMap<infer Loss, number>
    ? Loss
    : never;

const { lost, opening } = Copy.studioFiles;
const LINES = { ...lost, ...opening.lost };

export const LossList = ({
  losses,
}: {
  losses: ReadonlyMap<PuzLoss | OpenLoss, number>;
}) => (
  <ul className="m-0 list-none p-0 text-text-muted">
    {[...losses].map(([what, count]) => {
      const line = LINES[what];
      return (
        <li key={what}>{typeof line === "string" ? line : line({ count })}</li>
      );
    })}
  </ul>
);

export const NewsLine = ({
  icon,
  quiet,
  children,
}: {
  icon: ReactNode;
  quiet?: boolean;
  children: ReactNode;
}) => (
  <div
    className={cx(
      "flex gap-2 text-ui wrap-anywhere",
      quiet === true ? "text-text-muted" : "text-text",
    )}
  >
    <span className="mt-0.5 flex-none text-text-muted *:size-3.5" aria-hidden>
      {icon}
    </span>
    <div className="min-w-0 *:m-0">{children}</div>
  </div>
);
