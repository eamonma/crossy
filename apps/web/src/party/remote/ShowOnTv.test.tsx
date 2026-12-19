// @vitest-environment happy-dom
// Show on a TV (PROTOCOL.md §12b). In the room's door, one row opens it and the room's live TVs are
// listed with Disconnect, which any member may press. The flow itself is one small dialog: the code
// is six of the board's squares and the sixth sends; a refused code stands with its one sentence
// and the next key starts over; an accepted one holds a beat, then the dialog closes itself and the
// room's toast says the rest. Use this screen instead (Party mode) sits inside it.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { Bearer } from "../../net/authedFetch";
import { HOLD_MS, ShowOnTv, ShowOnTvDialog, TV_ADDRESS } from "./ShowOnTv";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/sonner", () => ({ toast }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const bearer: Bearer = {
  getToken: async () => "tok",
  refresh: async () => null,
};
const api = { apiBase: "https://api.test", gameId: "g1", bearer };
const members = [
  { userId: "u1", name: "Mara" },
  { userId: "u2", name: "Ivo" },
];

type Call = { url: string; method: string; body: unknown };
let calls: Call[];
let seats: { seatId: string; pairedBy: string }[];
let redeem: { status: number; body: unknown };
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  calls = [];
  seats = [];
  toast.mockClear();
  redeem = { status: 201, body: { seatId: "s9", expiresAt: "x" } };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ url, method, body });
    if (method === "GET")
      return new Response(
        JSON.stringify({
          screens: seats.map((s) => ({ ...s, createdAt: "a", expiresAt: "b" })),
        }),
        { status: 200 },
      );
    if (method === "POST")
      return new Response(JSON.stringify(redeem.body), {
        status: redeem.status,
      });
    return new Response(null, { status: 204 });
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Let the fetches and their renders settle. */
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  });
}

const buttonByText = (t: string, within: ParentNode = document) =>
  [...within.querySelectorAll("button")].find((b) => b.textContent === t);
const text = (el: Element | null) =>
  el?.textContent?.replace(/\s+/g, " ") ?? "";

describe("the room's door", () => {
  async function door(onShow = () => {}): Promise<void> {
    act(() =>
      root.render(
        <ShowOnTv api={api} members={members} selfId="u1" onShow={onShow} />,
      ),
    );
    await settle();
  }

  it("§12b: carries one row for TVs, which opens the dialog and holds no field", async () => {
    const onShow = vi.fn();
    await door(onShow);
    expect(host.querySelector("input")).toBeNull();
    const rows = [...host.querySelectorAll("button")];
    expect(rows.map((b) => b.textContent)).toEqual([Copy.remote.tv.show]);
    act(() => rows[0]!.click());
    expect(onShow).toHaveBeenCalledOnce();
  });

  it("§12b: lists the room's TVs with who showed the room on each", async () => {
    seats = [
      { seatId: "s1", pairedBy: "u2" },
      { seatId: "s2", pairedBy: "u1" },
    ];
    await door();
    expect(text(host)).toContain(Copy.remote.tv.pairedBy({ name: "Ivo" }));
    expect(text(host)).toContain(Copy.remote.tv.pairedByYou);
  });

  it("§12b: any member disconnects any TV, and it leaves the list", async () => {
    seats = [{ seatId: "s1", pairedBy: "u2" }];
    await door();
    const button = buttonByText(Copy.remote.tv.disconnect, host)!;
    expect(button.getAttribute("aria-label")).toBe(
      Copy.remote.tv.disconnectLabel({ name: "Ivo" }),
    );
    seats = [];
    await act(async () => button.click());
    await settle();
    const del = calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe("https://api.test/games/g1/screens/s1");
    expect(buttonByText(Copy.remote.tv.disconnect, host)).toBeUndefined();
  });
});

