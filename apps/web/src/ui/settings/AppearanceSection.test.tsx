// @vitest-environment happy-dom
// Appearance on the web (design/settings/UX.md, "Appearance"): light or dark, then Colours by day
// and Colours by night, chosen apart, the one that applies first. Crosstopher stands at the foot
// of the rows; five taps, each within two seconds of the last, unlock the hidden looks for this
// browser, and a long press on one offers to hide them again. His face is a stub here: the rig
// draws on a canvas this environment does not have.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { ThemeProvider } from "../useTheme";
import { OnStageProvider, useStageTaken } from "../arrivals/onStage";
import { AppearanceSection } from "./AppearanceSection";

vi.mock("../../crosstopher/LazyCrosstopher", () => ({
  LazyCrosstopher: (props: { expression?: string }) => (
    <span data-testid="face" data-expression={props.expression} />
  ),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const C = Copy.settings.appearance;
let host: HTMLDivElement;
let root: Root;
let clock = 0;

function mount(): void {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <ThemeProvider>
        <AppearanceSection now={() => clock} />
      </ThemeProvider>,
    ),
  );
}

function unmount(): void {
  act(() => root.unmount());
  host.remove();
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = "";
  clock = 10_000;
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
});

/** The options a Colours row lists, by its label's id. */
function options(row: "day" | "night"): string[] {
  const group = host.querySelector(
    `[aria-labelledby="appearance-${row}-label"]`,
  );
  return [...(group?.querySelectorAll("[data-value]") ?? [])].map((b) =>
    b.getAttribute("data-value")!,
  );
}

const him = (): HTMLButtonElement =>
  host.querySelector<HTMLButtonElement>(
    `button[aria-label="${C.crosstopher}"]`,
  )!;

function tap(after: number): void {
  clock += after;
  act(() => him().click());
}

describe("Appearance: Colours by day and by night, chosen apart", () => {
  it("lists each mode's looks: OLED and Dusk only by night, the hidden pair absent", () => {
    mount();
    expect(options("day")).toEqual(["studio", "pink", "library", "blueprint"]);
    expect(options("night")).toEqual([
      "studio",
      "pink",
      "library",
      "blueprint",
      "oled",
      "dusk",
    ]);
  });

  it("a Colours row wraps its looks onto more lines rather than running off a narrow screen", () => {
    mount();
    for (const row of ["day", "night"] as const) {
      const group = host.querySelector(
        `[aria-labelledby="appearance-${row}-label"]`,
      )!;
      expect(group.className).toContain("flex-wrap");
      // The row's control may shrink to the row's width, so the wrap can happen.
      expect(group.closest(".ml-auto")?.className).toContain("max-w-full");
    }
  });

  it("pink by day and OLED by night are stored apart", () => {
    mount();
    act(() =>
      host
        .querySelector<HTMLElement>(
          '[aria-labelledby="appearance-day-label"] [data-value="pink"]',
        )!
        .click(),
    );
    act(() =>
      host
        .querySelector<HTMLElement>(
          '[aria-labelledby="appearance-night-label"] [data-value="oled"]',
        )!
        .click(),
    );
    expect(localStorage.getItem("crossy-palette-day")).toBe("pink");
    expect(localStorage.getItem("crossy-palette-night")).toBe("oled");
  });

  it("leads with the row that applies: by night first when Dark is set, by day otherwise", () => {
    const order = () =>
      [...host.querySelectorAll("[id$='-label']")]
        .map((e) => e.id)
        .filter((id) => /day|night/.test(id));
    mount();
    expect(order()).toEqual(["appearance-day-label", "appearance-night-label"]);
    unmount();
    localStorage.setItem("crossy-theme", "dark");
    mount();
    expect(order()).toEqual(["appearance-night-label", "appearance-day-label"]);
  });
});

