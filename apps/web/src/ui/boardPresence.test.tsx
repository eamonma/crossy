// @vitest-environment happy-dom
// PROTOCOL.md section 4: a client never paints a participant's raw colour. Every surface shows the
// roster colour it stands for, so one person is one colour on the board, in the lists and beside
// their name.
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { boardColor, boardPresence } from "./boardPresence";
import { IDENTITY_ROSTER, identityColor } from "./identityRoster";
import { INITIAL_INK, initialInk } from "./initialInk";
import { SolvingNow } from "./SolvingNow";
import { buildRoster } from "./roster";
import { VoteChips } from "./checkVote/VoteChips";
import { electorChips } from "./checkVote/voteView";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** Slot 1, and no colour of the roster's own. */
const WIRE = "#000001";
const SLOT = IDENTITY_ROSTER[1]!;
const bo = {
  userId: "bo",
  displayName: "Bo",
  avatarUrl: null,
  color: WIRE,
  role: "solver" as const,
  connected: true,
};
const cursor = { userId: "bo", cell: 3, direction: "across" as const };

afterEach(() => document.body.replaceChildren());
const painted = (node: ReactNode): string => {
  const host = document.body.appendChild(document.createElement("div"));
  act(() => createRoot(host).render(node));
  return host.innerHTML.toLowerCase();
};

describe("a friend's colour", () => {
  it("on the board is their roster colour, light and dark", () => {
    for (const dark of [false, true]) {
      const entry = boardPresence([cursor], [bo], "me", dark).get(3)![0]!;
      expect(entry.color).toBe(dark ? SLOT.dark : SLOT.light);
      expect(boardColor([bo], "bo", dark)).toBe(entry.color);
      expect(entry.ink).toBe(initialInk(entry.color, dark));
    }
  });

  it("is a roster colour for someone the list does not have, and the viewer is not drawn", () => {
    const colors = IDENTITY_ROSTER.flatMap((s) => [s.light, s.dark]);
    expect(colors).toContain(boardColor([], "gone", false));
    expect(boardPresence([cursor], [bo], "bo", false).size).toBe(0);
  });

  it("keeps everyone on one square", () => {
    const two = [cursor, { ...cursor, userId: "cy" }];
    expect(boardPresence(two, [bo], "me", false).get(3)).toHaveLength(2);
  });

  it("is never the raw value in the solving list or a check vote", () => {
    const roster = buildRoster({
      participants: [bo],
      cursors: new Map([["bo", cursor]]),
      selfUserId: "me",
      selfSelection: null,
      across: [],
      down: [],
    });
    const vote = {
      openedSeq: 1,
      by: "bo",
      electorate: ["bo"],
      approvals: ["bo"],
      rejections: [],
      needed: 1,
      expiresAt: "2026-07-07T19:31:40Z",
    };
    const chips = electorChips(vote, [bo], "me");
    for (const html of [
      painted(<SolvingNow roster={roster} />),
      painted(<VoteChips chips={chips} />),
    ]) {
      expect(html).toContain(identityColor(WIRE, false).toLowerCase());
      expect(html).not.toContain(WIRE);
      // White does not read on orange by day, so the initial is dark.
      expect(html).toContain(`color: ${INITIAL_INK.dark}`);
    }
  });
});
