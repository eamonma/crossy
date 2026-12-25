// A crew's screens on a page, over an API of canned answers: what they ask and what they say.
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { vi } from "vitest";
import type {
  Crew,
  CrewMaking,
  CrewPerson,
  CrewPuzzleOn,
} from "@crossy/protocol";
import { createMockIdentity } from "../identity";
import type { Identity } from "../identity";
import { ThemeProvider } from "../ui/useTheme";

export const MAYA = "maya";
export const person = (
  userId: string,
  over: Partial<CrewPerson> = {},
): CrewPerson => ({
  userId,
  name: userId[0]!.toUpperCase() + userId.slice(1),
  avatarUrl: null,
  slot: userId.length,
  joinedAt: "2026-12-20T10:00:00.000Z",
  asked: false,
  ...over,
});
export const crew = (over: Partial<Crew> = {}): Crew => ({
  crewId: "c1",
  name: "Sunday crew",
  madeBy: MAYA,
  canRemove: MAYA,
  people: [person(MAYA), person("theo"), person("priya")],
  you: { invitations: "on", asked: [] },
  on: [],
  making: [],
  lastSolvedAt: null,
  ...over,
});
export const puzzleOn = (over: Partial<CrewPuzzleOn> = {}): CrewPuzzleOn => ({
  gameId: "g1",
  title: "Second Breakfast",
  rows: 1,
  cols: 3,
  mask: ["..#"],
  startedBy: "theo",
  startedAt: "2026-12-22T20:00:00.000Z",
  here: ["theo"],
  inRoom: false,
  slop: null,
  ...over,
});
export const beingMade = (over: Partial<CrewMaking> = {}): CrewMaking => ({
  waitingRoomId: "room",
  askedBy: "theo",
  askedAt: "2026-12-24T20:00:00.000Z",
  size: 15,
  level: "medium",
  words: null,
  here: ["theo"],
  inRoom: false,
  ...over,
});

/** The signed-in reader, with crews on unless told otherwise. */
export const maya = (features: readonly "crews"[] = ["crews"]): Identity =>
  createMockIdentity({
    features,
    initialSession: {
      userId: MAYA,
      displayName: "Maya",
      isAnonymous: false,
      avatarUrl: null,
      ...(features.length > 0 && { features }),
    },
  });

/** Answers by "METHOD /path". A function sees the body and what the address asked for. What is not here is
 * a 404 with no code. */
export type Answers = Record<
  string,
  | { status?: number; json?: unknown }
  | ((
      body: unknown,
      asked: URLSearchParams,
    ) => { status?: number; json?: unknown })
>;

/** What was sent, parsed where it can be: the API reads a body that is not JSON too, and refuses it. */
function readBody(body: unknown): unknown {
  try {
    return JSON.parse(String(body ?? "null"));
  } catch {
    return body;
  }
}

export function stubApi(answers: Answers): { readonly calls: string[] } {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => {
      const { pathname, searchParams } = new URL(input);
      const key = `${init?.method ?? "GET"} ${pathname}`;
      calls.push(key);
      const found = answers[key];
      const answer =
        typeof found === "function"
          ? found(readBody(init?.body), searchParams)
          : (found ?? { status: 404, json: { error: "NOT_FOUND" } });
      const status = answer.status ?? 200;
      return Promise.resolve(
        new Response(status === 204 ? null : JSON.stringify(answer.json), {
          status,
        }),
      );
    }),
  );
  return { calls };
}

export interface Screen {
  readonly host: HTMLElement;
  /** Everything it says, the dialogs over it included. */
  readonly text: () => string;
  readonly press: (what: string | RegExp | HTMLElement) => Promise<void>;
  readonly find: (name: string | RegExp) => HTMLElement | undefined;
  readonly settle: () => Promise<void>;
  readonly close: () => Promise<void>;
}

export async function show(node: ReactNode): Promise<Screen> {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createRoot(host);
  const settle = (): Promise<void> =>
    act(async () => {
      for (let i = 0; i < 6; i += 1)
        await new Promise((done) => setTimeout(done, 0));
    });
  await act(async () => root.render(<ThemeProvider>{node}</ThemeProvider>));
  await settle();
  const find = (name: string | RegExp): HTMLElement | undefined =>
    [
      ...document.body.querySelectorAll<HTMLElement>(
        "button, a, input, [role=switch]",
      ),
    ].find((one) => {
      const said =
        one.getAttribute("aria-label") ?? one.textContent?.trim() ?? "";
      return typeof name === "string" ? said === name : name.test(said);
    });
  return {
    host,
    find,
    settle,
    text: () => document.body.textContent ?? "",
    press: async (what) => {
      const it = what instanceof HTMLElement ? what : find(what);
      if (it === undefined)
        throw new Error(`nothing here is called ${String(what)}`);
      await act(async () => it.click());
      await settle();
    },
    close: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}
