// A room or list that won't open (docs/design/brand.md, 2026-12-14: Lost Plinth). One calm card:
// a window onto his cell with no cell beside him, the words under it, then the way on. The same
// card is the whole page where a room won't open (the header the wordmark alone, the legal links
// at the foot) and sits in the signed-in panel where a list won't load. With motion allowed he
// glances about a beat at a time and looks toward the buttons while one is hovered or focused;
// under Reduce Motion he holds one look. Every button is a full 44 px tap target, and the page
// never prints the address that failed.
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { LazyCrosstopher } from "../../crosstopher/LazyCrosstopher";
import { Divider } from "../primitives";
import { Legal, SceneHeader } from "../scene/SceneShell";
import { useReducedMotion } from "../settings/useReducedMotion";
import { lostView, type LostKind } from "./arrivals";
import { useTakeStage } from "./onStage";
import { useLostBeat } from "./useLostBeat";

interface Action {
  label: string;
  onClick: () => void;
}

export function LostPlinth({
  kind,
  title,
  body,
  retry,
  back,
  page,
}: {
  kind: LostKind;
  title: string;
  body?: string | undefined;
  /** Present when the failure may pass: Try again leads. */
  retry?: Action | undefined;
  /** The way out; it leads when there is nothing to retry. */
  back?: Action | undefined;
  /** The whole page, with its own header and foot. Absent, a card in the signed-in panel. */
  page?: { onHome: () => void } | undefined;
}) {
  useTakeStage();
  const reduce = useReducedMotion();
  const beat = useLostBeat(kind, reduce);
  const [intent, setIntent] = useState(false);
  const view = lostView({ kind, beat, intent, reduce });
  const Heading = page ? "h1" : "h2";

  const lean = {
    onMouseEnter: () => setIntent(true),
    onMouseLeave: () => setIntent(false),
    onFocus: () => setIntent(true),
    onBlur: () => setIntent(false),
  };

  const card = (
    <section className="plinth overflow-hidden rounded-5 border border-border-strong bg-panel shadow-md">
      <div className="plinth-window" aria-hidden>
        <LazyCrosstopher
          set="stub"
          lamp={view.lamp}
          expression={view.expression}
          gaze={view.gaze}
          followPointer={view.followPointer}
          align={[0.38, 0.5]}
          className="size-full"
        />
      </div>
      <Divider className="m-0" />
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex flex-col gap-2">
          <Heading
            className={
              page
                ? "plinth-title m-0 text-text"
                : "m-0 font-display text-lead font-medium text-balance text-text"
            }
          >
            {title}
          </Heading>
          {body !== undefined && (
            <p className="arrival-line m-0 text-body text-text-muted">{body}</p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {retry && (
            <Button
              variant="inverse"
              size="lg"
              className="h-11 w-full sm:w-auto"
              onClick={retry.onClick}
              {...lean}
            >
              {retry.label}
            </Button>
          )}
          {back && (
            <Button
              variant={retry ? "secondary" : "inverse"}
              size="lg"
              className="h-11 w-full sm:w-auto"
              onClick={back.onClick}
              {...lean}
            >
              {back.label}
            </Button>
          )}
        </div>
      </div>
    </section>
  );

  if (!page) {
    return (
      <Frame kind={kind} frame="panel">
        <div className="flex justify-center px-4 py-8 md:py-12">{card}</div>
      </Frame>
    );
  }
  return (
    <Frame kind={kind} frame="page">
      <div className="flex min-h-svh flex-col bg-background text-text">
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 sm:px-8">
          <SceneHeader onHome={page.onHome} />
          <main className="enter flex flex-1 flex-col items-center justify-center py-6">
            {card}
          </main>
          <footer className="flex shrink-0 justify-center pb-2">
            <Legal />
          </footer>
        </div>
      </div>
    </Frame>
  );
}

function Frame({
  kind,
  frame,
  children,
}: {
  kind: LostKind;
  frame: "page" | "panel";
  children: ReactNode;
}) {
  return (
    <div data-lost={kind} data-lost-frame={frame}>
      {children}
    </div>
  );
}
