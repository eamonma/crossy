// The page the list of puzzles is on: a page of the app like Puzzles.
import type { ReactNode } from "react";
import { PageFrame, PanelShell } from "../../ui/PagePanel";

export function ListPage({
  title,
  line,
  action,
  children,
}: {
  title: string;
  /** Under the title, when where the puzzles are saved is not what a person would expect. */
  line: string | null;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <PageFrame>
      <div className="st-home-in-app">
        <PanelShell
          title={title}
          {...(line !== null && { subtitle: line })}
          action={action}
        >
          <div className="px-4 pt-4">{children}</div>
        </PanelShell>
      </div>
    </PageFrame>
  );
}
