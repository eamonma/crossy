// The /settings page as static markup (react-dom/server under node; no jsdom): what each state
// OFFERS, in the order design/settings/UX.md ("Web: one column") pins, with COPY.md's strings.
// Interaction (popovers, the dialog, playback) is not exercised here; the rules behind them are
// pinned in copy.test.ts, reactionEdit.test.ts, and routeTrace.test.ts.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createMockIdentity, type IdentitySession } from "../../identity";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Settings } from "../Settings";

const ACCOUNT: IdentitySession = {
  userId: "u1",
  displayName: "Ada Lovelace",
  isAnonymous: false,
  avatarUrl: null,
  provider: "discord",
};

const GUEST: IdentitySession = {
  userId: "g1",
  displayName: "Guest",
  isAnonymous: true,
  avatarUrl: null,
};

function render(session: IdentitySession | null): string {
  const identity = createMockIdentity({ initialSession: session });
  return renderToStaticMarkup(
    <SidebarProvider>
      <Settings
        identity={identity}
        apiBase="https://api.example"
        bearer={{
          getToken: () => Promise.resolve("t"),
          refresh: () => Promise.resolve(null),
        }}
        navigate={() => {}}
        params={new URLSearchParams()}
      />
    </SidebarProvider>,
  );
}

/** The visible text, tags stripped, entities decoded, so order checks read like the page. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

function inOrder(haystack: string, needles: readonly string[]): boolean {
  let from = 0;
  for (const needle of needles) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) return false;
    from = at + needle.length;
  }
  return true;
}

describe("Settings, signed in", () => {
  const html = render(ACCOUNT);
  const page = text(html);

  it("indexes the sections in tree order, then Privacy and Terms", () => {
    const nav = /<nav[^>]*>(.*?)<\/nav>/s.exec(html)?.[1] ?? "";
    expect(
      inOrder(text(nav), [
        "Profile",
        "Reactions",
        "Solving",
        "Appearance",
        "Account",
        "Privacy",
        "Terms",
      ]),
    ).toBe(true);
    expect(html).toContain('href="#reactions"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });

  it("renders the sections in tree order", () => {
    expect(
      inOrder(page, [
        "Ada Lovelace",
        "Signed in with Discord",
        "People in your rooms see this name.",
        "The five emoji you can drop on the grid for your room to see.",
        "Skip filled squares",
        "At the end of a word",
        "These settings apply to this browser only.",
        "System",
        "Light",
        "Dark",
        "Sign out",
        "Delete account…",
      ]),
    ).toBe(true);
  });

  it("Profile: the name editor starts closed behind Edit", () => {
    expect(page).toContain("Edit");
    expect(html).not.toContain('placeholder="Your name"');
  });

  it("Reactions: the five carry position labels and the ! and ? keycaps", () => {
    expect(html).toContain('aria-label="Reaction 1, 🔥"');
    expect(html).toContain('aria-label="Reaction 5, 😭"');
    expect(page).toContain("Press / in a game to open them.");
    expect(page).toContain("Click one to replace it.");
    expect(page).toContain(
      "Saved to your account, so they follow you to other devices.",
    );
    expect(html).toMatch(/<kbd[^>]*>!<\/kbd>/);
    expect(html).toMatch(/<kbd[^>]*>\?<\/kbd>/);
  });

  it("Solving: the explanations follow the defaults, Back to first blank listed first", () => {
    expect(page).toContain(
      "Typing moves to the next empty square in the word.",
    );
    expect(inOrder(page, ["Back to first blank", "Next clue"])).toBe(true);
    expect(page).toContain(
      "Return to the word's first empty square. If the word is full, stay on its last square.",
    );
    expect(html).toContain('role="img"');
  });

  it("Solving: still until touched, so no playback has started", () => {
    expect(html).not.toContain('data-playing="true"');
  });

  it("Appearance: System, Light, Dark with the scope footer", () => {
    expect(html).toContain('aria-label="Appearance"');
    expect(page).toContain("Applies to this browser.");
  });

  it("Account: sign-out footer for an account, delete as text, never a filled button", () => {
    expect(page).toContain(
      "Signs you out on this browser. Your account and games stay.",
    );
    expect(html).not.toMatch(/bg-destructive[^"]*"[^>]*>Delete account/);
  });

  it("carries none of the retired copy", () => {
    expect(page.toLowerCase()).not.toContain("slot");
    expect(page).not.toContain("Your five");
    expect(page).not.toContain("Saving...");
    expect(page).not.toContain("Nothing changed");
    expect(page).not.toContain("Once the word is full");
    expect(html.toLowerCase()).not.toMatch(/aria-label="[^"]*slot/);
  });
});

describe("Settings, a guest", () => {
  const page = text(render(GUEST));

  it("names the guest account and its limits", () => {
    expect(page).toContain("Guest account");
    expect(page).toContain("Only full accounts can set a name.");
    expect(page).toContain("Saved to this guest account.");
    expect(page).toContain(
      "Guests can watch games. Sign in to solve and host.",
    );
    expect(page).toContain(
      "Guest accounts can't sign back in. To rejoin a game, you'll need its invite link.",
    );
  });

  it("offers no name editor and no account sign-out footer", () => {
    expect(page).not.toContain(" Edit ");
    expect(page).not.toContain("Your account and games stay.");
  });
});

describe("Settings, signed out", () => {
  const html = render(null);
  const page = text(html);

  it("keeps the two local sections and says the rest plainly", () => {
    expect(page).toContain("You're signed out.");
    expect(page).toContain("Skip filled squares");
    expect(page).toContain("System");
    expect(page).not.toContain("Sign out");
    expect(page).not.toContain("Delete account");
    expect(html).not.toContain('id="reactions"');
  });
});
