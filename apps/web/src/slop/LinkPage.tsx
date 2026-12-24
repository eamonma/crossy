// The page behind a waiting room's link (`/slop/{token}`), for whoever is not in the room yet: who asked,
// who is there, and the way in for someone signed in, a guest, or neither. Signing in comes back here and
// joins nothing by itself. The address is a secret: it is never shown, and the adapter keeps it from
// analytics (analytics/posthogAdapter.ts).
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { JoinedSlop, SlopLinkView } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AppConfig } from "../config/config";
import { crewsApi } from "../crews/api";
import type { Identity } from "../identity";
import type { Bearer } from "../net/authedFetch";
import { isAppleMobile } from "../lib/platform";
import { SIGN_IN_CTA, SignInButtons } from "../ui/AuthBar";
import { QUIET_LINK } from "../ui/ContinueAnotherWay";
import { ErrorLine } from "../ui/ErrorLine";
import { joinList } from "../ui/listJoin";
import { SceneControls, SceneIntro, SceneLayout } from "../ui/scene/SceneShell";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { readSlopByLink } from "./api";
import type { SlopApi, WhyNot } from "./api";
import { Mascot } from "./Mascot";
import type { Pose } from "./poses";
import { sayWhyNot, typeset } from "./say";

const L = Copy.slop.link;

type LinkState =
  | { readonly at: "loading" }
  | { readonly at: "open"; readonly link: SlopLinkView }
  | { readonly at: "notFound" }
  /** Removed from the room. Known only once they press Join. */
  | { readonly at: "denied" }
  | { readonly at: "failed"; readonly why: WhyNot };

/** The most names said before the rest are counted. */
const NAMES_SAID = 5;

function sayNames(people: SlopLinkView["people"]): string {
  const names = people.map((name) => name ?? Copy.common.someone);
  return joinList(
    names.length > NAMES_SAID
      ? [
          ...names.slice(0, NAMES_SAID - 1),
          Copy.crews.more({ count: names.length - NAMES_SAID + 1 }),
        ]
      : names,
  );
}

function sayAsked({ host, words }: SlopLinkView): string {
  const name = host ?? Copy.common.someone;
  return words === null
    ? L.asked({ name })
    : L.askedAbout({ name, words: typeset(words) });
}

