// @vitest-environment happy-dom
// Crews and Slop in the command menu of the production shell, over the same desk the sidebar reads.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Crew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { CommandMenuProvider } from "../commands/CommandMenuProvider";
import { MAYA, crew, person, show, stubApi } from "../crews/crews.test-util";
import type { Screen } from "../crews/crews.test-util";
import { CrewsDeskProvider } from "../crews/desk";
import { createMockIdentity } from "../identity";
import { crewHref, crewsHref, slopHref } from "../nav";
import type { Route } from "../nav";
import { AppShell } from "./AppShell";

const params = new URLSearchParams("api=http://api.test");
const bearer = {
  getToken: () => Promise.resolve("t"),
  refresh: () => Promise.resolve(null),
};
const sunday = crew({ crewId: "c1", name: "Sunday crew" });
const unnamed = crew({
  crewId: "c2",
  name: null,
  people: [person(MAYA), person("oskar"), person("ines")],
});

let screen: Screen | null = null;
let went: string[] = [];
afterEach(async () => {
  await screen?.close();
  screen = null;
  went = [];
  vi.unstubAllGlobals();
});

async function shell({
  route = { kind: "home" },
  features = ["crews", "slop"],
  crews = [sunday, unnamed],
}: {
  route?: Route;
  features?: readonly ("crews" | "slop")[];
  crews?: readonly Crew[] | null;
} = {}) {
  const api = stubApi(
    crews === null ? {} : { "GET /crews": { json: { crews } } },
  );
  const identity = createMockIdentity({
    features,
    initialSession: {
      userId: MAYA,
      displayName: "Maya",
      isAnonymous: false,
      avatarUrl: null,
      features,
    },
  });
  screen = await show(
    <CommandMenuProvider>
      <CrewsDeskProvider
        identity={identity}
        apiBase="http://api.test"
        bearer={bearer}
        epoch="1"
      >
        <AppShell
          route={route}
          params={params}
          navigate={(to) => went.push(to)}
          identity={identity}
          games={{ phase: "ready", data: [] }}
          reloadGames={() => {}}
        >
          <main />
        </AppShell>
      </CrewsDeskProvider>
    </CommandMenuProvider>,
  );
  return { api, screen };
}

const rows = () => [...document.querySelectorAll<HTMLElement>("[cmdk-item]")];
const row = (label: string) =>
  rows().find((r) => r.textContent?.startsWith(label));
const openMenu = () =>
  screen!.press(
    [...document.querySelectorAll<HTMLElement>("button")].find((b) =>
      b.textContent?.includes(Copy.shell.nav.search),
    )!,
  );
async function search(text: string) {
  const field = document.querySelector<HTMLInputElement>("[cmdk-input]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await screen!.settle();
}

const CREWS = Copy.command.crews.goTo;

describe("crews in the shell's command menu", () => {
  it("wait in one row, whose page opens one, on the sidebar's one read", async () => {
    const { api } = await shell();
    await openMenu();
    expect(row("Sunday crew")).toBeUndefined();
    await screen!.press(row(CREWS)!);
    expect(rows().map((r) => r.textContent)).toEqual([
      "Sunday crew",
      "Oskar and Ines",
      Copy.crews.all,
    ]);
    await screen!.press(row("Oskar and Ines")!);
    expect(went).toEqual([crewHref("c2", params)]);
    expect(api.calls.filter((c) => c === "GET /crews")).toHaveLength(1);
  });

  it("are found by name from the first page", async () => {
    await shell();
    await openMenu();
    await search("oskar");
    await screen!.press(row("Oskar and Ines")!);
    expect(went).toEqual([crewHref("c2", params)]);
  });

  it("lead to all of them from a crew's page, which is not itself listed", async () => {
    await shell({ route: { kind: "crews", crewId: "c1" } });
    await openMenu();
    await screen!.press(row(CREWS)!);
    expect(row("Sunday crew")).toBeUndefined();
    await screen!.press(row(Copy.crews.all)!);
    expect(went).toEqual([crewsHref(params)]);
  });

  it("have no row for an account without them, with none, or whose read failed", async () => {
    for (const over of [
      { features: [] },
      { crews: [] },
      { crews: null },
    ] as const) {
      await shell(over);
      await openMenu();
      expect(rows().length).toBeGreaterThan(0);
      expect(row(CREWS)).toBeUndefined();
      await screen!.close();
      screen = null;
    }
  });
});

describe("Slop in the shell's command menu", () => {
  it("opens the page where Slop is asked, for an account that has it", async () => {
    await shell();
    await openMenu();
    await screen!.press(row(Copy.command.nav.slop)!);
    expect(went).toEqual([slopHref(params)]);
  });

  it("has no row for an account without it", async () => {
    await shell({ features: ["crews"] });
    await openMenu();
    expect(row(CREWS)).toBeDefined();
    expect(row(Copy.command.nav.slop)).toBeUndefined();
  });
});
