// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { CrewBrief } from "@crossy/protocol";
import type { StackMember } from "../ui/primitives";
import { slotForWireColor } from "../ui/identityRoster";
import { wireOf } from "./colour";
import { useYourColour } from "./useYourColour";
import type { YourColour, YourColourInput } from "./useYourColour";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const C = Copy.room.around;
let root: Root;
let now: YourColour;
let color = wireOf("me", 3);
let answers: { status?: number; body: unknown }[];
const asked = vi.fn();
const api = {
  apiBase: "https://api.test",
  gameId: "g",
  bearer: { getToken: async () => "t", refresh: async () => null },
};

function Room(props: Partial<YourColourInput>) {
  const me: StackMember = {
    userId: "me",
    name: "Ada",
    initial: "A",
    avatarUrl: null,
    color,
    connected: true,
    role: "solver",
  };
  now = useYourColour({
    on: true,
    pressed: true,
    key: color,
    api,
    selfId: "me",
    members: [me],
    crew: null,
    recolour: (_, wire) => {
      color = wire;
      draw();
    },
    ...props,
  });
  return null;
}
let props: Partial<YourColourInput> = {};
const draw = () => root.render(<Room {...props} />);
const show = (next: Partial<YourColourInput> = {}) => {
  props = next;
  return act(async () => draw());
};
const take = (slot: number) => act(async () => now.take(slot));

beforeEach(() => {
  color = wireOf("me", 3);
  answers = [];
  asked.mockReset();
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    asked(init?.method ?? "GET", url, init?.body);
    const next = answers.shift();
    return next === undefined
      ? Promise.reject(new Error("no network"))
      : Promise.resolve(
          new Response(JSON.stringify(next.body), {
            status: next.status ?? 200,
          }),
        );
  });
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const crew = (people: number): CrewBrief => ({
  crewId: "c",
  name: "Tuesday crew",
  people: Array.from({ length: people }, (_, i) => ({
    userId: `u${i}`,
    name: `P${i}`,
    avatarUrl: null,
    slot: i,
    joinedAt: null,
    asked: true,
  })),
});

describe("your colour, once your place is pressed", () => {
  it("asks what is free as the board steps back, so that a press finds the answer", async () => {
    await show({ on: false, pressed: false });
    expect(asked).not.toHaveBeenCalled();
    answers = [{ body: { slot: 3, free: [2, 9] } }];
    await show({ pressed: false });
    expect(asked).toHaveBeenCalledExactlyOnceWith(
      "GET",
      "https://api.test/games/g/colour",
      undefined,
    );
    expect([...now.free].sort()).toEqual([2, 9]);
    await show();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(now.says).toBe("Pink");
  });

  it("asks again at a press where nobody could say", async () => {
    await show({ pressed: false });
    expect(now.free).toEqual([]);
    answers = [{ body: { slot: 3, free: [2, 9] } }];
    await show();
    expect(asked).toHaveBeenCalledTimes(2);
    expect([...now.free].sort()).toEqual([2, 9]);
  });

  it("says a refusal until the place is let go of, and not at the next press", async () => {
    answers = [{ body: { slot: 3, free: [2, 9] } }];
    await show();
    await take(9);
    expect(now.says).toBe(C.failed);
    await show({ pressed: false });
    await show();
    expect(now.says).toBe("Pink");
  });

  it("changes at once, and the old colour stands where the new one stood", async () => {
    answers = [{ body: { slot: 3, free: [2, 9] } }];
    await show();
    const stood = now.free;
    answers = [{ body: { slot: 9, free: [2, 3] } }];
    await take(9);
    expect(slotForWireColor(color)).toBe(9);
    expect(asked).toHaveBeenLastCalledWith(
      "PUT",
      "https://api.test/games/g/colour",
      '{"slot":9}',
    );
    expect(now.free).toEqual(stood.map((slot) => (slot === 9 ? 3 : slot)));
    expect(now.says).toBe("Sky blue");
    expect(now.heard).toBe(C.now({ colour: "sky blue" }));
  });

  it("goes back when somebody has it, says so, and shows what is free now", async () => {
    answers = [{ body: { slot: 3, free: [2, 9] } }];
    await show();
    answers = [
      { status: 409, body: { error: "COLOUR_TAKEN", slot: 3, free: [2] } },
      { body: { slot: 3, free: [2] } },
    ];
    await take(9);
    expect(slotForWireColor(color)).toBe(3);
    expect(now.says).toBe(C.taken({ colour: "sky blue" }));
    expect(now.free).toEqual([2]);
  });

  it("goes back when nobody heard, and says to try again", async () => {
    answers = [{ body: { slot: 3, free: [2, 9] } }];
    await show();
    await take(9);
    expect(slotForWireColor(color)).toBe(3);
    expect(now.says).toBe(C.failed);
  });

  it("says that a change is the crew's too, and why a full crew is offered nothing", async () => {
    answers = [{ body: { slot: 3, free: [2] } }];
    await show({ crew: crew(4) });
    expect(now.says).toBe("Pink, in Tuesday crew too");
    answers = [{ body: { slot: 3, free: [] } }];
    await show({ crew: crew(12), key: "again" });
    expect(now.says).toBe(C.fullCrew({ crew: "Tuesday crew" }));
    answers = [{ body: { slot: 3, free: [] } }];
    await show({ key: "a room by a link" });
    expect(now.says).toBe(C.full);
  });

  it("offers nothing to a server from before, and says the colour alone", async () => {
    answers = [{ status: 404, body: { error: "GAME_NOT_FOUND" } }];
    await show({ crew: crew(4) });
    expect(now.free).toEqual([]);
    expect(now.says).toBe("Pink, in Tuesday crew too");
  });
});
