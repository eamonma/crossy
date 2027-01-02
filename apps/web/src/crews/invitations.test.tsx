// @vitest-environment happy-dom
// Invitations on the pages they show on, against canned answers: what each says, what each button asks,
// and what stays unsaid. Where they show is vectors/crews/placement.json; when they are asked for is
// invitationStore.test.ts.
import { act, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import type {
  Crew,
  EndedInvitation,
  Invitations,
  WaitingInvitation,
} from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { toast } from "@/components/ui/sonner";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CrewsDeskProvider } from "./desk";
import { FinishOffer, useStandAtFinish } from "./FinishOffer";
import type { FinishedRoom } from "./FinishOffer";
import {
  CrewNotices,
  InvitationBand,
  PassedInvitations,
  useStandAtHome,
} from "./HomeInvitations";
import { InvitationsProvider } from "./InvitationsProvider";
import type { AnyInvitation } from "./invitationStore";
import { sayInvitation } from "./invitationWords";
import { StayingToast } from "./StayingToast";
import { SidebarWaiting } from "./WaitingCount";
import { crew, maya, person, show, stubApi } from "./crews.test-util";
import type { Answers, Screen } from "./crews.test-util";

vi.mock("@/components/ui/sonner", { spy: true });

let screen: Screen | null = null;
afterEach(async () => {
  await screen?.close();
  screen = null;
  vi.unstubAllGlobals();
});

const people = [
  person("theo"),
  person("priya"),
  person("maya", { asked: false }),
];
const puzzle = {
  gameId: "g1",
  title: "Second Breakfast",
  rows: 1,
  cols: 3,
  mask: ["..#"],
  here: ["theo"] as readonly string[] | null,
  filled: null,
};
const invited = (over: object = {}): WaitingInvitation =>
  ({
    invitationId: "i1",
    kind: "puzzle",
    askedAt: "2026-12-22T20:00:00.000Z",
    toast: true,
    fromGameId: null,
    askedBy: { userId: "theo", name: "Theo", inCrew: true },
    crew: { crewId: "c1", name: "Sunday crew", people },
    game: puzzle,
    wait: null,
    ...over,
  }) as WaitingInvitation;
const asked = (over: object = {}): WaitingInvitation =>
  invited({
    invitationId: "q1",
    kind: "crew",
    game: null,
    crew: {
      crewId: "c1",
      name: "Sunday crew",
      people: [
        person("theo"),
        person("priya"),
        person("maya", { asked: true, joinedAt: null }),
      ],
    },
    ...over,
  });
/** Theo is having a puzzle made, and nobody may read about what yet. */
const making = (wait: object = {}, over: object = {}): WaitingInvitation =>
  invited({
    invitationId: "w1",
    kind: "wait",
    game: null,
    wait: {
      waitingRoomId: "room",
      size: 15,
      level: "medium",
      words: null,
      here: ["theo"],
      ...wait,
    },
    ...over,
  });
const over = (how: object): EndedInvitation =>
  ({
    ...invited({ invitationId: "e1" }),
    ...how,
  }) as unknown as EndedInvitation;
const list = (some: Partial<Invitations>) => ({
  json: { waiting: [], passed: [], ended: [], notices: [], ...some },
});

