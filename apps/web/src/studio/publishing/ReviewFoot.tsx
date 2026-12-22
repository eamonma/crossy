// The foot of Errors and warnings, where a puzzle is published: what stops it, one button when nothing
// does, and once it is out, the rooms people solve it in. It is the only place in the Studio that
// publishes, so there is one filled button and it is here.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CopyButton } from "../../ui/CopyButton";
import { relativeTime } from "../../ui/homeData";
import { useStudio } from "../contracts";
import type {
  CannotPublish,
  PanelProps,
  Problem,
  PublishStop,
  PublishingState,
  PuzzleOnline,
  StudioStore,
} from "../contracts";
import { findingsOf, isWrong } from "../panels/findings";
import { printOf } from "./print";
import { viewOf } from "./view";
import type { PublishView } from "./view";
import "./publishing.css";

const words = Copy.studioPublish;

export function ReviewFoot({ studio, services, form }: PanelProps) {
  const { online } = services;
  return online === undefined ? null : (
    <Foot studio={studio} online={online} form={form} />
  );
}

function Foot({
  studio,
  online,
  form,
}: {
  studio: StudioStore;
  online: PuzzleOnline;
  form: PanelProps["form"];
}) {
  const { publishing } = online;
  const state = useSyncExternalStore(publishing.subscribe, publishing.read);
  const hurdle = useSyncExternalStore(online.subscribe, online.hurdle);
  const document = useStudio(studio, (s) => s.document);
  const view = useStudio(studio, (s) => s.view);
  const { errors } = findingsOf(document, view);
  const print = useMemo(() => printOf(document, view), [document, view]);
  const shown = viewOf(state, { errors, print, hurdle });
  const publish = (): void => void publishing.publish(studio.read().document);
  return (
    <div className="sp-foot" data-form={form}>
      {state.stop !== null && shown.stage !== "busy" && (
        <Stopped stop={state.stop} online={online} />
      )}
      <Stage view={shown} state={state} online={online} publish={publish} />
    </div>
  );
}

/** In the words of the list over it: errors, or what is only not finished. */
function InTheWay({ errors }: { errors: readonly Problem[] }) {
  const { fix, finish, fixAndFinish } = words.publish;
  const line = errors.every(isWrong)
    ? fix
    : errors.some(isWrong)
      ? fixAndFinish
      : finish;
  return <p className="sp-line">{line}</p>;
}

function Stage({
  view,
  state,
  online,
  publish,
}: {
  view: PublishView;
  state: PublishingState;
  online: PuzzleOnline;
  publish: () => void;
}) {
  const now = useNow(online);
  switch (view.stage) {
    case "unknown":
      return null;
    case "notReady":
      return <InTheWay errors={view.errors} />;
    case "cannot":
      // The line over it has said the same, about the press that has just come to nothing.
      return state.stop?.why === view.hurdle ? null : (
        <Cannot hurdle={view.hurdle} online={online} />
      );
    case "ready":
      return (
        <>
          <p className="sp-line sp-quiet">{words.publish.ready}</p>
          <Main label={words.publish.action} onClick={publish} />
        </>
      );
    case "busy":
      return <Busy step={view.step} trouble={state.trouble} />;
    case "published":
      return (
        <>
          <Heading>
            {words.published.title({ ago: ago(view.edition.publishedAt, now) })}
          </Heading>
          {(state.room.step === "none" || state.room.step === "open") && (
            <p className="sp-line sp-quiet">
              {state.room.step === "none"
                ? words.published.body
                : words.published.sendLink}
            </p>
          )}
          <Rooms state={state} online={online} main />
          <Withdraw state={state} online={online} />
        </>
      );
    case "changed":
      return (
        <>
          <Heading>{words.published.changed}</Heading>
          <p className="sp-line sp-quiet">
            {words.published.changedBody({
              ago: ago(view.edition.publishedAt, now),
            })}
          </p>
          {view.errors.length > 0 ? (
            <InTheWay errors={view.errors} />
          ) : (
            <Main label={words.published.publishChanges} onClick={publish} />
          )}
          <Rooms state={state} online={online} />
          <Withdraw state={state} online={online} />
        </>
      );
    case "withdrawn":
      return (
        <>
          <Heading>
            {words.published.withdrawn({
              ago: ago(view.edition.withdrawnAt ?? now, now),
            })}
          </Heading>
          <p className="sp-line sp-quiet">{words.published.withdrawnBody}</p>
          {view.errors.length > 0 ? (
            <InTheWay errors={view.errors} />
          ) : (
            <Main label={words.publish.action} onClick={publish} />
          )}
        </>
      );
  }
}

/** The one filled button. */
const Main = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <div className="sp-main">
    <Button size="lg" onClick={onClick}>
      {label}
    </Button>
  </div>
);
const Heading = ({ children }: { children: ReactNode }) => (
  <h3 className="sp-heading">{children}</h3>
);
const ago = (then: number, now: number): string =>
  relativeTime(new Date(then).toISOString(), new Date(now));

