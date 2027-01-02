// Settings (/settings): the whole tree as one scrolling column (design/settings/UX.md, "Web: one
// column"), with a plain section index that holds still beside it on wide screens and scrolls
// away above it on phones: Profile, Plan for an account with something that is counted
// (plan/PlanSection.tsx), Reactions, Solving, Appearance, Sound, Keyboard, Account, then
// Privacy · Terms. Each section is a heading plus rows in the page grammar (settings/layout.tsx).
// Every string comes from the copy catalog (copy/settings.yaml, copy/keyboard.yaml) through
// @crossy/copy/web.
//
// Solving, Appearance, Sound and Keyboard are per browser and render signed in or out; everything else
// needs a session and is replaced by "You're signed out." when there is none. Profile and Account read
// what the session carries (name, avatar, guest flag, provider); entering the page reloads
// GET /me so the name and reactions shown are the app-DB truth, and deleting the account names what
// that answer says it has.
import { useEffect, useState } from "react";
import type { AppConfig } from "../config/config";
import type { Identity, IdentitySession, UserProfile } from "../identity";
import type { Navigate } from "../nav";
import { gameHref, homeHref } from "../nav";
import { usePlan } from "../plan/PlanProvider";
import { PlanSection, showsPlan } from "../plan/PlanSection";
import { SignInButtons } from "./AuthBar";
import { type Bearer } from "./homeData";
import { PageTitle } from "./primitives";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Copy } from "@crossy/copy/web";
import { AccountSection } from "./settings/AccountSection";
import { AppearanceSection } from "./settings/AppearanceSection";
import { KeyboardSection } from "./settings/KeyboardSection";
import { ProfileSection } from "./settings/ProfileSection";
import { ReactionsSection } from "./settings/ReactionsSection";
import { SolvingSection } from "./settings/SolvingSection";
import { SoundSection } from "./settings/SoundSection";

export function Settings({
  identity,
  config,
  apiBase,
  bearer,
  navigate,
  params,
}: {
  identity: Identity;
  /** What a guest signs in with, in Account. */
  config: AppConfig;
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
  const [answer, setAnswer] = useState<UserProfile | null>(null);
  useEffect(() => {
    void identity.loadProfile().then(setAnswer, () => {});
  }, [identity]);

  const signedIn = session !== null;
  const S = Copy.settings;
  const hasPlan = showsPlan(usePlan());
  const index: readonly { id: string; label: string }[] = signedIn
    ? [
        { id: "profile", label: S.profile.title },
        ...(hasPlan ? [{ id: "plan", label: Copy.plan.index }] : []),
        { id: "reactions", label: S.reactions.title },
        { id: "solving", label: S.solving.title },
        { id: "appearance", label: S.appearance.title },
        { id: "sound", label: S.sound.title },
        { id: "keyboard", label: Copy.keyboard.section },
        { id: "account", label: S.account.title },
      ]
    : [
        { id: "solving", label: S.solving.title },
        { id: "appearance", label: S.appearance.title },
        { id: "sound", label: S.sound.title },
        { id: "keyboard", label: Copy.keyboard.section },
      ];

  return (
    <div className="h-full min-w-0 p-4 md:p-3 md:pl-0">
      <div className="flex h-full flex-col overflow-hidden rounded-3 border border-border bg-panel shadow-sm">
        {/* The sidebar toggle, anchored like the home panel. Desktop only; the phone header owns
            the sheet trigger. */}
        <div className="hidden shrink-0 px-3 pt-2 md:block">
          <SidebarTrigger />
        </div>
        {/* The page's one scroller, as on home: the shell and the toggle above stay put. A size
            container so the index can cap itself at this height (cqh); scroll-pt-6 lands every
            deep link 32px down, level with the stuck index. Relative, so the page's absolutely
            placed text (the shortcuts list's sr-only keys) overflows this scroller and not the
            shell, which a deep link would otherwise scroll too. */}
        <div className="relative min-h-0 flex-1 scroll-pt-6 overflow-y-auto pb-9 [container-type:size]">
          <div className="mx-auto grid w-full max-w-[38rem] grid-cols-1 gap-x-9 px-5 pt-4 md:pt-2 lg:max-w-[52rem] lg:grid-cols-[9rem_minmax(0,38rem)]">
            <PageTitle className="lg:col-start-2">{S.title}</PageTitle>

            {/* Beside the column the index holds still: sticky against the panel's one scroller,
                self-start so its box is its own height (a stretched grid item has no room to
                stick), and top-6 to match the scroller's scroll-pt-6, so a deep-linked heading
                lands level with the index. Capped at the scroller's height (100cqh) so a window
                shorter than the index scrolls the index itself rather than hiding its tail.
                Stacked above on a phone it scrolls away. Its padding is the room a focus ring needs
                inside a scroller: 8px over, which its top gives back, and 4px beside and under. */}
            <nav
              aria-label={S.index}
              className="mt-4 lg:sticky lg:top-5 lg:col-start-1 lg:row-start-2 lg:-mx-1 lg:mt-6 lg:max-h-[calc(100cqh-var(--spacing-5))] lg:self-start lg:overflow-y-auto lg:px-1 lg:pt-2 lg:pb-1"
            >
              <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-ui lg:flex-col lg:gap-y-2">
                {index.map((item) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      className="rounded-2 text-text-muted no-underline transition-colors hover:text-text"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
                <li className="text-text-subtle lg:mt-3">
                  <a
                    href="/privacy"
                    className="rounded-2 text-text-subtle no-underline transition-colors hover:text-text-muted"
                  >
                    {Copy.common.legal.privacy}
                  </a>
                  <span aria-hidden> · </span>
                  <a
                    href="/terms"
                    className="rounded-2 text-text-subtle no-underline transition-colors hover:text-text-muted"
                  >
                    {Copy.common.legal.terms}
                  </a>
                </li>
              </ul>
            </nav>

            <div className="mt-7 flex min-w-0 flex-col gap-8 lg:col-start-2 lg:row-start-2">
              {session === null ? (
                <p className="m-0 text-body text-text-muted">{S.signedOut}</p>
              ) : (
                <>
                  <ProfileSection
                    // Re-seed the editor when the account changes under the page.
                    key={session.userId}
                    identity={identity}
                    session={session}
                  />
                  <PlanSection
                    onOpenGame={(gameId) => navigate(gameHref(gameId, params))}
                  />
                  <ReactionsSection identity={identity} session={session} />
                </>
              )}
              <SolvingSection />
              <AppearanceSection />
              <SoundSection />
              <KeyboardSection />
              {session !== null && (
                <AccountSection
                  session={session}
                  // The session has none both before GET /me answers and for an account that has none.
                  features={
                    answer?.userId === session.userId
                      ? answer.features
                      : undefined
                  }
                  signIn={
                    session.isAnonymous && (
                      <SignInButtons
                        identity={identity}
                        config={config}
                        allowGuest={false}
                        align="start"
                        providerTone="secondary"
                      />
                    )
                  }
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
