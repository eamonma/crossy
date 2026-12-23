// @vitest-environment happy-dom
// Invitations on the pages they show on, against canned answers: what each says, what each button asks,
// and what stays unsaid. Where they show is vectors/crews/placement.json; when they are asked for is
// invitationStore.test.ts.
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  EndedInvitation,
  Invitations,
  WaitingInvitation,
} from "@crossy/protocol";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { GameSummary } from "../ui/homeData";
import { CreateGame } from "../ui/CreateGame";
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
import { StayingToast } from "./StayingToast";
import { SidebarWaiting } from "./WaitingCount";
import { crew, maya, person, show, stubApi } from "./crews.test-util";
import type { Answers, Screen } from "./crews.test-util";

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
const went = { room: vi.fn(), crew: vi.fn() };
async function open(
  node: React.ReactNode,
  answers: Answers,
  board = false,
): Promise<{ page: Screen; calls: string[] }> {
  const { calls } = stubApi({
    "GET /crews": { json: { crews: [crew()] } },
    "PATCH /invitations/i1": { status: 204 },
    "PATCH /invitations/q1": { status: 204 },
    "PATCH /invitations/e1": { status: 204 },
    ...answers,
  });
  screen = await show(
    <SidebarProvider>
      <TooltipProvider>
        <CrewsDeskProvider
          identity={maya()}
          apiBase="https://api.test"
          bearer={{
            getToken: () => Promise.resolve("t"),
            refresh: () => Promise.resolve(null),
          }}
          epoch="1"
        >
          <InvitationsProvider
            epoch="1"
            board={board}
            onRoom={went.room}
            onCrew={went.crew}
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
        onNext={next}
        onCrew={went.crew}
      />
    );
  }

  it("offers the next puzzle to the people who solved this one, and to no spectator", async () => {
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /invitations": list({}),
    });
    expect(said(page)).toContain("Solve another puzzle together?");
    expect(said(page)).toContain("Theo gets an invitation when you start.");
    expect(said(page)).not.toContain("Guest");
    await page.press("Choose next puzzle");
    expect(next).toHaveBeenCalledWith({ afterGameId: "g0" });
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
    expect(said(page)).not.toContain("Solve another puzzle together?");
    expect(page.host.querySelector(".crew-count")).toBeNull();
  });

  it("offers no second crew to somebody one of these people has asked into one", async () => {
    // Asked at an earlier finish, so it is counted here and answered at home.
    const { page } = await open(<Finish it={room()} playing={false} />, {
      "GET /invitations": list({
        waiting: [asked({ fromGameId: "an earlier room" })],
      }),
    });
    expect(said(page)).not.toContain("Solve another puzzle together?");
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
        "GET /invitations": list({}),
        "POST /crews": (body) => {
          sent = body;
          return { status: 201, json: { crew: crew({ crewId: "new" }) } };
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
    expect(went.crew).toHaveBeenCalledWith("new");
  });

  it("shows the question instead when somebody kept the table first", async () => {
    let theirs = list({});
    const { page } = await open(<Finish it={room()} playing={false} />, {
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

describe("New game with crews", () => {
  const puzzles = {
    json: {
      puzzles: [
        {
          puzzleId: "p1",
          createdAt: "2026-12-20T10:00:00.000Z",
          rows: 1,
          cols: 3,
          features: null,
          title: "Slow Burn",
          author: null,
          mask: ["..#"],
        },
      ],
    },
  };
  const after = {
    gameId: "g0",
    members: [
      { userId: "maya", name: "Maya", avatarUrl: null, role: "host" },
      { userId: "theo", name: "Theo", avatarUrl: null, role: "solver" },
      { userId: "guest", name: "Guest", avatarUrl: null, role: "spectator" },
    ],
  } as unknown as GameSummary;
  const navigate = vi.fn();
  const page = (withWhom: { crewId?: string; afterGameId?: string }) => (
    <CreateGame
      config={{
        supabaseUrl: "",
        supabasePublishableKey: "",
        apiBase: "https://api.test",
        guestsEnabled: false,
      }}
      identity={maya()}
      navigate={navigate}
      params={new URLSearchParams()}
      inShell
      games={{ phase: "ready", data: [after] }}
      {...withWhom}
    />
  );
  const pick = async (screen: Screen) =>
    screen.press(
      screen.host.querySelector<HTMLElement>('input[name="puzzle"]')!,
    );
  const started = (into: unknown[]) => (body: unknown) => {
    into.push(body);
    return { status: 201, json: { gameId: "g9", inviteCode: "ABCD2345" } };
  };

  it("starts for the crew it was opened for, and says nothing of who is asked", async () => {
    const sent: unknown[] = [];
    const { page: shown } = await open(page({ crewId: "c1" }), {
      "GET /invitations": list({}),
      "GET /puzzles": puzzles,
      "POST /games": started(sent),
    });
    expect(said(shown)).toContain("Everyone in the crew can join.");
    await pick(shown);
    await shown.press("Start game");
    expect(sent).toEqual([{ puzzleId: "p1", crewId: "c1" }]);
    expect(navigate).toHaveBeenCalledWith("/game/g9?code=ABCD2345");
  });

  it("makes the same people a crew and starts its puzzle in one press", async () => {
    const sent: unknown[] = [];
    const { page: shown } = await open(page({ afterGameId: "g0" }), {
      "GET /invitations": list({}),
      "GET /puzzles": puzzles,
      "POST /crews": (body) => {
        sent.push(body);
        return { status: 201, json: { crew: crew({ crewId: "new" }) } };
      },
      "POST /games": started(sent),
    });
    await pick(shown);
    await shown.press("Start game");
    expect(sent).toEqual([
      { fromGameId: "g0", people: ["theo"] },
      { puzzleId: "p1", crewId: "new" },
    ]);
  });

  it("says where puzzles come from to someone who has none, over the place to add one", async () => {
    const { page: shown } = await open(page({}), {
      "GET /invitations": list({}),
      "GET /puzzles": { json: { puzzles: [] } },
    });
    expect(said(shown)).toContain("No puzzles yet.");
    expect(said(shown)).toContain("Drop a crossword here");
  });
});
