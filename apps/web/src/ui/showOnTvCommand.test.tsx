// @vitest-environment happy-dom
// Show on a TV from the command menu, in the production toolbar: the room door's own dialog, ready for
// the TV's code once the menu has closed, with Party mode inside it. Where the room cannot be shown on
// a TV, Party mode keeps its own row.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameStatus } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { SidebarMenu, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CommandMenu } from "../commands/CommandMenu";
import { CommandMenuEntry } from "../commands/CommandMenuEntry";
import { CommandMenuProvider } from "../commands/CommandMenuProvider";
import { show, stubApi } from "../crews/crews.test-util";
import type { Screen } from "../crews/crews.test-util";
import { GameToolbar } from "./GameToolbar";
import type { RoomAdmin } from "./GameToolbar";
import { NavPrefsProvider } from "./useNavPrefs";

const admin: RoomAdmin = {
  apiBase: "https://api.test",
  gameId: "g1",
  bearer: {
    getToken: () => Promise.resolve("t"),
    refresh: () => Promise.resolve(null),
  },
};

let screen: Screen;
const party = vi.fn();
beforeEach(() => {
  party.mockClear();
  stubApi({});
});
afterEach(async () => {
  await screen.close();
  vi.unstubAllGlobals();
});

async function room(
  status: GameStatus = "ongoing",
  wiring: RoomAdmin | null = admin,
) {
  screen = await show(
    <NavPrefsProvider>
      <CommandMenuProvider>
        <SidebarProvider>
          <TooltipProvider>
            <SidebarMenu>
              <CommandMenuEntry />
            </SidebarMenu>
            <GameToolbar
              title="Friday five"
              timer="1:00"
              members={[]}
              selfId={null}
              shareUrl={null}
              inviteCode={null}
              admin={wiring}
              roomActions={{
                status,
                spectator: false,
                sync: "live",
                emptyCount: 3,
                checkCount: 0,
                onCheckPuzzle: () => true,
                solo: true,
                voteOpen: false,
              }}
              onEnterParty={party}
              onBack={() => {}}
            />
            <CommandMenu />
          </TooltipProvider>
        </SidebarProvider>
      </CommandMenuProvider>
    </NavPrefsProvider>,
  );
}

const entry = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
    b.textContent?.includes(Copy.shell.nav.search),
  )!;
const row = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("[cmdk-item]")].find((r) =>
    r.textContent?.startsWith(label),
  );
const openMenu = async () => {
  await act(async () => entry().focus());
  await screen.press(entry());
};
const dialog = () =>
  document.querySelector<HTMLElement>("[data-part=show-on-tv-dialog]");

const TV = Copy.remote.tv.show;
const PARTY = Copy.command.game.party;

describe("Show on a TV in the command menu", () => {
  it("opens the toolbar's dialog with the keyboard in the code, and Party mode inside", async () => {
    await room();
    await openMenu();
    expect(row(PARTY)).toBeUndefined();
    await screen.press(row(TV)!);
    expect(document.querySelector("[cmdk-input]")).toBeNull();
    expect(dialog()).not.toBeNull();
    expect(document.activeElement?.tagName).toBe("INPUT");
    expect(dialog()!.contains(document.activeElement)).toBe(true);
    await screen.press(Copy.remote.tv.useThisScreen);
    expect(party).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();
  });

  it("stays for a solved room", async () => {
    await room("completed");
    await openMenu();
    expect(row(TV)).toBeDefined();
  });

  it("gives way to Party mode in an ended room, and where the toolbar cannot pair a TV", async () => {
    for (const [status, wiring] of [
      ["abandoned", admin],
      ["ongoing", null],
    ] as const) {
      party.mockClear();
      await room(status, wiring);
      await openMenu();
      expect(row(TV)).toBeUndefined();
      await screen.press(row(PARTY)!);
      expect(party).toHaveBeenCalledOnce();
      await screen.close();
    }
  });
});
