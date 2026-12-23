// @vitest-environment happy-dom
// Invitations on the pages they show on, against canned answers: what each says, what each button asks,
// and what stays unsaid. Where they show is vectors/crews/placement.json; when they are asked for is
// invitationStore.test.ts.
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  Crew,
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
  const primary = (page: Screen) =>
    [
      ...page.host.querySelectorAll<HTMLElement>(".crew-ticket-buttons button"),
    ].map((one) => one.textContent);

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
    expect(said(page)).toContain(
      "Invitation sent to Oskar. Everyone in the crew can join.",
    );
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
          crew: duo(),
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
      <Finish it={{ ...withOskar, crew: duo() }} playing={false} />,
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
      <Finish it={{ ...room(), crew: mine }} playing={false} />,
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
          crew: duo({ people: [...duo().people, ...twelve] }),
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
        return { status: 201, json: { crew: crew({ crewId: "new" }) } };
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
      "GET /crews": { json: { crews: [] } },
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

  it("chooses the crew the last puzzle's people nearly are, over everyone from it", async () => {
    const duo = crew({ people: [person("maya"), person("theo")] });
    for (const [crewed, everyone] of [
      [crew(), true],
      // Exactly these people: everyone from the last puzzle would be the same choice twice.
      [duo, false],
    ] as const) {
      const { page: shown } = await open(page({ afterGameId: "g0" }), {
        "GET /invitations": list({}),
        "GET /puzzles": puzzles,
        "GET /crews": { json: { crews: [crewed] } },
      });
      const checked = shown.host.querySelector('input[name="with"]:checked');
      expect(checked?.closest("label")?.textContent).toContain("Sunday crew");
      expect(said(shown).includes("Everyone from the last puzzle")).toBe(
        everyone,
      );
      await shown.close();
      screen = null;
    }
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
