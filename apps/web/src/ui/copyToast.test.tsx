// @vitest-environment happy-dom
// The command menu's copy rows answer in a toast, because the row that caused the copy closed
// with the menu: a success names what went to the clipboard, a refused clipboard says so in a
// different toast, and copying the same thing again updates the toast in place, never stacks it.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { Toaster, dismissToasts } from "@/components/ui/sonner";
import { ThemeProvider } from "./useTheme";
import { copyWithToast } from "./copyToast";
import { roomCommands } from "./roomCommands";
import type { RoomCommandInput } from "./roomCommands";
import type { Command } from "../commands/types";
import { createRoomShareLink } from "../share/solvedShare";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const INVITE = "https://crossy.ing/ABCDEFGH";
const SOLVED =
  "https://crossy.ing/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

function menu(link = createRoomShareLink(INVITE, undefined)): Command[] {
  const input: RoomCommandInput = {
    heading: "Sunday",
    actions: null,
    hostHere: false,
    canEnd: false,
    link,
    inviteCode: "ABCDEFGH",
    canSystemShare: false,
    on: {
      confirmCheck: () => {},
      proposeCheck: () => {},
      endGame: () => {},
      copy: copyWithToast,
      share: () => {},
    },
  };
  return roomCommands(input);
}

const writeText = vi.fn<(text: string) => Promise<void>>();
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  writeText.mockReset();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <ThemeProvider>
        <Toaster />
      </ThemeProvider>,
    ),
  );
});

afterEach(() => {
  act(() => dismissToasts());
  act(() => root.unmount());
  host.remove();
});

/** Pick a row the way the menu does, then let the clipboard and Sonner settle. */
async function pick(id: string, commands = menu()): Promise<void> {
  const row = commands.find((c) => c.id === id);
  if (row === undefined || !("run" in row) || row.run === undefined)
    throw new Error(`no ${id}`);
  await act(async () => {
    row.run!();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function toasts(): string[] {
  return [...document.querySelectorAll("[data-sonner-toast]")].map(
    (el) => el.textContent ?? "",
  );
}

describe("the command menu's copy rows answer in a toast", () => {
  it("Copy invite link copies the link and says so", async () => {
    writeText.mockResolvedValue(undefined);
    await pick("room.copyLink");
    expect(writeText).toHaveBeenCalledWith(INVITE);
    expect(toasts()).toEqual([Copy.room.share.linkCopied]);
  });

  it("Copy invite code copies the code and says so", async () => {
    writeText.mockResolvedValue(undefined);
    await pick("room.copyCode");
    expect(writeText).toHaveBeenCalledWith("ABCDEFGH");
    expect(toasts()).toEqual([Copy.room.share.codeCopied]);
  });

  it("a solved room's copy row says a link was copied, true whichever link it passed on", async () => {
    writeText.mockResolvedValue(undefined);
    await pick(
      "room.copyLink",
      menu(createRoomShareLink(INVITE, () => Promise.resolve(SOLVED))),
    );
    expect(writeText).toHaveBeenCalledWith(SOLVED);
    expect(toasts()).toEqual([Copy.share.link.copied]);
  });

  it("a refused clipboard gets its own toast, not the success", async () => {
    writeText.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    await pick("room.copyLink");
    expect(toasts()).toEqual([Copy.common.errors.clipboard]);
  });

  it("copying the same thing twice updates the one toast rather than stacking a twin", async () => {
    writeText.mockResolvedValue(undefined);
    await pick("room.copyLink");
    await pick("room.copyLink");
    expect(toasts()).toEqual([Copy.room.share.linkCopied]);
  });

  it("two refusals in a row stay one toast", async () => {
    writeText.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    await pick("room.copyLink");
    await pick("room.copyCode");
    expect(toasts()).toEqual([Copy.common.errors.clipboard]);
  });
});