function Home() {
  const page = useRef<HTMLDivElement>(null);
  useStandAtHome(page);
  return (
    <div ref={page}>
      <InvitationBand />
      <CrewNotices />
      <PassedInvitations />
    </div>
  );
}
const BEARER = {
  getToken: () => Promise.resolve("t"),
  refresh: () => Promise.resolve(null),
};
const went = {
  asked: vi.fn(),
  room: vi.fn(),
  crew: vi.fn(),
  wait: vi.fn((): Promise<string | null> => Promise.resolve(null)),
};
async function open(
  node: React.ReactNode,
  answers: Answers,
  board = false,
  reader = maya(),
): Promise<{ page: Screen; calls: string[] }> {
  const { calls } = stubApi({
    "GET /crews": { json: { crews: [crew()] } },
    "PATCH /invitations/i1": { status: 204 },
    "PATCH /invitations/q1": { status: 204 },
    "PATCH /invitations/e1": { status: 204 },
    "PATCH /invitations/w1": { status: 204 },
    ...answers,
  });
  screen = await show(
    <SidebarProvider>
      <TooltipProvider>
        <CrewsDeskProvider
          identity={reader}
          apiBase="https://api.test"
          bearer={BEARER}
          epoch="1"
        >
          <InvitationsProvider
            you="maya"
            guest={false}
            apiBase="https://api.test"
            bearer={BEARER}
            open={null}
            rooms={null}
            onAsked={went.asked}
            epoch="1"
            board={board}
            onRoom={went.room}
            onCrew={went.crew}
            onWait={went.wait}
          >
            {node}
            <SidebarWaiting onHome={vi.fn()} />
            <StayingToast onHome={vi.fn()} />
          </InvitationsProvider>
        </CrewsDeskProvider>
      </TooltipProvider>
    </SidebarProvider>,
  );
  return { page: screen, calls };
}
const said = (page: Screen) => page.text().replace(/\s+/g, " ");

