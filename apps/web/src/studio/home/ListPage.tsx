// The Studio's first page, in the app's own frame: the puzzles laid out as Puzzles is, or the start of
// one, which draws the whole of the panel.
import type { ReactNode } from "react";
import { PageFrame, PanelShell } from "../../ui/PagePanel";
import type { KeptFocus } from "../useKeptFocus";

export function ListPage({
  title,
  line,
  action,
  kept,
  children,
}: {
  /** Null: the page has a title of its own. */
  title: string | null;
  /** Under the title, when where the puzzles are saved is not what a person would expect. */
  line: string | null;
  action: ReactNode;
  kept: KeptFocus<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <PageFrame>
      <div className="st-home-in-app outline-none" {...kept}>
        {title === null ? (
          children
        ) : (
          <PanelShell
            title={title}
            {...(line !== null && { subtitle: line })}
            action={action}
          >
            {children}
          </PanelShell>
        )}
      </div>
    </PageFrame>
  );
}