describe("the room's TV switches (PROTOCOL.md §9b)", () => {
  async function door(
    options: { openClues: boolean; joinCode: boolean } | null,
    set = vi.fn(),
  ): Promise<typeof set> {
    act(() =>
      root.render(
        <ShowOnTv
          api={api}
          members={members}
          selfId="u1"
          onShow={() => {}}
          options={options === null ? null : { value: options, set }}
        />,
      ),
    );
    await settle();
    return set;
  }

  const switchFor = (label: string) =>
    host.querySelector<HTMLButtonElement>(
      `button[role="switch"][aria-label="${label}"]`,
    );

  it("§9b: under the room's TVs, two switches show what every TV shows on demand", async () => {
    seats = [{ seatId: "s1", pairedBy: "u2" }];
    await door({ openClues: false, joinCode: true });
    const clues = switchFor(Copy.remote.tv.openClues)!;
    const code = switchFor(Copy.remote.tv.joinCode)!;
    expect(clues.getAttribute("aria-checked")).toBe("false");
    expect(code.getAttribute("aria-checked")).toBe("true");
    expect(text(host)).toContain(Copy.remote.tv.openClues);
    expect(text(host)).toContain(Copy.remote.tv.joinCode);
  });

  it("§9b: any member flips one, and only that one is sent", async () => {
    seats = [{ seatId: "s1", pairedBy: "u2" }];
    const set = await door({ openClues: false, joinCode: false });
    act(() => switchFor(Copy.remote.tv.openClues)!.click());
    expect(set).toHaveBeenCalledWith({ openClues: true });
    act(() => switchFor(Copy.remote.tv.joinCode)!.click());
    expect(set).toHaveBeenLastCalledWith({ joinCode: true });
  });

  it("§9b: no switches with no TV in the room, or outside the solve", async () => {
    await door({ openClues: false, joinCode: false });
    expect(switchFor(Copy.remote.tv.openClues)).toBeNull();
    seats = [{ seatId: "s1", pairedBy: "u2" }];
    await door(null);
    expect(switchFor(Copy.remote.tv.openClues)).toBeNull();
  });
});

