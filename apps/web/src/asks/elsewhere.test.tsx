// @vitest-environment happy-dom
// Being asked about a clue while on another page of the site, or on another tab (design/solve/ASKING.md A24):
// the message invitations have, and the tab's title. When it is up is invitationStore.test.ts.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskedRoom } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { SidebarProvider } from "@/components/ui/sidebar";
import { toast } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CrewsDeskProvider } from "../crews/desk";
import { crew, maya, show, stubApi } from "../crews/crews.test-util";
import type { Answers, Screen } from "../crews/crews.test-util";
import { InvitationsProvider } from "../crews/InvitationsProvider";
import { StayingToast } from "../crews/StayingToast";
import { SidebarWaiting } from "../crews/WaitingCount";
import { HIDDEN_EVERY_MS } from "../net/moments";
import { askBy, roomOf } from "./fixture";

vi.mock("@/components/ui/sonner", { spy: true });

const BEARER = {
  getToken: () => Promise.resolve("t"),
  refresh: () => Promise.resolve(null),
};
const greg = askBy("greg", 36, "down");
const ana = askBy("ana", 4, "across");
let page: Screen | null = null;
let asked: ReturnType<typeof vi.fn>;
let onHome: ReturnType<typeof vi.fn>;
let calls: string[];

async function open(
  rooms: () => readonly AskedRoom[],
  {
    answers = {},
    board = false,
    crews = true,
  }: { answers?: Answers; board?: boolean; crews?: boolean } = {},
): Promise<Screen> {
  ({ calls } = stubApi({
    "GET /asks": () => ({ json: { rooms: rooms() } }),
    "GET /crews": { json: { crews: [crew()] } },
    "GET /invitations": {
      json: { waiting: [], passed: [], ended: [], notices: [] },
    },
    ...answers,
  }));
  page = await show(
    <SidebarProvider>
      <TooltipProvider>
        <CrewsDeskProvider
          identity={maya(crews ? ["crews"] : [])}
          apiBase="https://api.test"
          bearer={BEARER}
          epoch="1"
        >
          <InvitationsProvider
            you="maya"
            guest={false}
            apiBase="https://api.test"
            bearer={BEARER}
            epoch="1"
            board={board}
            open={board ? "g9" : null}
            rooms={null}
            onRoom={vi.fn()}
            onCrew={vi.fn()}
            onWait={() => Promise.resolve(null)}
            onAsked={asked}
          >
            <SidebarWaiting onHome={vi.fn()} />
            <StayingToast onHome={onHome} />
          </InvitationsProvider>
        </CrewsDeskProvider>
      </TooltipProvider>
    </SidebarProvider>,
  );
  return page;
}
const message = () =>
  document.querySelector<HTMLElement>("[role=status] [data-asked]");
const look = async (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  await page!.settle();
};

beforeEach(() => {
  localStorage.clear();
  document.title = "Crossy";
  asked = vi.fn();
  onHome = vi.fn();
});
afterEach(async () => {
  if (page !== null) await look("visible");
  await page?.close();
  page = null;
  vi.unstubAllGlobals();
});

describe("A24 the message on other pages", () => {
  it("A18, A24: says who asked and the clue's own words, and pressing it goes there", async () => {
    const it = await open(() => [roomOf("g1", [greg])], {
      answers: { "POST /games/g1/asks/join": { json: { gameId: "g1" } } },
    });
    expect(message()?.textContent).toContain("Greg asked you about 36 Down");
    expect(message()?.textContent).toContain("Harbor sight at dawn");
    expect(document.activeElement).toBe(document.body);
    await it.press("Go to 36 Down");
    expect(asked).toHaveBeenCalledWith("g1", {
      number: 36,
      direction: "down",
      wasFilled: false,
    });
    expect(message()).toBeNull();
  });

  it("A24: a room they are not in has Join, and an account without crews is told too", async () => {
    const it = await open(() => [roomOf("g1", [greg], { inRoom: false })], {
      crews: false,
      answers: { "POST /games/g1/asks/join": { json: { gameId: "g1" } } },
    });
    await it.press(Copy.asking.home.join);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(calls).not.toContain("GET /invitations");
  });

  it("A19: too late says so, and the next answer takes the message away", async () => {
    let rooms = [roomOf("g1", [greg], { inRoom: false })];
    const it = await open(() => rooms, {
      answers: {
        "POST /games/g1/asks/join": () => {
          rooms = [];
          return { status: 409, json: { error: "ASK_ENDED", message: "" } };
        },
      },
    });
    await it.press(Copy.asking.home.join);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ message: Copy.asking.ended }),
    );
    expect(asked).not.toHaveBeenCalled();
    expect(message()).toBeNull();
  });

  it("A24: put away, the count stays, and a reload says nothing again", async () => {
    const it = await open(() => [roomOf("g1", [greg])]);
    await it.press(Copy.asking.home.putAside);
    expect(message()).toBeNull();
    expect(document.querySelector(".crew-count")?.textContent).toBe("1");
    expect(it.find("1 waiting for you on your home page")).toBeDefined();
    await it.close();
    await open(() => [roomOf("g1", [greg])]);
    expect(message()).toBeNull();
  });

  it("A24: several clues of one room are a number, and several rooms lead home", async () => {
    const it = await open(() => [roomOf("g1", [greg, ana])]);
    expect(message()?.textContent).toContain(
      "Greg and Ana asked you about 2 clues",
    );
    expect(it.find("Go to 36 Down")).toBeDefined();
    await it.close();
    localStorage.clear();
    const two = await open(() => [roomOf("g1", [greg]), roomOf("g2", [ana])]);
    expect(message()?.textContent).toContain("asked you about 2 clues");
    await two.press(Copy.asking.home.show);
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it("A24: nothing comes over a board, and the count says that another room waits", async () => {
    await open(() => [roomOf("g1", [greg])], { board: true });
    expect(message()).toBeNull();
    expect(document.querySelector(".crew-count")?.textContent).toBe("1");
  });
});

describe("A24 the tab", () => {
  it("A24: says so while nobody looks, and is itself again on looking", async () => {
    await open(() => [roomOf("g1", [greg])]);
    expect(document.title).toBe("Crossy");
    await look("hidden");
    expect(document.title).toBe(Copy.asking.tab);
    await look("visible");
    expect(document.title).toBe("Crossy");
    await page!.press(Copy.asking.home.putAside);
    await look("hidden");
    expect(document.title).toBe("Crossy");
  });

  it("A21: a muted room says nothing there", async () => {
    await open(() => [roomOf("g1", [greg], { muted: true })]);
    await look("hidden");
    expect(document.title).toBe("Crossy");
  });

  it("A24: somebody asks while the tab is hidden, and it is read and said within two minutes", async () => {
    let rooms: AskedRoom[] = [];
    await open(() => rooms);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      await look("hidden");
      expect(document.title).toBe("Crossy");
      rooms = [roomOf("g1", [greg])];
      vi.advanceTimersByTime(HIDDEN_EVERY_MS);
      await page!.settle();
      expect(document.title).toBe(Copy.asking.tab);
      await look("visible");
      expect(document.title).toBe("Crossy");
      expect(message()).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
