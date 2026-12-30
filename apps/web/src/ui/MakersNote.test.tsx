// @vitest-environment happy-dom
// The maker's note and the copyright line (PROTOCOL.md section 12): each place says that there is a note,
// and none shows its words, which may give an answer away, until somebody opens it.
import { afterEach, describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { show } from "../crews/crews.test-util";
import type { Screen } from "../crews/crews.test-util";
import { puzzleOfView } from "../domain/puzzleView";
import { RoomPanel } from "./GameToolbar";
import { MakersNote, MakersNoteBar } from "./MakersNote";

const NOTE = "Read the circles last.\n\n<b>PIGEON</b> is at 17-Across.";
let screen: Screen | null = null;
afterEach(async () => {
  await screen?.close();
  screen = null;
});
const panel = (over: object) => (
  <RoomPanel
    title="Small Hours"
    author="Ada Vale"
    status="ongoing"
    checkCount={0}
    timer={null}
    shareUrl={null}
    inviteCode={null}
    link={undefined}
    {...over}
  />
);

describe("a maker's note", () => {
  for (const [place, node] of [
    ["over the clues", <MakersNote note={NOTE} />],
    ["under a phone's clue bar", <MakersNoteBar note={NOTE} />],
    ["in the room's facts", panel({ note: NOTE })],
  ] as const)
    it(`${place}: is closed until a person opens it, and is read as text`, async () => {
      screen = await show(node);
      expect(screen.text()).toContain(Copy.solve.note);
      expect(screen.text()).not.toMatch(/PIGEON|circles/);
      const button = screen.find(Copy.solve.note)!;
      expect(button.getAttribute("aria-expanded")).toBe("false");
      await screen.press(button);
      expect(button.getAttribute("aria-expanded")).toBe("true");
      // As it is written: nothing in it is markup, and its lines are kept.
      expect(document.body.textContent).toContain(NOTE);
      await screen.press(button);
      expect(document.body.textContent).not.toContain("PIGEON");
    });

  it("a puzzle with none says nothing of notes", async () => {
    screen = await show(
      <>
        <MakersNote note={undefined} />
        <MakersNoteBar note={undefined} />
        {panel({})}
      </>,
    );
    expect(screen.text()).not.toContain(Copy.solve.note);
    expect(document.querySelector("[data-part=copyright]")).toBeNull();
  });
});

describe("the copyright line", () => {
  it("is among the room's facts as the file has it", async () => {
    screen = await show(panel({ copyright: "© 2026 Ada Vale" }));
    expect(screen.text()).toContain("© 2026 Ada Vale");
  });

  it("comes with the note off the game's view, and neither is there when the view has neither", () => {
    const view = { rows: 1, cols: 2, blocks: [] };
    expect(
      puzzleOfView({ ...view, note: NOTE, copyright: "© Ada" }),
    ).toMatchObject({ note: NOTE, copyright: "© Ada" });
    const bare = puzzleOfView(view);
    expect(bare).not.toHaveProperty("note");
    expect(bare).not.toHaveProperty("copyright");
  });
});
