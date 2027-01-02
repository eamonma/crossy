// What /settings says, as rendered: every text node and every accessible name (aria-label,
// title, placeholder, alt) in document order, for each page state static markup can reach, plus
// the strings only an interaction reaches (an open editor, the delete dialog, a failure). This
// pins the wiring (which catalog key lands on which element, in what order), which the copy
// drift check cannot see. A deliberate wording change in copy/settings.yaml updates the snapshot
// with `pnpm --filter @crossy/web test -u`; review the snapshot diff as the rendered change.
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import {
  createMockIdentity,
  type AccountProvider,
  type IdentitySession,
  type SetDisplayNameReason,
  type SetReactionSetReason,
} from "../../identity";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Settings } from "../Settings";
import { displayNameErrorOf } from "../onboardingMachine";
import { NavPrefsProvider } from "../useNavPrefs";
import { Copy } from "@crossy/copy/web";
import {
  accountLineOf,
  deleteFailureOf,
  reactionSetErrorOf,
  type DeleteFailure,
} from "./copy";
import { deleteAccountBody } from "./deleteAccountBody";
import { ReactionPicker } from "./ReactionsSection";
import { describeRoute } from "./RouteDiagram";
import { SolvingSection } from "./SolvingSection";

const NAMED_ATTRS = ["aria-label", "title", "placeholder", "alt"] as const;

