// The /settings page as static markup (react-dom/server under node; no jsdom): what each state
// OFFERS, in the order design/settings/UX.md ("Web: one column") pins, read through the catalog
// accessors (copy/settings.yaml). Interaction (popovers, the dialog, playback) is not exercised
// here; the rules behind them are pinned in copy.test.ts, reactionEdit.test.ts, and
// routeTrace.test.ts, and renderedText.test.tsx holds the whole rendered readout.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { renderToStaticMarkup } from "react-dom/server";
import { createMockIdentity, type IdentitySession } from "../../identity";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Settings } from "../Settings";
import { NavPrefsProvider } from "../useNavPrefs";
import { SolvingSection } from "./SolvingSection";
import { SHORTCUTS } from "../../shortcuts/catalog";

const C = Copy.settings;

/** A literal for a RegExp source. */
function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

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
        C.profile.title,
        C.reactions.title,
        C.solving.title,
        C.appearance.title,
        C.sound.title,
        Copy.keyboard.section,
        C.account.title,
        Copy.common.legal.privacy,
        Copy.common.legal.terms,
      ]),
    ).toBe(true);
    expect(html).toContain('href="#reactions"');
    expect(html).toContain('href="#keyboard"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });

  it("steps the headings down: the page title is the serif masthead, each section heading sans lead semibold", () => {
    const h1 = (/<h1[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "").split(" ");
    const h2s = [...html.matchAll(/<h2[^>]*class="([^"]*)"/g)].map((m) =>
      (m[1] ?? "").split(" "),
    );
    expect(h1).toEqual(
      expect.arrayContaining(["font-display", "text-masthead", "font-normal"]),
    );
    expect(h2s.length).toBeGreaterThan(0);
    for (const cls of h2s) {
      expect(cls).toEqual(
        expect.arrayContaining(["font-sans", "text-lead", "font-semibold"]),
      );
      expect(cls).not.toContain("font-display");
    }
  });

  it("sets the serif once, as the page title: the name, the initial and the group labels are sans", () => {
    const serif = [
      ...html.matchAll(/<(\w+)[^>]*class="[^"]*\bfont-display\b/g),
    ];
    expect(serif.map((m) => m[1])).toEqual(["h1"]);
    expect(html).toMatch(
      /class="[^"]*\bfont-sans\b[^"]*\btext-lead\b[^"]*"[^>]*>Ada Lovelace</,
    );
  });

  it("sets the shortcut group labels as quiet sans in sentence case: no caps, no tracking", () => {
    const h3s = [...html.matchAll(/<h3[^>]*class="([^"]*)"/g)].map((m) =>
      (m[1] ?? "").split(" "),
    );
    expect(h3s.length).toBeGreaterThan(0);
    for (const cls of h3s) {
      expect(cls).toEqual(
        expect.arrayContaining(["font-sans", "text-ui", "text-text-muted"]),
      );
      expect(cls).not.toContain("uppercase");
      expect(cls).not.toContain("tracking-caps");
    }
  });

  it("renders the sections in tree order", () => {
    expect(
      inOrder(page, [
        "Ada Lovelace",
        C.account.signedIn({ provider: "discord" }),
        C.profile.footer,
        C.reactions.intro,
        C.solving.skipFilled.title,
        C.solving.endOfWord.title,
        C.solving.footer,
        C.appearance.system,
        C.appearance.light,
        C.appearance.dark,
        C.sound.finish.title,
        Copy.keyboard.section,
        Copy.keyboard.shortcut.commandMenu,
        Copy.common.signOut,
        C.account.delete,
      ]),
    ).toBe(true);
  });

  it("Profile: the name editor starts closed behind Edit", () => {
    expect(page).toContain(C.profile.edit);
    expect(html).not.toContain(
      `placeholder="${Copy.common.displayName.prompt}"`,
    );
  });

  it("Reactions: the five carry position labels and the ! and ? keycaps", () => {
    expect(html).toContain(
      `aria-label="${C.reactions.position({ position: 1, emoji: "🔥" })}"`,
    );
    expect(html).toContain(
      `aria-label="${C.reactions.position({ position: 5, emoji: "😭" })}"`,
    );
    expect(page).toContain(C.reactions.howToSend);
    expect(page).toContain(C.reactions.editInstruction);
    expect(page).toContain(C.reactions.footer);
    // The keys are taught where there are keys, and the row under the board where there is a finger.
    const line = (words: string) =>
      new RegExp(`<p class="([^"]*)">${escape(words)}</p>`).exec(html)![1]!;
    expect(line(C.reactions.howToSend)).toContain("pointer-coarse:hidden");
    expect(line(C.reactions.howToSendTouch).split(" ")).toEqual(
      expect.arrayContaining(["hidden", "pointer-coarse:block"]),
    );
    expect(html).toMatch(/<kbd[^>]*>!<\/kbd>/);
    expect(html).toMatch(/<kbd[^>]*>\?<\/kbd>/);
  });

  it("Solving: the explanations follow the defaults, Back to first blank listed first", () => {
    expect(page).toContain(C.solving.skipFilled.on);
    expect(
      inOrder(page, [
        C.solving.endOfWord.firstBlank,
        C.solving.endOfWord.nextClue,
      ]),
    ).toBe(true);
    expect(page).toContain(C.solving.endOfWord.firstBlankExplanation);
    expect(html).toContain('role="img"');
  });

  it("Solving: the Backspace switch sits below the end-of-word control, before the scope footer", () => {
    expect(
      inOrder(page, [
        C.solving.endOfWord.title,
        C.solving.endOfWord.firstBlankExplanation,
        C.solving.backspace.title,
        C.solving.backspace.off,
        C.solving.footer,
      ]),
    ).toBe(true);
  });

  it("Solving: the Backspace switch is a real switch, named by its title, described by its explanation", () => {
    const tag =
      /<button[^>]*aria-labelledby="solving-backspaceIntoPreviousWord-label"[^>]*>/.exec(
        html,
      )?.[0];
    expect(tag).toBeDefined();
    expect(tag).toContain('role="switch"');
    expect(tag).toContain('aria-checked="false"');
    expect(tag).toContain(
      'aria-describedby="solving-backspaceIntoPreviousWord-explanation"',
    );
    expect(html).toMatch(
      new RegExp(
        `id="solving-backspaceIntoPreviousWord-label"[^>]*>${escape(C.solving.backspace.title)}<`,
      ),
    );
    expect(html).toMatch(
      new RegExp(
        `id="solving-backspaceIntoPreviousWord-explanation"[^>]*>${escape(C.solving.backspace.off)}<`,
      ),
    );
  });

  it("Solving: Within a word (Skip filled, End of word, Space), then Between clues (Skip finished, Backspace), then the scope footer", () => {
    expect(
      inOrder(page, [
        C.solving.group.withinWord,
        C.solving.skipFilled.title,
        C.solving.endOfWord.title,
        C.solving.space.title,
        C.solving.space.off,
        C.solving.group.betweenClues,
        C.solving.skipFinished.title,
        C.solving.skipFinished.on,
        C.solving.backspace.title,
        C.solving.footer,
      ]),
    ).toBe(true);
    const tag =
      /<button[^>]*aria-labelledby="solving-spaceSwitchesDirection-label"[^>]*>/.exec(
        html,
      )?.[0];
    expect(tag).toBeDefined();
    expect(tag).toContain('role="switch"');
    expect(tag).toContain('aria-checked="false"');
    expect(tag).toContain(
      'aria-describedby="solving-spaceSwitchesDirection-explanation"',
    );
    expect(html).toMatch(
      new RegExp(
        `id="solving-spaceSwitchesDirection-label"[^>]*>${escape(C.solving.space.title)}<`,
      ),
    );
    expect(html).toMatch(
      new RegExp(
        `id="solving-spaceSwitchesDirection-explanation"[^>]*>${escape(C.solving.space.off)}<`,
      ),
    );
  });

  it("Solving: still until touched, so no playback has started", () => {
    expect(html).not.toContain('data-playing="true"');
  });

  it("Appearance: System, Light, Dark with the scope footer", () => {
    expect(html).toContain(`aria-labelledby="appearance-mode-label"`);
    expect(page).toContain(C.appearance.footer);
  });

  it("Appearance: Colours by day then by night beside the mode, Studio chosen in each, OLED only by night, before the scope footer", () => {
    expect(
      inOrder(page, [
        C.appearance.mode,
        C.appearance.dark,
        C.appearance.day,
        C.appearance.studio,
        C.appearance.pink,
        C.appearance.night,
        C.appearance.studio,
        C.appearance.pink,
        C.appearance.oled,
        C.appearance.footer,
      ]),
    ).toBe(true);
    for (const row of ["day", "night"])
      expect(html).toMatch(
        new RegExp(
          `aria-labelledby="appearance-${row}-label"[^>]*>\\s*<button[^>]*aria-checked="true"[^>]*data-value="studio"`,
        ),
      );
    expect(html).not.toContain('data-value="straw"');
    expect(html).not.toContain('data-value="umber"');
    expect(html).toContain(`aria-label="${C.appearance.crosstopher}"`);
  });

  it("Keyboard: lists every shortcut in the catalog as keycaps, reactions linked to their section", () => {
    for (const s of SHORTCUTS) expect(page, s.id).toContain(s.label);
    expect(html).toMatch(/<kbd[^>]*>Tab<\/kbd>/);
    const link = new RegExp(
      `<a[^>]*href="#reactions"[^>]*>${escape(Copy.keyboard.shortcut.reactLink)}</a>`,
    );
    expect(html).toMatch(link);
  });

  it("Keyboard: the ⌘/ hint hides on a touch screen, where there is no keyboard to press it", () => {
    const hint = /<[^>]*data-shortcuts-hint[^>]*>/.exec(html)?.[0] ?? "";
    expect(hint).toContain("pointer-coarse:hidden");
  });

  it("Account: sign-out footer for an account, delete as text, never a filled button", () => {
    expect(page).toContain(C.account.signOutFooter);
    expect(html).not.toMatch(
      new RegExp(`bg-destructive[^"]*"[^>]*>${escape(C.account.delete)}`),
    );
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
  it("can sign in from Account, every way there is", () => {
    const { welcome } = Copy.arrival;
    expect(
      inOrder(text(render(GUEST)), [
        Copy.settings.account.guestExplanation,
        welcome.continueWith({ provider: "apple" }),
        welcome.continueWith({ provider: "discord" }),
        welcome.anotherWay,
        Copy.settings.account.signOutGuestFooter,
      ]),
    ).toBe(true);
    expect(text(render(ACCOUNT))).not.toContain(welcome.anotherWay);
  });

  const page = text(render(GUEST));

  it("names the guest account and its limits", () => {
    expect(page).toContain(C.account.guest);
    expect(page).toContain(C.profile.guestFooter);
    expect(page).toContain(C.reactions.guestFooter);
    expect(page).toContain(C.account.guestExplanation);
    expect(page).toContain(C.account.signOutGuestFooter);
  });

  it("offers no name editor and no account sign-out footer", () => {
    expect(page).not.toContain(` ${C.profile.edit} `);
    expect(page).not.toContain(C.account.signOutFooter);
  });
});

