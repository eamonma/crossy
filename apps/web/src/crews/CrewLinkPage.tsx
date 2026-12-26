// The page behind a crew's link (`/crew/{token}`): the crew's table with one gold chair kept for whoever
// opened the link, who is in it, and Join once they are signed in. Signing in comes back here, and joins
// nothing by itself. It stands on its own, out of the signed-in shell, since most who open it have never
// been in Crossy. The address is a secret: it is never shown on the page, and the adapter keeps it from
// analytics (analytics/posthogAdapter.ts).
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { CrewLinkView } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import type { AppConfig } from "../config/config";
import type { Identity } from "../identity";
import { isAppleMobile } from "../lib/platform";
import type { Bearer } from "../net/authedFetch";
import { SIGN_IN_CTA, SignInButtons } from "../ui/AuthBar";
import { QUIET_LINK } from "../ui/ContinueAnotherWay";
import { ErrorLine } from "../ui/ErrorLine";
import { Divider } from "../ui/primitives";
import {
  SceneControls,
  SceneIntro,
  SceneLayout,
  SceneShell,
} from "../ui/scene/SceneShell";
import { CrewTable } from "./CrewTable";
import type { Chair } from "./CrewTable";
import { leavings } from "./leaving";
import { useCrewLink } from "./useCrewLink";
import { calledAtTable, crewName, sayPeople, sayWhyNot } from "./words";

const C = Copy.crews.link;
/** The reader has no id here that the crew would know. */
const YOU = "you";

/** The people in it as the table and the sentences take them. No ids cross the link, so a person's
 * place in the list is who they are. */
const peopleOf = (crew: CrewLinkView) =>
  crew.people.map(({ name, slot }, i) => ({
    userId: String(i),
    name,
    slot,
  }));

function chairsFor(crew: CrewLinkView): Chair[] {
  const people = peopleOf(crew);
  const called = calledAtTable(people);
  const chairs = people.map(({ userId, slot }): Chair => ({
    id: userId,
    name: called.get(userId) ?? Copy.common.someone,
    slot,
    state: "up",
  }));
  return crew.full
    ? chairs
    : [...chairs, { id: YOU, name: Copy.crews.you, slot: 0, state: "yours" }];
}

/** Who the crew is, in one sentence. */
export function crewLinkLine(crew: CrewLinkView): string {
  const people = peopleOf(crew);
  const names = sayPeople(
    people.map((person) => person.userId),
    calledAtTable(people),
    null,
  );
  return crew.name === null
    ? C.unnamed({ names, count: people.length })
    : C.named({ crew: crew.name, names });
}

export function CrewLinkPage({
  token,
  identity,
  config,
  apiBase,
  bearer,
  onCrew,
  onHome,
}: {
  token: string;
  identity: Identity;
  config: AppConfig;
  apiBase: string;
  bearer: Bearer;
  onCrew: (crewId: string) => void;
  onHome: () => void;
}) {
  const [session, setSession] = useState(() => identity.getSession());
  useEffect(() => identity.onChange(setSession), [identity]);
  const { state, retry, join } = useCrewLink(apiBase, bearer, token);
  // Whoever has just left this crew and comes to its link has thought again.
  useEffect(() => leavings.undoLink(token), [token]);

  async function sitDown(crew: CrewLinkView): Promise<void> {
    const crewId = await join();
    if (crewId === null) return;
    // Being in a crew is what turns crews on for an account that had none (GET /me names them), and the
    // crew's page needs to know before it is drawn.
    await identity.loadProfile().catch(() => undefined);
    toast({
      id: "crew",
      tone: "success",
      message: Copy.crews.said.joined({
        crew: crewName({ name: crew.name, people: peopleOf(crew) }, null),
      }),
    });
    onCrew(crewId);
  }

  const nothing = (title: string, body?: string, action?: ReactNode) => (
    <SceneShell
      // A link that only failed to load may still have a chair behind it.
      page={action === undefined ? "crewGone" : "invite"}
      onHome={onHome}
    >
      <SceneIntro hero={false} title={title} body={body} />
      <SceneControls>
        {action}
        <Button
          variant={action === undefined ? "inverse" : "secondary"}
          size="lg"
          className={SIGN_IN_CTA}
          onClick={onHome}
        >
          {C.home}
        </Button>
      </SceneControls>
    </SceneShell>
  );
  switch (state.at) {
    case "replaced":
      return nothing(C.replaced.title, C.replaced.body);
    case "notFound":
      return nothing(C.notFound.title, C.notFound.body);
    case "denied":
      return nothing(C.denied.title, C.denied.body);
    case "failed":
      return nothing(
        C.failed.title,
        sayWhyNot(state.why),
        <Button
          variant="inverse"
          size="lg"
          className={SIGN_IN_CTA}
          onClick={retry}
        >
          {Copy.crews.retry}
        </Button>,
      );
    case "loading":
      return (
        <SceneLayout
          scene="crew"
          onHome={onHome}
          picture={<TablePicture chairs={[]} />}
        >
          <div role="status" aria-busy aria-label={C.loading} />
        </SceneLayout>
      );
    case "open":
  }

  const { crew, joining, refused } = state;
  const guest = session?.isAnonymous === true;
  const canJoin = session !== null && !guest;
  return (
    <SceneLayout
      scene="crew"
      onHome={onHome}
      picture={<TablePicture chairs={chairsFor(crew)} full={crew.full} />}
    >
      <SceneIntro
        title={crew.full ? C.full.title : C.title}
        body={crewLinkLine(crew)}
      />
      {/* On a phone what joining means comes after the way in, which has to be in reach. */}
      <div className="crew-words flex flex-col gap-3 stack:order-last">
        <Divider />
        <p className="m-0 text-ui text-pretty text-text-muted">
          {crew.full ? C.full.body : C.reach}
        </p>
      </div>
      <SceneControls>
        {canJoin ? (
          <>
            <Button
              size="lg"
              className={SIGN_IN_CTA}
              disabled={joining}
              onClick={() => void sitDown(crew)}
            >
              {crew.full ? C.full.goIn : C.join}
            </Button>
            {refused !== null && (
              <ErrorLine role="alert">{sayWhyNot(refused)}</ErrorLine>
            )}
            <Button
              variant="ghost"
              size="lg"
              className={SIGN_IN_CTA}
              onClick={onHome}
            >
              {C.notNow}
            </Button>
          </>
        ) : (
          <>
            <p className="m-0 text-ui text-pretty text-text">
              {crew.full
                ? C.full.signIn
                : guest
                  ? C.needsAccountGuest
                  : C.needsAccount}
            </p>
            {/* No guest path: a crew has to know who it asks. */}
            <SignInButtons
              identity={identity}
              config={config}
              allowGuest={false}
              align="start"
            />
          </>
        )}
        {/* An iPhone build from before crews would take the link and do nothing with it, so the site
            association file leaves /crew to the browser and whoever has the app is offered it here. */}
        {isAppleMobile(navigator.userAgent, navigator.maxTouchPoints) && (
          <a
            href={`crossy://crew/${token}`}
            className={cn(QUIET_LINK, "ph-no-capture self-start")}
          >
            {Copy.join.invite.openApp}
          </a>
        )}
      </SceneControls>
    </SceneLayout>
  );
}

function TablePicture({
  chairs,
  full = false,
}: {
  chairs: readonly Chair[];
  full?: boolean;
}) {
  return (
    <div className="crew-floor">
      <CrewTable
        size="full"
        names
        chairs={chairs}
        you={chairs.length === 0 || full ? null : YOU}
      />
    </div>
  );
}