/** The time, by the minute: "2 minutes ago" should not stand for an hour. */
function useNow(online: PuzzleOnline): number {
  const [now, setNow] = useState(online.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(online.now()), 30_000);
    return () => clearInterval(timer);
  }, [online]);
  return Math.max(now, online.now());
}

function Busy({
  step,
  trouble,
}: {
  step: "saving" | "sent";
  trouble: PublishingState["trouble"];
}) {
  return (
    <div role="status" className="sp-lines">
      <p className="sp-line sp-strong">
        {step === "saving" ? words.publish.saving : words.publish.sending}
      </p>
      {trouble !== null && (
        <p className="sp-line sp-quiet">
          {trouble === "offline"
            ? words.publish.offline
            : words.publish.signInToFinish}
        </p>
      )}
    </div>
  );
}

function Rooms({
  state: { room },
  online,
  main = false,
}: {
  state: PublishingState;
  online: PuzzleOnline;
  /** Starting one is what comes next. */
  main?: boolean;
}) {
  const start = (): void => void online.publishing.startRoom();
  switch (room.step) {
    case "looking":
      return null;
    case "starting":
      return (
        <p role="status" className="sp-line">
          {words.room.starting}
        </p>
      );
    case "none":
      return main ? (
        <Main label={words.room.start} onClick={start} />
      ) : (
        <Button size="lg" variant="secondary" onClick={start}>
          {words.room.start}
        </Button>
      );
    case "open": {
      const href = online.inviteHref(room.room);
      return (
        <div className="sp-room">
          <Input
            readOnly
            aria-label={words.room.link}
            value={href}
            onFocus={(e) => e.target.select()}
          />
          <CopyButton resolve={() => href} label={words.room.copy} />
          <Button asChild variant="quietLink">
            <a
              href={online.roomHref(room.room)}
              target="_blank"
              rel="noreferrer"
            >
              {words.room.enter}
            </a>
          </Button>
          <Button variant="quietLink" onClick={start}>
            {words.room.another}
          </Button>
        </div>
      );
    }
  }
}

function Withdraw({
  state,
  online,
}: {
  state: PublishingState;
  online: PuzzleOnline;
}) {
  const [asking, setAsking] = useState(false);
  if (state.withdrawing)
    return (
      <p role="status" className="sp-line">
        {words.withdraw.working}
      </p>
    );
  return (
    <>
      <Button variant="quietLink" onClick={() => setAsking(true)}>
        {words.withdraw.action}
      </Button>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{words.withdraw.title}</DialogTitle>
            <DialogDescription>{words.withdraw.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" size="lg" onClick={() => setAsking(false)}>
              {words.withdraw.cancel}
            </Button>
            <Button
              variant="destructive"
              size="lg"
              onClick={() => {
                setAsking(false);
                void online.publishing.withdraw();
              }}
            >
              {words.withdraw.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Why it cannot be published from here, and the way over that when there is one. */
function Cannot({
  hurdle,
  online,
}: {
  hurdle: CannotPublish;
  online: PuzzleOnline;
}) {
  const { cannot } = words;
  const says = (line: string, label?: string, go?: () => void) => (
    <>
      <p className="sp-line">{line}</p>
      {label !== undefined && (
        <Button variant="secondary" size="lg" onClick={go}>
          {label}
        </Button>
      )}
    </>
  );
  switch (hurdle) {
    case "signedOut":
      return (
        <>
          <p className="sp-line">{cannot.signedOut}</p>
          <Button asChild variant="secondary" size="lg">
            <a href={online.signInHref}>{cannot.signIn}</a>
          </Button>
        </>
      );
    case "notAllowed":
      return says(cannot.notAllowed);
    case "here":
    case "gone":
      return says(cannot.here, Copy.studio.account.save, online.saveToAccount);
    case "deleted":
      return says(cannot.deleted, Copy.studio.gone.action, online.restore);
    case "offline":
      return says(cannot.offline);
    case "signIn":
      return says(cannot.signInAgain);
    case "newer":
      return says(cannot.newer, Copy.studio.newer.action, () =>
        window.location.reload(),
      );
    case "refused":
      return says(cannot.refused);
    case "elsewhere":
      return says(
        cannot.elsewhere,
        Copy.studio.elsewhere.action,
        online.editHere,
      );
  }
}

function Stopped({
  stop,
  online,
}: {
  stop: PublishStop;
  online: PuzzleOnline;
}) {
  const { stopped } = words;
  const line = (): string | null => {
    switch (stop.why) {
      case "clash":
        return stopped.clash;
      case "movedOn":
        return stopped.movedOn;
      case "notReady":
        return stopped.notReady;
      case "tooOften":
        return stopped.tooOften;
      case "noRoom":
        return stopped.noRoom;
      default:
        return null;
    }
  };
  const said = line();
  return (
    <div role="alert" className="sp-stopped">
      {said === null ? (
        <Cannot hurdle={toHurdle(stop.why)} online={online} />
      ) : (
        <p className="sp-line">{said}</p>
      )}
    </div>
  );
}
const toHurdle = (why: PublishStop["why"]): CannotPublish =>
  why === "noAccount" ? "signedOut" : (why as CannotPublish);