describe("home", () => {
  it("says how full the board is, in words, and nothing where the server does not", () => {
    const line = (filled: unknown): string =>
      sayInvitation(
        invited({ game: { ...puzzle, filled } }) as AnyInvitation,
        "maya",
      ).line;
    const before = "For Sunday crew. Theo is solving now.";
    expect(line(null)).toBe(before);
    for (const [part, words] of [
      ["quarter", "About a quarter filled in."],
      ["third", "About a third filled in."],
      ["half", "About half filled in."],
      ["twoThirds", "About two thirds filled in."],
      ["threeQuarters", "About three quarters filled in."],
      ["nearly", "Nearly done."],
    ])
      expect(line(part)).toBe(`${before} ${words}`);
    expect(
      sayInvitation(
        invited({
          game: { ...puzzle, here: null, filled: "third" },
        }) as AnyInvitation,
        "maya",
      ).line,
    ).toBe("For Sunday crew. About a third filled in.");
  });

  it("says who started what, for whom and who is there, with your chair in gold", async () => {
    const { page } = await open(<Home />, {
      "GET /invitations": list({ waiting: [invited()] }),
    });
    expect(said(page)).toContain("Theo started Second Breakfast");
    expect(said(page)).toContain("For Sunday crew. Theo is solving now.");
    expect(page.host.querySelectorAll('[data-chair="yours"]')).toHaveLength(1);
    // Home has no toast.
    expect(page.host.querySelector(".crew-stay")).toBeNull();
  });

  it("leaves out who is in the room when that is not known, and when nobody is", async () => {
    for (const here of [null, []]) {
      const { page } = await open(<Home />, {
        "GET /invitations": list({
          waiting: [invited({ game: { ...puzzle, here } })],
        }),
      });
      expect(said(page)).not.toContain("in the room");
      expect(said(page)).not.toMatch(/nobody|no one/i);
      await page.close();
      screen = null;
    }
  });

  it("joins a puzzle and goes to its room", async () => {
    const { page, calls } = await open(<Home />, {
      "GET /invitations": list({ waiting: [invited()] }),
      "POST /invitations/i1/join": { json: { gameId: "g1", role: "solver" } },
    });
    await page.press("Join puzzle");
    expect(calls).toContain("POST /invitations/i1/join");
    expect(went.room).toHaveBeenCalledWith("g1");
  });

  it("asks into a crew by whoever asked, and what joining means", async () => {
    const { page } = await open(<Home />, {
      "GET /invitations": list({ waiting: [asked()] }),
      "POST /invitations/q1/join": { json: { crewId: "c1" } },
    });
    expect(said(page)).toContain("Theo invited you to Sunday crew");
    expect(said(page)).toContain("With Priya. You’ll get an invitation");
    await page.press("Join crew");
    expect(went.crew).toHaveBeenCalledWith("c1");
  });

  it("keeps the chair when whoever asked has left, and when their account is gone", async () => {
    const theoLeft = asked({
      askedBy: { userId: "theo", name: "Theo", inCrew: false },
      crew: { crewId: "c1", name: "Sunday crew", people: [person("priya")] },
    });
    const { page } = await open(<Home />, {
      "GET /invitations": list({ waiting: [theoLeft] }),
    });
    expect(said(page)).toContain("You’re invited to Sunday crew");
    expect(said(page)).toContain("Theo invited you, then left the crew.");
    await page.close();
    screen = null;
    const again = await open(<Home />, {
      "GET /invitations": list({ waiting: [asked({ askedBy: null })] }),
    });
    expect(said(again.page)).toContain("You’re invited to Sunday crew");
    expect(said(again.page)).not.toContain("asked you and");
  });

  it("INV-6: solved without the reader, says who and how long, with no way in and no letter", async () => {
    const { page, calls } = await open(<Home />, {
      "GET /invitations": list({
        ended: [
          over({
            how: "solved",
            solve: { seconds: 2460, by: ["theo"], others: 2 },
          }),
        ],
      }),
    });
    expect(said(page)).toContain("While you were away");
    expect(said(page)).toContain("Theo and 2 others finished in 41 minutes.");
    expect(page.find("Join puzzle")).toBeUndefined();
    expect(page.find(/replay/i)).toBeUndefined();
    expect(page.host.querySelector(".crew-count")).toBeNull();
    // Said once, and the server is told so.
    expect(calls).toContain("PATCH /invitations/e1");
    await page.press("Done");
    expect(said(page)).not.toContain("While you were away");
  });

  it("says that a room was closed unsolved, by whom if they are in the crew", async () => {
    const { page } = await open(<Home />, {
      "GET /invitations": list({
        ended: [over({ how: "closed", closedBy: "theo" })],
      }),
    });
    expect(said(page)).toContain("Second Breakfast was closed");
    expect(said(page)).toContain(
      "Theo closed the room before the puzzle was solved.",
    );
  });

  it("keeps what somebody said Not now to, with how long for", async () => {
    const { page } = await open(<Home />, {
      "GET /invitations": list({
        passed: [
          { ...asked(), keptUntil: "2027-01-21T12:00:00.000Z" } as never,
        ],
      }),
      "POST /invitations/q1/join": { json: { crewId: "c1" } },
    });
    expect(page.find("Join crew")).toBeUndefined();
    await page.press("You chose Not now for Sunday crew");
    expect(said(page)).toContain("Expires January 21");
    await page.press("Join crew");
    expect(went.crew).toHaveBeenCalledWith("c1");
  });

  it("says once that a crew went quiet, and either answer is about the reader alone", async () => {
    let sent: unknown;
    const { page } = await open(<Home />, {
      "GET /invitations": list({
        notices: [
          {
            kind: "quiet",
            crew: { crewId: "c1", name: "Sunday crew", people },
          },
        ],
      }),
      "PATCH /crews/c1/me": (body) => {
        sent = body;
        return { status: 204 };
      },
    });
    expect(said(page)).toContain("Invitations from Sunday crew are paused");
    await page.press("Turn invitations on");
    expect(sent).toEqual({ invitations: "on" });
  });

  it.each(["Turn invitations on", "Keep invitations paused"])(
    "says why when %s did not go through, and keeps the question",
    async (answer) => {
      const { page } = await open(<Home />, {
        "GET /invitations": list({
          notices: [
            {
              kind: "quiet",
              crew: { crewId: "c1", name: "Sunday crew", people },
            },
          ],
        }),
        "PATCH /crews/c1/me": { status: 500 },
      });
      await page.press(answer);
      expect(toast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          tone: "error",
          message: Copy.common.errors.network,
        }),
      );
      expect(page.find(answer)).toBeDefined();
    },
  );
});

