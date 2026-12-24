// The page the list of puzzles is on: a page of the app like Puzzles, or one of its own with the way
// home at its top.
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { homeHref } from "../../nav";
import type { Navigate } from "../../nav";
import { PageFrame, PanelShell } from "../../ui/PagePanel";
import { Divider, Logo, PageTitle } from "../../ui/primitives";
import { useInShell } from "../inShell";

export function ListPage({
  title,
  line,
  action,
  params,
  navigate,
  children,
}: {
  title: string;
  /** Under the title, when where the puzzles are saved is not what a person would expect. */
  line: string | null;
  action: ReactNode;
  params: URLSearchParams;
  navigate: Navigate;
  children: ReactNode;
}) {
  if (useInShell())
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
  return (
    <main className="st-home">
      <a
        href={homeHref(params)}
        className="st-home-link"
        aria-label={Copy.studio.list.home}
        onClick={(e) => {
          // A new tab or window is the browser's to open.
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          navigate(homeHref(params));
        }}
      >
        <Logo size={24} />
      </a>
      <header className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>{title}</PageTitle>
          {line !== null && (
            <p className="mt-1 mb-0 text-ui text-text-muted">{line}</p>
          )}
        </div>
        {action}
      </header>
      <Divider className="mt-4 mb-5" />
      {children}
    </main>
  );
}