export function LinkPage({
  token,
  api,
  apiBase,
  bearer,
  identity,
  config,
  onWait,
  onGame,
  onHome,
}: {
  token: string;
  api: SlopApi;
  apiBase: string;
  bearer: Bearer;
  identity: Identity;
  config: AppConfig;
  /** Into the waiting room. */
  onWait: (roomId: string) => void;
  onGame: (gameId: string) => void;
  onHome: () => void;
}) {
  const [session, setSession] = useState(() => identity.getSession());
  useEffect(() => identity.onChange(setSession), [identity]);
  const [state, setState] = useState<LinkState>({ at: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [joining, setJoining] = useState(false);
  const [refused, setRefused] = useState<WhyNot | null>(null);

  const read = useCallback(async (): Promise<LinkState> => {
    const answer = await readSlopByLink(apiBase, token);
    if (answer.ok) return { at: "open", link: answer.value };
    return answer.why === "SLOP_LINK_NOT_FOUND"
      ? { at: "notFound" }
      : { at: "failed", why: answer };
  }, [apiBase, token]);
  useEffect(() => {
    let live = true;
    void read().then((next) => live && setState(next));
    return () => {
      live = false;
    };
  }, [read, attempt]);

  const enter = (joined: JoinedSlop): void =>
    "gameId" in joined ? onGame(joined.gameId) : onWait(joined.waitingRoomId);

  /** One press, whatever the room has become since the page was read. */
  async function join(): Promise<void> {
    setJoining(true);
    setRefused(null);
    const why = await tryJoin();
    setJoining(false);
    if (why === null) return;
    if (why.why === "DENIED") setState({ at: "denied" });
    else setRefused(why);
  }
  async function tryJoin(): Promise<WhyNot | null> {
    const answer = await api.join(token);
    if (answer.ok) {
      enter(answer.value);
      return null;
    }
    if (answer.why !== "SLOP_OVER") return answer;
    // They have no seat in the finished room, which would show them the answers. A room of their own
    // does not (INV-6). It takes a press that said so, or the page says what became of the puzzle.
    const { puzzleId } = answer.body;
    if (
      puzzleId === undefined ||
      state.at !== "open" ||
      state.link.state !== "solved"
    ) {
      setState(await read());
      return null;
    }
    const started = await crewsApi(apiBase, bearer).start({ puzzleId });
    if (started.ok) {
      onGame(started.value.gameId);
      return null;
    }
    return { why: started.why === "offline" ? "offline" : "unknown" };
  }

  const nothing = (
    pose: Pose,
    title: string,
    body: string,
    action?: ReactNode,
  ) => (
    <SceneLayout scene="slop" onHome={onHome} picture={<Picture pose={pose} />}>
      <SceneIntro hero={false} title={title} body={body} />
      <SceneControls>
        {action}
        <Button
          variant={action === undefined ? "inverse" : "secondary"}
          size="lg"
          className={SIGN_IN_CTA}
          onClick={onHome}
        >
          {L.home}
        </Button>
      </SceneControls>
    </SceneLayout>
  );
  switch (state.at) {
    case "loading":
      return (
        <SceneLayout
          scene="slop"
          onHome={onHome}
          picture={<Picture pose="lean" />}
        >
          <div role="status" aria-busy aria-label={L.loading} />
        </SceneLayout>
      );
    case "notFound":
      return nothing("back", L.notFound.title, L.notFound.body);
    case "denied":
      return nothing("back", L.denied.title, L.denied.body);
    case "failed":
      return nothing(
        "flat",
        L.failed,
        sayWhyNot(state.why),
        <Button
          variant="inverse"
          size="lg"
          className={SIGN_IN_CTA}
          onClick={() => setAttempt((n) => n + 1)}
        >
          {Copy.slop.wait.retry}
        </Button>,
      );
    case "open":
  }

  const { link } = state;
  if (link.state === "neverMade")
    return nothing("stuck", L.neverMade.title, L.neverMade.body);
  if (link.state === "closed")
    return nothing("flat", typeset(link.title ?? L.neverMade.title), L.closed);

  const { waiting, solving, solved } = L;
  const [says, signIn, press, pose] = {
    waiting: [waiting, L.signInWait, L.join, "lean"],
    on: [solving, L.signInSolve, L.joinPuzzle, "lean"],
    solved: [solved, L.signInPlay, L.play, "bow"],
  }[link.state] as [typeof waiting, string, string, Pose];
  const over = link.state === "solved";
  // Watching is for guests, and a room of one's own is not.
  const guest = session?.isAnonymous === true;
  const canPress = session !== null && !(guest && over);
  return (
    <SceneLayout scene="slop" onHome={onHome} picture={<Picture pose={pose} />}>
      <div className="ph-no-capture">
        <SceneIntro
          title={link.title === null ? L.making : typeset(link.title)}
          body={sayAsked(link)}
        />
      </div>
      <div className="slop-company">
        <p className="ph-no-capture">
          {says({ names: sayNames(link.people), count: link.people.length })}
        </p>
      </div>
      <SceneControls>
        {canPress ? (
          <>
            <Button
              size="lg"
              className={SIGN_IN_CTA}
              disabled={joining}
              onClick={() => void join()}
            >
              {press}
            </Button>
            {refused !== null && (
              <ErrorLine role="alert">{sayWhyNot(refused)}</ErrorLine>
            )}
          </>
        ) : (
          <>
            <p className="m-0 text-ui text-pretty text-text">{signIn}</p>
            <SignInButtons
              identity={identity}
              config={config}
              allowGuest={!over}
              align="start"
            />
          </>
        )}
        {/* Every installed iPhone would take a link its build may not know, so the site association file
            leaves /slop to the browser and whoever has the app is offered it here. */}
        {isAppleMobile(navigator.userAgent, navigator.maxTouchPoints) && (
          <a
            href={`crossy://slop/${token}`}
            className={cn(QUIET_LINK, "ph-no-capture self-start")}
          >
            {Copy.join.invite.openApp}
          </a>
        )}
      </SceneControls>
    </SceneLayout>
  );
}

/** Him on his wall. The words beside carry everything. */
function Picture({ pose }: { pose: Pose }) {
  const still = useReducedMotion();
  return (
    <div className="slop-wall slop-plate" aria-hidden>
      <Mascot pose={pose} still={still} />
    </div>
  );
}