describe("a puzzle being made", () => {
  it("says who is making one and who waits, and what about only once the words may be read", async () => {
    const { page } = await open(<Home />, {
      "GET /invitations": list({ waiting: [making()] }),
    });
    expect(said(page)).toContain("Theo is making a puzzle");
    expect(said(page)).toContain(
      "For Sunday crew. Theo is in the waiting room.",
    );
    expect(said(page)).not.toContain("About");
    // Whoever makes the puzzles lies on the table, where a pattern would.
    await waitFor(() =>
      expect(
        page.host.querySelector(".crew-top .slop-mascot[data-still]"),
      ).not.toBeNull(),
    );
    expect(page.host.querySelectorAll('[data-chair="yours"]')).toHaveLength(1);
    expect(page.host.querySelectorAll('[data-chair="up"]')).toHaveLength(1);
    await page.close();
    screen = null;

    const read = await open(<Home />, {
      "GET /invitations": list({
        waiting: [making({ words: "a pigeon's five year plan", here: [] })],
      }),
    });
    expect(said(read.page)).toContain(
      "For Sunday crew. About “a pigeon’s five year plan”.",
    );
    expect(said(read.page)).not.toContain("waiting room");
  });

  it("joins, and goes to the waiting room, or to the game when that has landed", async () => {
    const { page } = await open(<Home />, {
      "GET /invitations": list({ waiting: [making()] }),
      "POST /invitations/w1/join": { json: { waitingRoomId: "room" } },
    });
    await page.press("Join puzzle");
    expect(went.wait).toHaveBeenCalledWith("room");
    await page.close();
    screen = null;
    const landed = await open(<Home />, {
      "GET /invitations": list({ waiting: [making()] }),
      "POST /invitations/w1/join": { json: { gameId: "g7", role: "solver" } },
    });
    await landed.page.press("Join puzzle");
    expect(went.room).toHaveBeenCalledWith("g7");
  });

  it("says that a puzzle was never made, and why the waiting room did not open", async () => {
    const { page } = await open(<Home />, {
      "GET /invitations": list({ waiting: [making()] }),
      "POST /invitations/w1/join": {
        status: 409,
        json: { error: "INVITATION_ENDED", message: "", how: "neverMade" },
      },
    });
    await page.press("Join puzzle");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ message: "The puzzle was never made." }),
    );
    await page.close();
    screen = null;
    went.wait.mockResolvedValueOnce("Couldn’t reach Crossy.");
    const lost = await open(<Home />, {
      "GET /invitations": list({ waiting: [making()] }),
      "POST /invitations/w1/join": { json: { waitingRoomId: "room" } },
    });
    await lost.page.press("Join puzzle");
    expect(toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: "Couldn’t reach Crossy." }),
    );
  });

  it("goes below the rooms with Not now, and back with Undo", async () => {
    const sent: unknown[] = [];
    let mine = list({ waiting: [making()] });
    const { page } = await open(<Home />, {
      "GET /invitations": () => mine,
      "PATCH /invitations/w1": (body) => {
        sent.push(body);
        const { mark } = body as { mark: string };
        const passed = { ...making(), keptUntil: null };
        if (mark === "passed") mine = list({ passed: [passed as never] });
        if (mark === "waiting") mine = list({ waiting: [making()] });
        return { status: 204 };
      },
    });
    await page.press("Not now");
    await page.press("You chose Not now for Theo’s puzzle");
    expect(said(page)).toContain("You can join until the puzzle is solved.");
    const { action } = vi.mocked(toast).mock.lastCall![0];
    await act(async () => action!.onPress());
    await page.settle();
    expect(page.find("Not now")).toBeDefined();
    expect(sent).toContainEqual({ mark: "passed" });
    expect(sent.at(-1)).toEqual({ mark: "waiting" });
  });

  it("says why when Undo did not go through", async () => {
    const { page } = await open(<Home />, {
      "GET /invitations": list({ waiting: [making()] }),
      "PATCH /invitations/w1": (body) => ({
        status: (body as { mark: string }).mark === "passed" ? 204 : 500,
      }),
    });
    await page.press("Not now");
    const { action } = vi.mocked(toast).mock.lastCall![0];
    await act(async () => action!.onPress());
    await page.settle();
    expect(toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tone: "error",
        message: Copy.common.errors.network,
      }),
    );
  });

  it("becomes the puzzle's invitation where it stands", async () => {
    let mine = list({ waiting: [making()] });
    const { page } = await open(<Home />, { "GET /invitations": () => mine });
    mine = list({ waiting: [invited({ invitationId: "w1" })] });
    await act(async () => void window.dispatchEvent(new Event("online")));
    await page.settle();
    expect(said(page)).toContain("Theo started Second Breakfast");
    expect(said(page)).not.toContain("is making a puzzle");
  });

  it("is one toast on other pages, and what follows a finish", async () => {
    const { page } = await open(null, {
      "GET /invitations": list({ waiting: [making()] }),
      "POST /invitations/w1/join": { json: { waitingRoomId: "room" } },
    });
    expect(page.host.querySelector(".crew-stay")?.textContent).toContain(
      "Theo is making a puzzle",
    );
    await page.press("Join puzzle");
    expect(went.wait).toHaveBeenLastCalledWith("room");
  });
});

