// @vitest-environment happy-dom
// One person's squares lit at a time on a finished board, whichever way they were asked for: a part of
// the rows, or their place round the board while it is stepped back (around/). One light for both.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixturePersonalities } from "../../demo/personalitiesFixture";
import { endgameFixture } from "../../demo/endgameFixtures";
import { DEFAULT_RESOLVED_REACTION_SET } from "../../reactions/reactionSet";
import type { UseReactions } from "../../reactions/useReactions";
import { peopleOf } from "../people";
import { RoomContext } from "../roomBits";
import { Personalities } from "./Personalities";
import { sayPersonalities } from "./reader";
import { usePersonalitiesState } from "./usePersonalities";
import type { Lighting, Placed } from "./usePersonalities";

const room = endgameFixture("four");
const said = sayPersonalities(fixturePersonalities(room));
const [mara, ivo, sena] = room.members.map((m) => m.userId) as [
  string,
  string,
  string,
];
const people = peopleOf(room.members, false);
const owners = new Map([
  [0, mara],
  [1, ivo],
  [2, ivo],
  [3, sena],
]);
const chair = (userId: string): Placed => ({
  userId,
  cells: new Set([...owners].flatMap(([c, id]) => (id === userId ? [c] : []))),
});

let root: Root;
let host: HTMLElement;
let now: Lighting;
const onTaken = vi.fn();

function Page({
  live = false,
  picked = null,
  some = said,
}: {
  live?: boolean;
  picked?: Placed | null;
  some?: typeof said;
}) {
  const { view, lighting } = usePersonalitiesState({
    people: some,
    self: mara,
    owners,
    colorOf: people.colorOf,
    tonight: false,
    live,
    picked,
    onTaken,
  });
  now = lighting;
  return (
    <RoomContext.Provider
      value={{
        reactions: {} as UseReactions,
        options: DEFAULT_RESOLVED_REACTION_SET.options,
        people,
      }}
    >
      {view !== null && <Personalities view={view} />}
    </RoomContext.Provider>
  );
}
const draw = (node: React.ReactNode) => act(async () => root.render(node));
const press = (el: Element | null | undefined) =>
  act(async () => (el as HTMLElement).click());
const part = (name: string) =>
  [...host.querySelectorAll(".ps-row")].find((el) =>
    el.querySelector(".ps-name")?.textContent?.startsWith(name),
  );
const lit = () =>
  now.light === null ? null : [now.light.userId, [...now.light.cells]];

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  onTaken.mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("one light", () => {
  it("a chair takes the light from the reader's own squares, lit just after the ceremony", async () => {
    await draw(<Page live />);
    expect(lit()).toEqual([mara, [0]]);
    await draw(<Page live picked={chair(ivo)} />);
    expect(lit()).toEqual([ivo, [1, 2]]);
    expect(now.light?.color).toBe(people.colorOf(ivo));
  });

  it("a chair put back leaves the board at rest, not the light it took", async () => {
    await draw(<Page live />);
    await draw(<Page live picked={chair(ivo)} />);
    await draw(<Page live />);
    expect(lit()).toBeNull();
  });

  it("the rows show whose chair it is, and a row takes the light from a chair", async () => {
    await draw(<Page picked={chair(ivo)} />);
    await press(host.querySelector(".ps-all > button"));
    expect(part("Ivo")?.getAttribute("aria-pressed")).toBe("true");
    await press(part("Sena"));
    expect(onTaken).toHaveBeenCalled();
    await draw(<Page />);
    expect(lit()).toEqual([sena, [3]]);
  });

  it("a room with nothing to say about anyone lights a chair's squares all the same", async () => {
    await draw(<Page some={[]} picked={chair(sena)} />);
    expect(lit()).toEqual([sena, [3]]);
    act(() => now.release());
    expect(onTaken).toHaveBeenCalled();
  });
});

describe("Escape", () => {
  const escape = () =>
    act(async () => {
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });

  it("puts everyone away from anywhere in the room, and the keyboard stays on the button", async () => {
    await draw(<Page />);
    await press(host.querySelector(".ps-all > button"));
    (part("Ivo") as HTMLElement).focus();
    await escape();
    expect(part("Ivo")).toBeUndefined();
    expect(document.activeElement).toBe(host.querySelector(".ps-all > button"));
    await press(host.querySelector(".ps-all > button"));
    (document.activeElement as HTMLElement).blur();
    await escape();
    expect(part("Ivo")).toBeUndefined();
  });

  it("is left alone when something nearer took it, and with everyone put away", async () => {
    await draw(<Page />);
    await press(host.querySelector(".ps-all > button"));
    const took = (e: Event) => e.preventDefault();
    document.body.addEventListener("keydown", took);
    await escape();
    document.body.removeEventListener("keydown", took);
    expect(part("Ivo")).toBeDefined();
  });
});