function decode(s: string): string {
  return s
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** The page as a reader meets it: text runs, and `[attr] value` for each accessible name. */
function readout(html: string): string[] {
  const lines: string[] = [];
  for (const token of html.match(/<[^>]+>|[^<]+/g) ?? []) {
    if (token.startsWith("<")) {
      for (const attr of NAMED_ATTRS) {
        const m = new RegExp(`\\s${attr}="([^"]*)"`).exec(token);
        if (m !== null) lines.push(`[${attr}] ${decode(m[1] ?? "")}`);
      }
      continue;
    }
    const text = decode(token).replace(/\s+/g, " ").trim();
    if (text !== "") lines.push(text);
  }
  return lines;
}

const BASE: IdentitySession = {
  userId: "u1",
  displayName: "Ada Lovelace",
  isAnonymous: false,
  avatarUrl: null,
};

function page(session: IdentitySession | null): string[] {
  const identity = createMockIdentity({ initialSession: session });
  return readout(
    renderToStaticMarkup(
      <SidebarProvider>
        <Settings
          identity={identity}
          config={{
            supabaseUrl: "",
            supabasePublishableKey: "",
            apiBase: "https://api.example",
            guestsEnabled: true,
          }}
          apiBase="https://api.example"
          bearer={{
            getToken: () => Promise.resolve("t"),
            refresh: () => Promise.resolve(null),
          }}
          navigate={() => {}}
          params={new URLSearchParams()}
        />
      </SidebarProvider>,
    ),
  );
}

function staticText(node: ReactElement): string[] {
  return readout(renderToStaticMarkup(node));
}

describe("Settings, rendered text", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("signed in with Discord, a name set", () => {
    expect(page({ ...BASE, provider: "discord" })).toMatchSnapshot();
  });

  it("signed in, no name yet", () => {
    expect(
      page({ ...BASE, displayName: "", provider: "apple" }),
    ).toMatchSnapshot();
  });

  it("a guest", () => {
    expect(
      page({ ...BASE, displayName: "Guest", isAnonymous: true }),
    ).toMatchSnapshot();
  });

  it("signed out", () => {
    expect(page(null)).toMatchSnapshot();
  });

  it("a customized reaction set", () => {
    expect(
      page({
        ...BASE,
        provider: "hisbaan",
        reactionSet: ["🐐", "🔥", "👀", "🎉", "😭"],
      }),
    ).toMatchSnapshot();
  });

  it("the signed-in line for every provider", () => {
    const providers: (AccountProvider | undefined)[] = [
      "discord",
      "apple",
      "hisbaan",
      "email",
      "unknown",
      undefined,
    ];
    expect(
      providers.map((provider) =>
        accountLineOf(provider === undefined ? BASE : { ...BASE, provider }),
      ),
    ).toMatchSnapshot();
  });

  it("Solving, every combination of the five prefs", () => {
    const out: Record<string, string[]> = {};
    for (const skip of ["1", "0"])
      for (const end of ["first-blank", "next-clue"])
        for (const backspace of ["1", "0"])
          for (const space of ["clear-and-advance", "switch-direction"])
            for (const finished of ["1", "0"]) {
              const stored: Record<string, string> = {
                "crossy:nav:skip-filled": skip,
                "crossy:nav:end-of-word": end,
                "crossy:nav:backspace-into-previous-word": backspace,
                "crossy:nav:space": space,
                "crossy:nav:skip-finished-clues": finished,
              };
              vi.stubGlobal("window", {
                localStorage: {
                  getItem: (key: string) => stored[key] ?? null,
                  setItem: () => {},
                },
                matchMedia: () => ({
                  matches: false,
                  addEventListener: () => {},
                  removeEventListener: () => {},
                }),
              });
              out[
                `skip=${skip} end=${end} backspace=${backspace} space=${space} finished=${finished}`
              ] = staticText(
                <NavPrefsProvider>
                  <SolvingSection />
                </NavPrefsProvider>,
              );
            }
    expect(out).toMatchSnapshot();
  });

  it("Solving, the Board section with its switch on and off", () => {
    const board = (stored: "1" | "0") => {
      vi.stubGlobal("window", {
        localStorage: {
          getItem: (key: string) =>
            key === "crossy:nav:make-room" ? stored : null,
          setItem: () => {},
        },
        matchMedia: () => ({
          matches: false,
          addEventListener: () => {},
          removeEventListener: () => {},
        }),
      });
      const all = staticText(
        <NavPrefsProvider>
          <SolvingSection />
        </NavPrefsProvider>,
      );
      return all.slice(all.indexOf(Copy.settings.solving.board.title));
    };
    expect({ on: board("1"), off: board("0") }).toMatchSnapshot();
  });

  it("the reaction picker, with and without Reset", () => {
    expect({
      withReset: staticText(
        <ReactionPicker current="🔥" onPick={() => {}} onReset={() => {}} />,
      ),
      withoutReset: staticText(
        <ReactionPicker current="🐐" onPick={() => {}} onReset={undefined} />,
      ),
    }).toMatchSnapshot();
  });

  it("strings only an interaction reaches", () => {
    const nameReasons: SetDisplayNameReason[] = [
      "NAME_REQUIRED",
      "NAME_TOO_LONG",
      "NAME_INVALID",
      "rate_limited",
      "unauthorized",
      "network",
      "unknown",
    ];
    const reactionReasons: SetReactionSetReason[] = [
      "REACTION_SET_LENGTH",
      "REACTION_SET_INVALID",
      "REACTION_SET_DUPLICATE",
      "rate_limited",
      "unauthorized",
      "network",
      "unknown",
    ];
    const deleteReasons: DeleteFailure[] = [
      "network",
      "unauthorized",
      "unknown",
    ];
    expect({
      nameEditor: {
        fieldLabel: Copy.settings.profile.name,
        placeholder: Copy.common.displayName.prompt,
        save: Copy.settings.profile.save,
        cancel: Copy.settings.profile.cancel,
      },
      nameErrors: nameReasons.map(displayNameErrorOf),
      reactionEntryRule: Copy.settings.reactions.rule,
      reactionErrors: reactionReasons.map(reactionSetErrorOf),
      deleteDialog: {
        title: Copy.settings.account.deleteConfirm.title,
        body: deleteAccountBody(undefined),
        cancel: Copy.settings.account.deleteConfirm.cancel,
        action: Copy.settings.account.deleteConfirm.action,
      },
      deleteErrors: deleteReasons.map(deleteFailureOf),
      // A full word: the trace the diagram never draws from its own start, spoken all the same.
      routeFullWord: describeRoute([{ from: 4, to: 4, kind: "end" }]),
    }).toMatchSnapshot();
  });
});
