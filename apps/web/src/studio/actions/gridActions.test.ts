// The keys of the grid's commands. What each command does is tested where it is written
// (packages/studio-desk).
import { boardInput } from "@crossy/studio-desk";
import { describe, expect, it } from "vitest";
import {
  endedRun,
  fakeAutofill,
  fakeLayout,
  fakeServices,
  looks,
  openPuzzle,
  workingRun,
} from "../contracts/fakes";
import type { ActionContext, SessionState } from "../contracts";
import { gridActions } from "./gridActions";
import { actionForKey } from "./keys";

//  0 C  1 A  2 T  3 .
//  4 O  5 #  6 E  7 .
//  8 D  9 O 10 N 11 .
const GRID = ["CAT.", "O#E.", "DON."];
const area = (...squares: number[]): Partial<SessionState> => ({
  cursor: squares[0]!,
  area: { anchor: squares[0]!, focus: squares.at(-1)!, squares },
});

function bench(session: Partial<SessionState> = {}) {
  const studio = openPuzzle(GRID, session);
  const autofill = fakeAutofill();
  const context: ActionContext = {
    studio,
    services: fakeServices({ autofill }),
    layout: fakeLayout,
  };
  const actions = gridActions({ touch: () => false });
  const get = (id: string) => actions.find((one) => one.id === id)!;
  return { studio, autofill, context, actions, get };
}

describe("keys and commands", () => {
  it("one key starts it and stops it", () => {
    const b = bench();
    const offered = () => b.get("autofill.longer").applies?.(b.context);
    const press = {
      key: "Enter",
      ctrlKey: true,
      metaKey: false,
      shiftKey: false,
      altKey: false,
    };
    const has = () => actionForKey(b.actions, press, false, b.context)?.id;
    expect(has()).toBe("autofill.grid");
    b.autofill.run.set(workingRun());
    expect(has()).toBe("autofill.stop");
    // The letters are not in the grid yet: nothing says how it ended.
    b.autofill.run.set(endedRun({ ending: "ranOutOfTime", placed: false }));
    expect(has()).toBe("autofill.stop");
    expect(offered()).toBe(false);
    b.autofill.run.set(endedRun({ ending: "ranOutOfTime" }));
    expect(has()).toBe("autofill.grid");
    expect(offered()).toBe(true);
    b.autofill.run.set(endedRun({ ending: "filled" }));
    expect(offered()).toBe(false);
  });

  // The grid takes some keys itself (`studioKeys`). A command that lists one must do the same thing.
  it("a command's key does in the grid what the command does", () => {
    const cases: [id: string, key: string, session: Partial<SessionState>][] = [
      ["blackSquares.add", ".", { cursor: 6 }],
      ["blackSquares.remove", ".", { cursor: 5 }],
      ["blackSquares.addArea", ".", area(0, 1)],
      ["fill.clearArea", "Backspace", area(0, 1, 2)],
      ["fill.clearArea", "Delete", area(0, 1, 2)],
      ["select.all", "a", {}],
      ["select.none", "Escape", area(0, 1)],
    ];
    for (const [id, key, session] of cases) {
      const byCommand = bench(session);
      byCommand.get(id).run(byCommand.context);
      const byKey = bench(session);
      const input = boardInput(byKey.studio);
      const held = byKey.get(id).keys!.find((one) => one.key === key);
      expect(held, `${id} lists ${key}`).toBeDefined();
      input
        .read({
          key,
          metaKey: held!.mod === true,
          ctrlKey: false,
          shiftKey: false,
          altKey: false,
        })
        ?.forEach(input.send);
      expect(looks(byKey.studio), id).toEqual(looks(byCommand.studio));
      expect(byKey.studio.session.read().area, id).toEqual(
        byCommand.studio.session.read().area,
      );
    }
  });
});