describe("Appearance: Crosstopher unlocks the hidden looks", () => {
  it("is a button with a plain label and nothing that gives it away", () => {
    mount();
    expect(him()).not.toBeNull();
    expect(him().getAttribute("aria-description")).toBeNull();
    expect(him().getAttribute("title")).toBeNull();
    expect(him().getAttribute("aria-describedby")).toBeNull();
  });

  it("the pair is absent until the fifth tap, and he grows uneasy, then looks away", () => {
    mount();
    const faces = [
      host.querySelector("[data-testid=face]")!.getAttribute("data-expression"),
    ];
    for (let i = 0; i < 4; i += 1) {
      tap(500);
      faces.push(
        host
          .querySelector("[data-testid=face]")!
          .getAttribute("data-expression"),
      );
      expect(options("day")).not.toContain("straw");
    }
    tap(500);
    faces.push(
      host.querySelector("[data-testid=face]")!.getAttribute("data-expression"),
    );
    expect(faces).toEqual([
      "watching",
      "curious",
      "side-eye",
      "worried",
      "shy",
      "away",
    ]);
    expect(options("day")).toEqual([
      "studio",
      "pink",
      "library",
      "blueprint",
      "straw",
      "umber",
    ]);
    expect(options("night")).toEqual([
      "studio",
      "pink",
      "library",
      "blueprint",
      "straw",
      "umber",
      "oled",
      "dusk",
    ]);
  });

  it("four taps and a pause do not count", () => {
    mount();
    for (let i = 0; i < 4; i += 1) tap(500);
    tap(2001);
    expect(options("day")).not.toContain("straw");
    expect(localStorage.getItem("crossy-palettes-unlocked")).not.toBe("1");
  });

  it("the unlock stays on this browser, and he keeps looking away while it does", () => {
    mount();
    for (let i = 0; i < 5; i += 1) tap(300);
    unmount();
    mount();
    expect(options("night")).toContain("umber");
    expect(
      host.querySelector("[data-testid=face]")!.getAttribute("data-expression"),
    ).toBe("away");
  });

  it("a long press on a hidden look offers to hide the pair, and Hide does", () => {
    localStorage.setItem("crossy-palettes-unlocked", "1");
    mount();
    const straw = host.querySelector<HTMLElement>(
      '[aria-labelledby="appearance-day-label"] [data-value="straw"]',
    )!;
    act(() => {
      straw.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    });
    expect(document.body.textContent).toContain(C.hideHidden.title);
    const hide = [...document.body.querySelectorAll("button")].find(
      (b) => b.textContent === C.hideHidden.confirm,
    )!;
    act(() => hide.click());
    expect(options("day")).toEqual(["studio", "pink", "library", "blueprint"]);
    expect(localStorage.getItem("crossy-palettes-unlocked")).toBe("0");
  });

  it("holding a hidden look for half a second offers the same, and does not choose it", () => {
    localStorage.setItem("crossy-palettes-unlocked", "1");
    vi.useFakeTimers();
    mount();
    const umber = host.querySelector<HTMLElement>(
      '[aria-labelledby="appearance-night-label"] [data-value="umber"]',
    )!;
    act(() => {
      umber.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => {
      umber.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
      umber.click();
    });
    expect(document.body.textContent).toContain(C.hideHidden.title);
    expect(localStorage.getItem("crossy-palette-night")).toBeNull();
  });

  it("a long press on a listed look offers nothing", () => {
    localStorage.setItem("crossy-palettes-unlocked", "1");
    mount();
    act(() => {
      host
        .querySelector<HTMLElement>(
          '[aria-labelledby="appearance-day-label"] [data-value="pink"]',
        )!
        .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    });
    expect(document.body.textContent).not.toContain(C.hideHidden.title);
  });
});

describe("Appearance: one Crosstopher per screen", () => {
  it("takes the stage while it is mounted, so the shell's mark steps aside, and gives it back when it goes", () => {
    let taken: boolean | null = null;
    function Mark() {
      taken = useStageTaken();
      return null;
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const page = (settings: boolean) => (
      <OnStageProvider>
        <Mark />
        <ThemeProvider>
          {settings && <AppearanceSection now={() => clock} />}
        </ThemeProvider>
      </OnStageProvider>
    );
    act(() => root.render(page(true)));
    expect(taken).toBe(true);
    act(() => root.render(page(false)));
    expect(taken).toBe(false);
  });
});
