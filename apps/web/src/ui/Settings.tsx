// Settings (/settings): the whole tree as one scrolling column (design/settings/UX.md, "Web: one
// column"), with a plain section index beside it on wide screens and above it on phones, never
// sticky: Profile, Reactions, Solving, Appearance, Account, then Privacy · Terms. Each section is
// a heading plus rows in the page grammar (settings/layout.tsx). Every string is COPY.md's, read
// through settings/copy.ts.
//
// Solving and Appearance are per browser and render signed in or out; everything else needs a
// session and is replaced by "You're signed out." when there is none. Profile and Account read
// only what the session carries (name, avatar, guest flag, provider); entering the page reloads
// GET /me so the name and reactions shown are the app-DB truth.
import { useEffect, useState } from "react";
import type { Identity, IdentitySession } from "../identity";
import type { Navigate } from "../nav";
import { homeHref } from "../nav";
import { type Bearer } from "./homeData";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { SETTINGS_COPY } from "./settings/copy";
import { AccountSection } from "./settings/AccountSection";
import { AppearanceSection } from "./settings/AppearanceSection";
import { ProfileSection } from "./settings/ProfileSection";
import { ReactionsSection } from "./settings/ReactionsSection";
import { SolvingSection } from "./settings/SolvingSection";

export function Settings({
  identity,
  apiBase,
  bearer,
  navigate,
  params,
}: {
  identity: Identity;
  apiBase: string;
  /** The REST bearer for DELETE /account: resolved at the confirm click, retried once on 401. */
  bearer: Bearer;
  navigate: Navigate;
  params: URLSearchParams;
}) {
  // Subscribe so the page reflects the app-DB name and set the moment loadProfile reconciles them
  // (the adapter fires onChange("refreshed")), and so a sign-out flips the page.
  const [session, setSession] = useState<IdentitySession | null>(() =>
    identity.getSession(),
  );
  useEffect(() => identity.onChange(setSession), [identity]);

  // A failed load is harmless here: the page keeps the session's current values and the editors
  // still write through PATCH /me. Never a sign-out (INV-11).
  useEffect(() => {
    void identity.loadProfile().catch(() => {});
  }, [identity]);

  const signedIn = session !== null;
  const S = SETTINGS_COPY.sections;
  const index: readonly { id: string; label: string }[] = signedIn
    ? [
        { id: "profile", label: S.profile },
        { id: "reactions", label: S.reactions },
        { id: "solving", label: S.solving },
        { id: "appearance", label: S.appearance },
        { id: "account", label: S.account },
      ]
    : [
        { id: "solving", label: S.solving },
        { id: "appearance", label: S.appearance },
      ];

  return (
    <div className="h-full min-w-0 p-4 md:p-3 md:pl-0">
      <div className="flex h-full flex-col overflow-hidden rounded-3 border border-border-strong bg-panel shadow-sm">
        {/* The sidebar toggle, anchored like the home panel. Desktop only; the phone header owns
            the sheet trigger. */}
        <div className="hidden shrink-0 px-3 pt-2 md:block">
          <SidebarTrigger className="text-text-subtle hover:text-text" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-9">
          <div className="mx-auto grid w-full max-w-[38rem] grid-cols-1 gap-x-9 px-5 pt-4 md:pt-2 lg:max-w-[52rem] lg:grid-cols-[9rem_minmax(0,38rem)]">
            <h1 className="m-0 font-display text-8 font-normal text-text lg:col-start-2">
              {SETTINGS_COPY.title}
            </h1>

            <nav
              aria-label={SETTINGS_COPY.index}
              className="mt-4 lg:col-start-1 lg:row-start-2 lg:mt-7"
            >
              <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-2 lg:flex-col lg:gap-y-2">
                {index.map((item) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      className="text-text-muted no-underline transition-colors hover:text-text"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
                <li className="text-text-subtle lg:mt-3">
                  <a
                    href="/privacy"
                    className="text-text-subtle no-underline transition-colors hover:text-text-muted"
                  >
                    {SETTINGS_COPY.legal.privacy}
                  </a>
                  <span aria-hidden> · </span>
                  <a
                    href="/terms"
                    className="text-text-subtle no-underline transition-colors hover:text-text-muted"
                  >
                    {SETTINGS_COPY.legal.terms}
                  </a>
                </li>
              </ul>
            </nav>

            <div className="mt-7 flex min-w-0 flex-col gap-8 lg:col-start-2 lg:row-start-2">
              {session === null ? (
                <p className="m-0 text-3 text-text-muted">
                  {SETTINGS_COPY.signedOut}
                </p>
              ) : (
                <>
                  <ProfileSection
                    // Re-seed the editor when the account changes under the page.
                    key={session.userId}
                    identity={identity}
                    session={session}
                  />
                  <ReactionsSection identity={identity} session={session} />
                </>
              )}
              <SolvingSection />
              <AppearanceSection />
              {session !== null && (
                <AccountSection
                  session={session}
                  apiBase={apiBase}
                  bearer={bearer}
                  onSignOut={() => void identity.signOut()}
                  onDeleted={async () => {
                    await identity.signOut();
                    navigate(homeHref(params));
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
