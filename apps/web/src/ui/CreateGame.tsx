// New game's route (/new). A full account gets the page (newGame/NewGamePage.tsx). Creating requires one
// (guests are join-only, DESIGN section 8), so a logged-out or guest visitor sees the gate instead: signed
// in as a guest, a card centered inside the sidebar shell's content frame; signed out, the same card
// under the standalone top bar.
import { useEffect, useState } from "react";
import { Copy } from "@crossy/copy/web";
import type { AppConfig } from "../config/config";
import type { Identity } from "../identity";
import type { Navigate } from "../nav";
import { homeHref } from "../nav";
import { NewGamePage } from "../newGame/NewGamePage";
import type { WayIn } from "../newGame/useNewGame";
import type { GameSummary } from "./homeData";
import { useBearer } from "./useResource";
import type { Resource } from "./useResource";
import { TopBar } from "./TopBar";
import { SignInButtons } from "./AuthBar";
import { Divider, PageTitle } from "./primitives";
import { Card } from "@/components/ui/card";
import { SidebarTrigger } from "@/components/ui/sidebar";

/** The one dialog recipe: warm face, hairline, card radius, dialog elevation. Sections
 * bring their own gutters so the dashed rules between them run edge to edge. */
function DialogCard({ children }: { children: React.ReactNode }) {
  return <Card className="enter gap-0 p-0 shadow-xl">{children}</Card>;
}

/** The dialog's masthead: serif title over one quiet sentence, closed by the dashed rule. */
function DialogHeader({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="px-5 pt-5 pb-4">
        <PageTitle>{title}</PageTitle>
        <p className="mt-1 mb-0 text-ui text-text-muted">{children}</p>
      </div>
      <Divider className="m-0" />
    </>
  );
}

export function CreateGame({
  config,
  identity,
  navigate,
  params,
  inShell = false,
  games,
  ...way
}: WayIn & {
  config: AppConfig;
  identity: Identity;
  navigate: Navigate;
  params: URLSearchParams;
  /** True when the Router mounted this inside the sidebar shell (signed in). */
  inShell?: boolean;
  /** The Router's read of the person's rooms: what has been started, and who a finished room was with. */
  games?: Resource<GameSummary[]> | undefined;
}) {
  // Re-render when the session changes, so the gate gives way to the page the moment sign-in
  // lands (the top bar already tracks this; the card must not lag behind it).
  const [, setAuthTick] = useState(0);
  useEffect(
    () => identity.onChange(() => setAuthTick((t) => t + 1)),
    [identity],
  );
  const session = identity.getSession();
  // The `?token=` dogfood override wins; otherwise the identity port (ui/useResource).
  const bearer = useBearer(identity, params.get("token"));

  if (session !== null && !session.isAnonymous)
    return (
      <NewGamePage
        apiBase={params.get("api") ?? config.apiBase}
        bearer={bearer}
        identity={identity}
        session={session}
        games={games}
        params={params}
        navigate={navigate}
        {...way}
      />
    );

  const card = (
    <CreateGate
      identity={identity}
      config={config}
      guest={session?.isAnonymous ?? false}
    />
  );
  if (inShell) {
    return (
      <main className="relative h-full overflow-y-auto px-4 py-6 flex items-center justify-center">
        {/* The sidebar toggle, anchored top-left like the other in-shell surfaces. */}
        <div className="absolute left-3 top-3 hidden md:block">
          <SidebarTrigger />
        </div>
        <div className="w-full max-w-[28rem] pb-9">{card}</div>
      </main>
    );
  }
  return (
    <div className="min-h-dvh flex flex-col">
      <TopBar
        identity={identity}
        config={config}
        onHome={() => navigate(homeHref(params))}
      />
      <main className="flex-1 px-4 py-6 flex items-center justify-center">
        <div className="w-full max-w-[28rem] pb-9">{card}</div>
      </main>
    </div>
  );
}

function CreateGate({
  identity,
  config,
  guest,
}: {
  identity: Identity;
  config: AppConfig;
  guest: boolean;
}) {
  return (
    <DialogCard>
      <DialogHeader title={Copy.shell.nav.newGame}>
        {guest ? Copy.create.gate.guest : Copy.create.gate.signedOut}
      </DialogHeader>
      {/* Guest sign-in is a dead end here (guests can't create), so the gate offers
          the account providers alone. */}
      <div className="px-5 py-5">
        <SignInButtons identity={identity} config={config} allowGuest={false} />
      </div>
    </DialogCard>
  );
}