describe("the Show on a TV dialog", () => {
  let open: boolean;
  let usedHere: ReturnType<typeof vi.fn>;

  function render(withParty = true): void {
    act(() =>
      root.render(
        <ShowOnTvDialog
          api={api}
          open={open}
          onOpenChange={(next) => {
            open = next;
            render(withParty);
          }}
          onUseThisScreen={withParty ? usedHere : undefined}
        />,
      ),
    );
  }

  async function show(withParty = true): Promise<void> {
    open = true;
    usedHere = vi.fn();
    render(withParty);
    await settle();
  }

  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
  const field = () => dialog()!.querySelector("input")!;
  const line = () => dialog()!.querySelector('[data-part="tv-line"]');

  /** Type into the field as a keyboard or a paste would: the field's whole new value. */
  function input(value: string): void {
    const el = field();
    act(() => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      set.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  /** Type `keys` one at a time onto what the field holds. */
  function type(keys: string): void {
    for (const k of keys) input(field().value + k);
  }
  const posts = () => calls.filter((c) => c.method === "POST");

  it("§12b: is named, says where the TV's code comes from, and its field is focused, labelled and empty", async () => {
    await show();
    const d = dialog()!;
    const title = document.getElementById(d.getAttribute("aria-labelledby")!);
    expect(title?.textContent).toBe(Copy.remote.tv.show);
    expect(text(d)).toContain(Copy.remote.tv.openOnTv({ address: TV_ADDRESS }));
    expect(field().value).toBe("");
    expect(field().getAttribute("aria-label")).toBe(Copy.remote.tv.codeLabel);
    expect(field().getAttribute("autocomplete")).toBe("off");
    expect(document.activeElement).toBe(field());
  });

  it("§12b: shows the code as six squares in two threes, unseen by a screen reader, which reads the field", async () => {
    await show();
    type("ab3");
    const groups = dialog()!.querySelectorAll("[data-part=tv-squares-group]");
    expect(groups).toHaveLength(2);
    for (const g of groups) {
      expect(g.getAttribute("aria-hidden")).toBe("true");
      expect(g.children).toHaveLength(3);
    }
    expect(
      [...dialog()!.querySelectorAll("[data-part=tv-square]")].map(
        (s) => s.textContent,
      ),
    ).toEqual(["A", "B", "3", "", "", ""]);
    expect(field().value).toBe("AB3");
  });

  it("§12b: five squares send nothing; the sixth sends", async () => {
    await show();
    type("abc34");
    await settle();
    expect(posts()).toHaveLength(0);
    type("7");
    await settle();
    expect(posts()).toHaveLength(1);
    expect(posts()[0]!.url).toBe("https://api.test/games/g1/screens");
    expect(posts()[0]!.body).toEqual({ code: "ABC347" });
  });

  it("§12b: a pasted code, with its dash, sends at once", async () => {
    await show();
    input("abc-347");
    await settle();
    expect(posts()[0]!.body).toEqual({ code: "ABC347" });
  });

  it("§12b: Enter on a short code sends nothing and says what a code is", async () => {
    await show();
    type("ab");
    act(() => {
      field().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    await settle();
    expect(posts()).toHaveLength(0);
    expect(text(line())).toBe(Copy.remote.tv.malformed);
    expect(field().getAttribute("aria-invalid")).toBe("true");
  });

  it.each([
    ["SCREEN_CODE_INVALID", Copy.remote.tv.invalid],
    ["SCREEN_LIMIT", Copy.remote.tv.limit({ max: 4 })],
    ["RATE_LIMITED", Copy.remote.tv.rateLimited],
    ["INTERNAL", Copy.remote.tv.failed],
  ])(
    "§12b: a refused %s stands, quiet, with its one sentence, and the next key starts over",
    async (code, words) => {
      redeem = {
        status: code === "RATE_LIMITED" ? 429 : 422,
        body: { error: code },
      };
      await show();
      type("abc347");
      await settle();
      expect(text(line())).toBe(words);
      expect(field().getAttribute("aria-invalid")).toBe("true");
      // The code stands in its squares, quiet, and the dialog stays.
      expect(field().value).toBe("ABC347");
      expect(
        dialog()!
          .querySelector("[data-part=tv-squares]")!
          .hasAttribute("data-quiet"),
      ).toBe(true);
      // The next key is the first square of a new code.
      type("x");
      expect(field().value).toBe("X");
      expect(text(line())).toBe("");
      expect(field().getAttribute("aria-invalid")).toBe("false");
    },
  );

  it("§12b: an accepted code holds a beat, then the dialog closes itself and the room's toast says the rest", async () => {
    await show();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    type("abc347");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(posts()).toHaveLength(1);
    // Held: the dialog still shows, saying so.
    expect(dialog()).not.toBeNull();
    expect(text(line())).toBe(Copy.remote.tv.connected);
    expect(toast).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(HOLD_MS);
    });
    expect(open).toBe(false);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "success",
        message: Copy.remote.tv.connected,
      }),
    );
  });

  it("opens empty again after it was closed with a code half typed", async () => {
    await show();
    type("abc");
    act(() => {
      field().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(open).toBe(false);
    await show();
    expect(field().value).toBe("");
  });

  it("offers this screen as the TV instead: the dialog closes and Party mode opens", async () => {
    await show();
    const here = buttonByText(Copy.remote.tv.useThisScreen, dialog()!)!;
    expect(here).toBeDefined();
    act(() => here.click());
    expect(usedHere).toHaveBeenCalledOnce();
    expect(open).toBe(false);
  });

  it("offers no Use this screen instead where the room has no Party mode", async () => {
    await show(false);
    expect(buttonByText(Copy.remote.tv.useThisScreen, dialog()!)).toBe(
      undefined,
    );
  });
});
