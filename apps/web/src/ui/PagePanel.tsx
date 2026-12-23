// A page inside the shell: the framed panel beside the sidebar with the sidebar's toggle in its
// corner, and in it a page's one title, its line and its button over what the page lists. The home,
// Puzzles and the Studio's Your puzzles are laid out with these.
import type { ReactNode, RefObject } from "react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cx, Divider, PageTitle } from "./primitives";

export function PageFrame({
  children,
  bleed = false,
}: {
  children?: ReactNode;
  /** The page draws to the panel's own edges, and the sidebar's toggle stands over it. */
  bleed?: boolean;
}) {
  return (
    <div className="h-full min-w-0 p-4 md:p-3 md:pl-0">
      <div className="relative flex h-full flex-col overflow-hidden rounded-3 border border-border bg-panel shadow-sm">
        {/* The sidebar toggle, anchored in the panel's top-left so a collapse never slides it
            out from under the cursor. Desktop only; the phone header owns the sheet trigger. */}
        <div
          className={cx(
            "page-frame-top hidden shrink-0 px-3 pt-2 md:block",
            bleed && "absolute top-0 left-0 z-10",
          )}
        >
          <SidebarTrigger />
        </div>
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

export function PanelShell({
  title,
  subtitle,
  action,
  top,
  page,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  /** Before the title, from edge to edge: what is waiting for an answer. */
  top?: ReactNode;
  /** What scrolls. */
  page?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  return (
    <div ref={page} className="h-full overflow-y-auto pb-4">
      {top}
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 md:pt-2">
        <div className="min-w-0">
          <PageTitle>{title}</PageTitle>
          {subtitle !== undefined && (
            <p className="mt-1 text-ui text-text-muted">{subtitle}</p>
          )}
        </div>
        {action}
      </div>
      <Divider className="mt-3" />
      {children}
    </div>
  );
}
