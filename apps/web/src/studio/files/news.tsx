// What is said of a file before it is opened or made: a line with its sign, and the list of what there is no
// place for.
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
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
  <ul>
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
  <div className="sf-line" data-quiet={quiet}>
    {icon}
    <div>{children}</div>
  </div>
);
