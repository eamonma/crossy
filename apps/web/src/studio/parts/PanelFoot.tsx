// What sits at the foot of a panel: what there is to know in a line of its own, then the buttons in a row.
import type { ReactNode } from "react";

export const PanelFoot = ({
  says = null,
  children,
}: {
  says?: string | null;
  children: ReactNode;
}) => (
  <div className="sw-foot flex flex-none flex-col gap-2 border-t border-border bg-panel px-4 py-3">
    {says !== null && (
      <p className="m-0 text-caption text-text-muted">{says}</p>
    )}
    <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
  </div>
);
