// @vitest-environment happy-dom
// The heading voice (TOKENS.md, Type): the serif appears once per page, as its name, at the
// masthead size; everything under it is sans. Headings opt into the serif themselves, so no
// global rule hands it to every h1-h3, and the system's dialog and sheet titles are sans.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SidebarProvider } from "@/components/ui/sidebar";
import { createMockIdentity } from "../identity";
import { CreateGame } from "./CreateGame";
import { Home } from "./Home";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const SESSION = {
  userId: "u1",
  displayName: "Ada Lovelace",
  isAnonymous: false,
  avatarUrl: null,
  provider: "discord",
} as const;

/** Every element set in the serif, by tag, and the h1's classes. */
function serif(html: string): string[] {
  return [...html.matchAll(/<(\w+)[^>]*class="[^"]*\bfont-display\b/g)].map(
    (m) => m[1] ?? "",
  );
}
function h1Classes(html: string): string[] {
  return (/<h1[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "").split(" ");
}
const MASTHEAD = ["font-display", "text-masthead", "font-normal"];

describe("the page titles take the masthead", () => {
  it("Home names the page in the serif at the masthead size, and nothing else in serif", () => {
    const html = renderToStaticMarkup(
      <SidebarProvider>
        <Home
          surface="games"
          apiBase="https://api.example"
          bearer={{
            getToken: () => Promise.resolve("t"),
            refresh: () => Promise.resolve(null),
          }}
          session={SESSION}
          games={{ phase: "ready", data: [] }}
          reloadGames={() => {}}
          onOpenGame={() => {}}
          onNewGame={() => {}}
          onCreate={() => {}}
          onCrew={() => {}}
          onAllCrews={() => {}}
          onAsked={() => {}}
        />
      </SidebarProvider>,
    );
    expect(h1Classes(html)).toEqual(expect.arrayContaining(MASTHEAD));
    expect(serif(html)).toEqual(["h1"]);
  });

  it("New game names the page in the serif at the masthead size", () => {
    const html = renderToStaticMarkup(
      <SidebarProvider>
        <CreateGame
          config={{
            supabaseUrl: "",
            supabasePublishableKey: "",
            apiBase: "https://api.example",
            guestsEnabled: false,
          }}
          identity={createMockIdentity({ initialSession: SESSION })}
          navigate={() => {}}
          params={new URLSearchParams()}
          inShell
        />
      </SidebarProvider>,
    );
    expect(h1Classes(html)).toEqual(expect.arrayContaining(MASTHEAD));
    expect(serif(html)).toEqual(["h1"]);
  });
});

describe("the system titles are sans", () => {
  let host: HTMLDivElement;
  let root: Root;

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  function mount(node: React.ReactNode): void {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root.render(node));
  }

  function titleClasses(slot: string): string[] {
    const el = document.querySelector(`[data-slot=${slot}]`);
    expect(el).not.toBeNull();
    return (el?.getAttribute("class") ?? "").split(" ");
  }

  it("DialogTitle is sans body semibold, never the serif", () => {
    mount(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Delete your account?</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    const cls = titleClasses("dialog-title");
    expect(cls).toEqual(
      expect.arrayContaining(["font-sans", "text-body", "font-semibold"]),
    );
    expect(cls).not.toContain("font-heading");
    expect(cls).not.toContain("font-display");
  });

  it("SheetTitle is sans body semibold, never the serif", () => {
    mount(
      <Sheet open>
        <SheetContent aria-describedby={undefined}>
          <SheetTitle>Clues</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    const cls = titleClasses("sheet-title");
    expect(cls).toEqual(
      expect.arrayContaining(["font-sans", "text-body", "font-semibold"]),
    );
    expect(cls).not.toContain("font-heading");
    expect(cls).not.toContain("font-display");
  });
});

describe("styles.css", () => {
  it("hands no heading element a font family: the serif is opted into, never inherited", () => {
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    const rules = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)];
    for (const [, selector = "", body = ""] of rules) {
      if (/(^|[\s,])h[1-6]\s*(,|$)/m.test(selector.trim()))
        expect(body, selector.trim()).not.toMatch(/font-family/);
    }
  });
});
