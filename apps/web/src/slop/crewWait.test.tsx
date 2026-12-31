// @vitest-environment happy-dom
// A crew's waiting room (PROTOCOL.md sections 12d and 12e): a chair for each of the crew, filled while its
// person is there, and beside anyone who has not come only that they are not here yet.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CrewBrief, SlopWait } from "@crossy/protocol";
import { person as inCrew, show, stubApi } from "../crews/crews.test-util";
import type { Screen } from "../crews/crews.test-util";
import { heard } from "./patterns";
import { MASK, person, waiting } from "./slop.test-util";
import { WaitView } from "./WaitView";

let page: Screen | null = null;
beforeEach(() => stubApi({}));
afterEach(async () => {
  await page?.close();
  page = null;
  vi.unstubAllGlobals();
});

const crew: CrewBrief = {
  crewId: "c1",
  name: "Sunday crew",
  people: [
    inCrew("mara", { slot: 7 }),
    inCrew("ivo", { slot: 3 }),
    inCrew("sena", { slot: 0 }),
    inCrew("bea", { slot: 9, asked: true, joinedAt: null }),
  ],
};
const draw = async (wait: SlopWait): Promise<Screen> => {
  await page?.close();
  page = await show(
    <WaitView
      wait={wait}
      you="mara"
      played={heard(null, wait.ask)}
      act={{ on: "panel", pose: "write" }}
      actions={null}
    />,
  );
  return page;
};
const chairs = (state: string) =>
  page!.host.querySelectorAll(`.slop-people [data-chair="${state}"]`).length;
const listed = () =>
  [...page!.host.querySelectorAll(".slop-people li")].map((li) =>
    li.textContent!.replace(/^[A-Z](?=[A-Z])/, ""),
  );

it("fills a chair as its person comes in, and says why no chair is empty", async () => {
  await draw(waiting({}, { crew, people: [person("mara")] }));
  expect([chairs("up"), chairs("back")]).toEqual([1, 3]);
  // Asked, and in the crew, are not told apart here.
  expect(listed()).toEqual([
    "YouHere",
    "IvoNot here yet",
    "SenaNot here yet",
    "BeaNot here yet",
  ]);
  expect(page!.text()).not.toMatch(/invited|muted|Not now/i);
  // The crew has been invited, so there is nobody to send a link to first.
  expect(page!.text()).not.toContain("Send the room link");

  await draw(
    waiting(
      {},
      { crew, people: [person("mara"), person("ivo", { here: false })] },
    ),
  );
  // Ivo came, and has the page closed.
  expect([chairs("up"), chairs("back")]).toEqual([1, 3]);
  expect(listed()[1]).toBe("IvoAway");

  await draw(waiting({}, { crew, people: [person("mara"), person("bea")] }));
  expect([chairs("up"), chairs("back")]).toEqual([2, 2]);
  expect(listed()).toEqual([
    "YouHere",
    "BeaHere",
    "IvoNot here yet",
    "SenaNot here yet",
  ]);
});

it("gives everybody the colour they have in the crew, as the game will", async () => {
  await draw(
    waiting(
      { state: "clues", mask: MASK, entries: 24 },
      {
        crew,
        people: [person("mara"), person("zoe", { start: 0 }), person("ivo")],
      },
    ),
  );
  const colors = new Map(
    [...page!.host.querySelectorAll<HTMLElement>(".crew-seat")].map(
      (seat, i) => [i, seat.style.getPropertyValue("--person")],
    ),
  );
  // Mara's square in the list is the colour of her chair, at the foot of her own table.
  const you = page!.host.querySelector<HTMLElement>(".slop-people li [style]")!;
  expect(colors.get(0)).toBeTruthy();
  expect(you.getAttribute("style")).toContain(colors.get(0));
  // Someone who came by the link is listed, and has no chair.
  expect(listed()).toContain("ZoeStarting at 1 across");
  expect(colors.size).toBe(4);
});

it("draws no chairs in a waiting room of no crew, or of a crew of one", async () => {
  await draw(waiting());
  expect(page!.host.querySelector(".crew-table")).toBeNull();
  await draw(
    waiting(
      {},
      {
        crew: { ...crew, people: [inCrew("mara")] },
        people: [person("mara")],
      },
    ),
  );
  expect(page!.host.querySelector(".crew-table")).toBeNull();
  expect(page!.text()).toContain("Send the room link to friends");
});

it("keeps the keys' room free under the board where a finger is the main pointer, and nowhere else (design/solve/FRAME.md W8)", async () => {
  const room = () => page!.host.querySelector(".solve-frame + .slop-keys");
  await draw(waiting({}));
  expect(room()).toBeNull();
  const ask = window.matchMedia.bind(window);
  vi.stubGlobal("matchMedia", (query: string) =>
    query === "(pointer: coarse)"
      ? ({ matches: true } as MediaQueryList)
      : ask(query),
  );
  await draw(waiting({}));
  expect(room()).not.toBeNull();
});
