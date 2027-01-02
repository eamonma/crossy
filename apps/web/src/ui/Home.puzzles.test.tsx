// @vitest-environment happy-dom
// The Puzzles page of somebody with more puzzles than GET /puzzles sends at once (PROTOCOL.md section 12):
// every one is there, the one a play link names as well.
import { afterEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { Copy } from "@crossy/copy/web";
import { SidebarProvider } from "@/components/ui/sidebar";
import { show, stubApi } from "../crews/crews.test-util";
import type { Answers, Screen } from "../crews/crews.test-util";
import { Home } from "./Home";
import type { PuzzleSummary } from "./homeData";

const LIBRARY = Array.from({ length: 230 }, (_, n): PuzzleSummary => ({
  puzzleId: `p${n}`,
  createdAt: new Date(Date.UTC(2026, 11, 20) - n * 60_000).toISOString(),
  rows: 1,
  cols: 3,
  features: null,
  title: `No. ${n}`,
  author: null,
  mask: ["..#"],
}));

/** The API's list, which sends 50 when nobody says and never more than 100. */
const pages: Extract<Answers[string], (...given: never) => unknown> = (
  _,
  asked,
) => {
  const before = asked.get("before");
  const limit = Math.min(100, Number(asked.get("limit") ?? 50));
  return {
    json: {
      puzzles: LIBRARY.filter(
        (one) => before === null || one.createdAt < before,
      ).slice(0, limit),
    },
  };
};

let screen: Screen | null = null;
afterEach(async () => {
  await screen?.close();
  screen = null;
  vi.unstubAllGlobals();
});

async function open(
  answer: Answers[string],
  playIntent: string | null = null,
): Promise<Screen> {
  stubApi({ "GET /puzzles": answer });
  screen = await show(
    <SidebarProvider>
      <Home
        surface="puzzles"
        playIntent={playIntent}
        apiBase="https://api.test"
        bearer={{
          getToken: () => Promise.resolve("t"),
          refresh: () => Promise.resolve(null),
        }}
        session={null}
        games={{ phase: "loading" }}
        reloadGames={() => undefined}
        onOpenGame={() => undefined}
        onNewGame={() => undefined}
        onCreate={() => undefined}
        onCrew={() => undefined}
        onAllCrews={() => undefined}
      />
    </SidebarProvider>,
  );
  return screen;
}

describe("the Puzzles page with a long library", () => {
  it("shows every puzzle, the newest first", async () => {
    const page = await open(pages);
    await waitFor(() => expect(page.text()).toContain("No. 229"));
    const rows = [...page.host.querySelectorAll("tbody tr")];
    // The newest four are the cards above.
    expect(rows).toHaveLength(226);
    expect(rows[0]!.textContent).toContain("No. 4");
  });

  it("finds the puzzle a play link names on a later page", async () => {
    const page = await open(pages, "p229");
    await waitFor(() =>
      expect(page.text()).toContain(Copy.puzzles.intent.kicker),
    );
    expect(page.text()).not.toContain(Copy.puzzles.intent.missing);
  });

  it("keeps what came when the rest does not, says so, and asks again", async () => {
    let [up, down] = [false, false];
    const page = await open(
      (body, asked) =>
        !up && (down || asked.has("before"))
          ? { status: 500, json: {} }
          : pages(body, asked),
      "p229",
    );
    await waitFor(() => expect(page.text()).toContain(Copy.create.restFailed));
    expect(page.text()).toContain("No. 99");
    // Not read yet is not the same as not there.
    expect(page.text()).not.toContain(Copy.puzzles.intent.missing);
    // Asking again can fail as well, the newest page with it.
    down = true;
    await page.press(Copy.puzzles.retry);
    await waitFor(() => expect(page.text()).toContain(Copy.create.restFailed));
    expect(page.text()).toContain("No. 99");
    up = true;
    await page.press(Copy.puzzles.retry);
    await waitFor(() => expect(page.text()).toContain("No. 229"));
    expect(page.text()).not.toContain(Copy.create.restFailed);
    expect(page.text()).toContain(Copy.puzzles.intent.kicker);
  });
});
