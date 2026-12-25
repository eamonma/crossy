// The Solving section's Space switch drives the stored pref: it reads the stored value, and
// flipping it writes `crossy:nav:space`. Static markup cannot click, so the Switch is stubbed
// to hand back its props; calling its onCheckedChange is the flip.
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NavPrefsProvider } from "../useNavPrefs";
import { SolvingSection } from "./SolvingSection";

interface SwitchProps {
  readonly "aria-labelledby"?: string;
  readonly checked?: boolean;
  readonly onCheckedChange?: (on: boolean) => void;
}

const switches: SwitchProps[] = [];

vi.mock("@/components/ui/switch", () => ({
  Switch: (props: SwitchProps) => {
    switches.push(props);
    return null;
  },
}));

const SPACE_KEY = "crossy:nav:space";

function renderWith(stored: Record<string, string>): {
  html: string;
  space: SwitchProps | undefined;
  finished: SwitchProps | undefined;
  writes: [string, string][];
} {
  const writes: [string, string][] = [];
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => stored[key] ?? null,
      setItem: (key: string, value: string) => {
        writes.push([key, value]);
      },
    },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
  switches.length = 0;
  const html = renderToStaticMarkup(
    <NavPrefsProvider>
      <SolvingSection />
    </NavPrefsProvider>,
  );
  const space = switches.find(
    (s) => s["aria-labelledby"] === "solving-spaceSwitchesDirection-label",
  );
  const finished = switches.find(
    (s) => s["aria-labelledby"] === "solving-skipFinishedClues-label",
  );
  return { html, space, finished, writes };
}

describe("SolvingSection, the Space switch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is off for an unset browser: Space clears and advances by default", () => {
    expect(renderWith({}).space?.checked).toBe(false);
  });

  it("reads on when switch-direction is stored", () => {
    expect(renderWith({ [SPACE_KEY]: "switch-direction" }).space?.checked).toBe(
      true,
    );
  });

  it("flipping it writes the pref: on is switch-direction, off is clear-and-advance", () => {
    const { space, writes } = renderWith({});
    space?.onCheckedChange?.(true);
    space?.onCheckedChange?.(false);
    expect(writes).toEqual([
      [SPACE_KEY, "switch-direction"],
      [SPACE_KEY, "clear-and-advance"],
    ]);
  });
});

describe("SolvingSection, the Skip finished clues switch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is on for an unset browser, and off when 0 is stored", () => {
    expect(renderWith({}).finished?.checked).toBe(true);
    expect(
      renderWith({ "crossy:nav:skip-finished-clues": "0" }).finished?.checked,
    ).toBe(false);
  });

  it("flipping it writes its own key as 1 or 0", () => {
    const { finished, writes } = renderWith({});
    finished?.onCheckedChange?.(false);
    finished?.onCheckedChange?.(true);
    expect(writes).toEqual([
      ["crossy:nav:skip-finished-clues", "0"],
      ["crossy:nav:skip-finished-clues", "1"],
    ]);
  });
});

describe("SolvingSection, Replay", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is the same button over each of the three pictures", () => {
    const buttons = renderWith({}).html.match(
      /<button[^>]*>(?:(?!<\/button>).)*Replay<\/button>/g,
    );
    expect(buttons).toHaveLength(3);
    expect(new Set(buttons).size).toBe(1);
  });
});