describe("other pages", () => {
  it("have one toast, which the cross puts aside while the count stays", async () => {
    const { page, calls } = await open(null, {
      "GET /invitations": list({ waiting: [invited()] }),
    });
    expect(page.host.querySelector(".crew-stay")).not.toBeNull();
    await page.press("Hide. The invitation stays on your home page.");
    expect(page.host.querySelector(".crew-stay")).toBeNull();
    expect(page.host.querySelector(".crew-count")?.textContent).toBe("1");
    expect(calls).toContain("PATCH /invitations/i1");
  });

  it("send several home in one toast", async () => {
    const { page } = await open(null, {
      "GET /invitations": list({ waiting: [invited(), asked()] }),
    });
    expect(said(page)).toContain("2 invitations");
    expect(page.find("Show invitations")).toBeDefined();
    expect(page.find("Join puzzle")).toBeUndefined();
  });

  it("have nothing over a board but the count", async () => {
    const { page } = await open(
      null,
      { "GET /invitations": list({ waiting: [invited()] }) },
      true,
    );
    expect(page.host.querySelector(".crew-stay")).toBeNull();
    expect(page.host.querySelector(".crew-count")?.textContent).toBe("1");
  });
});

describe("a finish", () => {
  const seat = (userId: string, role: "host" | "solver" | "spectator") => ({
    userId,
    name: userId[0]!.toUpperCase() + userId.slice(1),
    avatarUrl: null,
    color: "#000001",
    role,
  });
  const room = (some: Partial<FinishedRoom> = {}): FinishedRoom => ({
    gameId: "g0",
    title: "Tuesday Mini",
    completedAt: "2026-12-22T19:00:00.000Z",
    mask: ["..#"],
    people: [
      seat("maya", "host"),
      seat("theo", "solver"),
      seat("guest", "spectator"),
    ],
    crew: null,
    ...some,
  });
  const next = vi.fn();
  function Finish({
    it: finished,
    playing,
  }: {
    it: FinishedRoom;
    playing: boolean;
  }) {
    useStandAtFinish(finished, playing);
    // The endgame draws what stands under it only once the titles are over.
    return playing ? null : (
      <FinishOffer
        room={finished}
        you="maya"
        onCrewIs={vi.fn()}
        onNext={next}
        onCrew={went.crew}
      />
    );
  }

  it("offers the next puzzle to the people who solved this one, and to no spectator", async () => {
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /crews": crews(),
      "GET /invitations": list({}),
    });
    expect(said(page)).toContain("Make a crew with Theo");
    expect(said(page)).toContain("everyone else gets an invitation.");
    expect(said(page)).not.toContain("Guest");
    await page.press("Choose next puzzle");
    expect(next).toHaveBeenCalledWith({ afterGameId: "g0" });
  });

  /** The reader's crews, and a room somebody new was in. */
  const crews = (...some: Crew[]) => ({ json: { crews: some } });
  const duo = (over: Partial<Crew> = {}) =>
    crew({ people: [person("maya"), person("theo")], ...over });
  const withOskar = room({
    people: [
      seat("maya", "host"),
      seat("theo", "solver"),
      seat("oskar", "solver"),
      seat("guest", "spectator"),
    ],
  });
  const oskarAsked = person("oskar", { asked: true, joinedAt: null });
  /** The ways on in the last row. The puzzle's own is above it (finishPuzzle.test.tsx). */
  const primary = (page: Screen) =>
    [
      ...[...page.host.querySelectorAll(".crew-finish")]
        .at(-1)!
        .querySelectorAll("button"),
    ].map((one) => one.textContent);
  /** The room's own crew, as the room says it. */
  const has = (one: Crew) => ({ ...one, canRemovePuzzle: false });

  it("offers the crew these people are, and gives that crew the room", async () => {
    const sent: unknown[] = [];
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /invitations": list({}),
      "GET /crews": crews(duo()),
      "POST /crews/c1/people": (body) => {
        sent.push(body);
        return { json: { crew: duo() } };
      },
    });
    expect(said(page)).toContain("Solve another puzzle with Sunday crew?");
    expect(primary(page)).toEqual(["Choose next puzzle"]);
    await page.press("Choose next puzzle");
    expect(next).toHaveBeenLastCalledWith({ crewId: "c1" });
    expect(sent).toEqual([{ fromGameId: "g0", people: [] }]);
  });

  it("covers nothing, so there is nothing to put away", async () => {
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /invitations": list({}),
      "GET /crews": crews(duo()),
    });
    expect(page.find(/close|hide/i)).toBeUndefined();
  });

  it("shows an invitation that follows the finish in the same place", async () => {
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /crews": crews(duo()),
      "GET /invitations": list({ waiting: [invited({ fromGameId: "g0" })] }),
    });
    expect(said(page)).toContain("Theo started Second Breakfast");
    expect(said(page)).not.toContain("Solve another puzzle");
  });

  it("offers the crew when one of its people is missing, and tells it nothing of the room", async () => {
    const { page, calls } = await open(<Finish it={room()} playing={false} />, {
      "GET /invitations": list({}),
      "GET /crews": crews(crew({ name: null })),
    });
    expect(said(page)).toContain("Solve another puzzle with Theo and Priya?");
    await page.press("Choose next puzzle");
    expect(next).toHaveBeenLastCalledWith({
      crewId: "c1",
      afterGameId: "g0",
    });
    expect(calls).not.toContain("POST /crews/c1/people");
  });

  it("offers to add whoever is extra, and then the next puzzle with all of them", async () => {
    const sent: unknown[] = [];
    let mine = duo({ name: null });
    const { page } = await open(<Finish it={withOskar} playing={false} />, {
      "GET /invitations": list({}),
      "GET /crews": () => crews(mine),
      "POST /crews/c1/people": (body) => {
        sent.push(body);
        mine = duo({ name: null, people: [...mine.people, oskarAsked] });
        return { json: { crew: mine } };
      },
    });
    expect(said(page)).toContain("Add Oskar to your crew with Theo?");
    expect(said(page)).toContain("Oskar gets an invitation to the crew.");
    expect(said(page)).not.toContain("Guest");
    expect(primary(page)).toEqual([
      "Add Oskar",
      "Choose next puzzle",
      "Make a new crew",
    ]);
    await page.press("Add Oskar");
    expect(sent).toEqual([{ fromGameId: "g0", people: ["oskar"] }]);
    expect(said(page)).toContain("Solve another puzzle with Theo and Oskar?");
    expect(said(page)).toContain("Invitation sent to Oskar.");
    // The button that was pressed has gone, and the keyboard goes to the next one.
    expect(document.activeElement?.textContent).toBe("Choose next puzzle");
    await page.press("Choose next puzzle");
    expect(next).toHaveBeenLastCalledWith({ crewId: "c1" });
  });

  it("names a crew that has a name, and counts several new people on the button", async () => {
    const { page } = await open(
      <Finish
        it={room({
          people: [...withOskar.people, seat("lena", "solver")],
          crew: has(duo()),
        })}
        playing={false}
      />,
      { "GET /invitations": list({}), "GET /crews": crews(duo()) },
    );
    expect(said(page)).toContain("Add Oskar and Lena to Sunday crew?");
    expect(said(page)).toContain(
      "Each new person gets an invitation to the crew.",
    );
    expect(primary(page)[0]).toBe("Add 2 people");
  });

  it("offers a crew's own room its crew when the crews cannot be read", async () => {
    const { page } = await open(
      <Finish it={{ ...withOskar, crew: has(duo()) }} playing={false} />,
      {
        "GET /invitations": list({}),
        "GET /crews": { status: 503 },
      },
    );
    expect(said(page)).toContain("Add Oskar to Sunday crew?");
  });

  it("adds somebody to a crew the reader is alone in, which has no name and nobody to name", async () => {
    const mine = crew({ name: null, people: [person("maya")] });
    const { page } = await open(
      <Finish it={{ ...room(), crew: has(mine) }} playing={false} />,
      { "GET /invitations": list({}), "GET /crews": crews(mine) },
    );
    expect(said(page)).toContain("Add Theo to your crew?");
  });

  it("says who could not be added and gives no reason, and offers the crew all the same", async () => {
    const { page } = await open(<Finish it={withOskar} playing={false} />, {
      "GET /invitations": list({}),
      "GET /crews": crews(duo()),
      "POST /crews/c1/people": { json: { crew: duo() } },
    });
    await page.press("Add Oskar");
    expect(document.querySelector("[role=alert]")?.textContent).toBe(
      "Couldn’t invite Oskar to the crew.",
    );
    expect(primary(page)).toEqual(["Choose next puzzle", "Make a new crew"]);
  });

  it("keeps the offer when adding fails, and says why", async () => {
    const { page } = await open(<Finish it={withOskar} playing={false} />, {
      "GET /invitations": list({}),
      "GET /crews": crews(duo()),
      "POST /crews/c1/people": {
        status: 422,
        json: { error: "CREW_FULL", message: "" },
      },
    });
    await page.press("Add Oskar");
    expect(document.querySelector("[role=alert]")?.textContent).toBe(
      "This crew is full.",
    );
    expect(primary(page)[0]).toBe("Add Oskar");
    expect(document.activeElement?.textContent).toBe("Add Oskar");
  });

  it("offers nobody a chair in a crew with too few", async () => {
    const twelve = Array.from({ length: 10 }, (_, i) => person(`extra${i}`));
    const { page } = await open(
      <Finish
        it={{
          ...withOskar,
          crew: has(duo({ people: [...duo().people, ...twelve] })),
        }}
        playing={false}
      />,
      { "GET /invitations": list({}), "GET /crews": crews() },
    );
    expect(said(page)).toContain("Solve another puzzle with Sunday crew?");
    expect(primary(page)).toEqual(["Choose next puzzle"]);
  });

  it("makes a new crew all the same, and says which crew these people nearly are", async () => {
    let sent: unknown;
    const { page } = await open(<Finish it={withOskar} playing={false} />, {
      "GET /invitations": list({}),
      "GET /crews": crews(duo()),
      "POST /crews": (body) => {
        sent = body;
        return { status: 201, json: { crew: crew({ crewId: "made" }) } };
      },
    });
    await page.press("Make a new crew");
    expect(said(page)).toContain(
      "You already have a crew with most of these people: Sunday crew.",
    );
    await page.press("Leave Oskar out");
    expect(said(page)).toContain(
      "You already have a crew with these people: Sunday crew.",
    );
    expect(page.find("Make a crew")).toHaveProperty("disabled", true);
    await page.press("Include Oskar");
    await page.press("Make a crew");
    expect(sent).toEqual({
      name: null,
      fromGameId: "g0",
      people: ["theo", "oskar"],
    });
  });

  it("says nothing of a near crew when these people have none", async () => {
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /invitations": list({}),
      "GET /crews": crews(),
    });
    await page.press("Make a crew");
    expect(said(page)).not.toContain("You already have a crew");
  });

  it("shows the next puzzle of the crew these people are, though the room is not that crew's", async () => {
    const { page } = await open(<Finish it={withOskar} playing={false} />, {
      "GET /crews": crews(duo()),
      "GET /invitations": list({ waiting: [invited()] }),
    });
    expect(said(page)).toContain("Theo started Second Breakfast");
    expect(page.host.querySelector(".crew-count")).toBeNull();
  });

  it("offers nothing to someone who solved alone", async () => {
    const { page } = await open(
      <Finish it={room({ people: [seat("maya", "host")] })} playing={false} />,
      { "GET /invitations": list({}) },
    );
    expect(said(page)).toBe("");
  });

  it("shows the invitation that follows it in place of the offer, and does not count it", async () => {
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /invitations": list({ waiting: [invited({ fromGameId: "g0" })] }),
    });
    expect(said(page)).toContain("Theo started Second Breakfast");
    expect(said(page)).not.toContain("Make a crew with Theo");
    expect(page.host.querySelector(".crew-count")).toBeNull();
  });

  it("shows a puzzle being made for the crew in place of the offer", async () => {
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /invitations": list({ waiting: [making({}, { fromGameId: "g0" })] }),
    });
    expect(said(page)).toContain("Theo is making a puzzle");
    expect(said(page)).not.toContain("Make a crew with Theo");
  });

  it("offers no second crew to somebody one of these people has asked into one", async () => {
    // Asked at an earlier finish, so it is counted here and answered at home.
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /crews": crews(),
      "GET /invitations": list({
        waiting: [asked({ fromGameId: "an earlier room" })],
      }),
    });
    expect(said(page)).not.toContain("Make a crew with Theo");
    expect(page.host.querySelector(".crew-count")?.textContent).toBe("1");
  });

  it("gives nothing away while the titles play", async () => {
    const { page } = await open(<Finish it={room()} playing />, {
      "GET /invitations": list({ waiting: [invited({ fromGameId: "g0" })] }),
    });
    expect(said(page)).toBe("");
  });

  it("keeps the table: a name if they want one, and whoever is left out is not asked", async () => {
    let sent: unknown;
    const { page } = await open(
      <Finish
        it={room({
          people: [
            seat("maya", "host"),
            seat("theo", "solver"),
            seat("ines", "solver"),
          ],
        })}
        playing={false}
      />,
      {
        "GET /crews": crews(),
        "GET /invitations": list({}),
        "POST /crews": (body) => {
          sent = body;
          return { status: 201, json: { crew: crew({ crewId: "made" }) } };
        },
      },
    );
    await page.press("Make a crew");
    await page.press("Leave Ines out");
    expect(said(page)).toContain("not invited");
    const [, keep] = [
      ...document.querySelectorAll<HTMLElement>("button"),
    ].filter((one) => one.textContent === "Make a crew");
    await page.press(keep!);
    expect(sent).toEqual({ name: null, fromGameId: "g0", people: ["theo"] });
    expect(went.crew).toHaveBeenCalledWith("made");
  });

  it("shows the question instead when somebody kept the table first", async () => {
    let theirs = list({});
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /crews": crews(),
      "GET /invitations": () => theirs,
      "POST /crews": () => {
        theirs = list({ waiting: [asked({ fromGameId: "g0" })] });
        return {
          status: 409,
          json: { error: "CREW_KEPT", message: "", crewId: "c1" },
        };
      },
    });
    await page.press("Make a crew");
    const [, keep] = [
      ...document.querySelectorAll<HTMLElement>("button"),
    ].filter((one) => one.textContent === "Make a crew");
    await page.press(keep!);
    expect(said(page)).toContain("Theo invited you to Sunday crew");
  });
});