describe("Solving: the Backspace switch reads the browser's stored choice", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** SolvingSection under the real prefs provider, in a browser with this stored value. */
  function renderSolving(stored: "1" | "0" | null, coarse: boolean): string {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) =>
          key === "crossy:nav:backspace-into-previous-word" ? stored : null,
        setItem: () => {},
      },
      matchMedia: (query: string) => ({
        matches: query === "(pointer: coarse)" && coarse,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
    return renderToStaticMarkup(
      <NavPrefsProvider>
        <SolvingSection />
      </NavPrefsProvider>,
    );
  }

  function backspaceSwitch(html: string): string {
    return (
      /<button[^>]*aria-labelledby="solving-backspaceIntoPreviousWord-label"[^>]*>/.exec(
        html,
      )?.[0] ?? ""
    );
  }

  it("stored on: checked, with the on explanation", () => {
    const html = renderSolving("1", false);
    expect(backspaceSwitch(html)).toContain('aria-checked="true"');
    expect(text(html)).toContain(C.solving.backspace.on);
  });

  it("stored off on a touch device: unchecked, with the off explanation", () => {
    const html = renderSolving("0", true);
    expect(backspaceSwitch(html)).toContain('aria-checked="false"');
    expect(text(html)).toContain(C.solving.backspace.off);
  });

  it("nothing stored on a touch device: on, the NYT mobile default", () => {
    expect(backspaceSwitch(renderSolving(null, true))).toContain(
      'aria-checked="true"',
    );
  });
});

describe("Settings, signed out", () => {
  const html = render(null);
  const page = text(html);

  it("keeps the three local sections and says the rest plainly", () => {
    expect(page).toContain(C.signedOut);
    expect(page).toContain(C.solving.skipFilled.title);
    expect(page).toContain(C.appearance.system);
    expect(page).toContain(Copy.keyboard.shortcut.commandMenu);
    expect(page).not.toContain(Copy.common.signOut);
    expect(page).not.toContain(C.account.delete);
    expect(html).not.toContain('id="reactions"');
  });
});
