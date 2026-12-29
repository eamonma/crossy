// What a puzzle was printed with: its date, number, publisher and editor (DESIGN.md D44), as each format
// says them. The rule under every case: what a document does not plainly say is null, never worked out.
// Every document here is made up (DESIGN.md section 7).
import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { dispatchIngest } from "./dispatch";
import { NOTHING_PRINTED } from "./printed";

/** CAT over DOG with a block between them, in the shape of each outlet. */
const xwordinfo = (more: object = {}) => ({
  size: { rows: 1, cols: 3 },
  grid: ["C", "A", "T"],
  clues: { across: ["1. Feline"], down: [] },
  ...more,
});
const nyt = (more: object = {}) => ({
  format: "nyt",
  document: {
    body: [
      {
        cells: [{ answer: "C" }, { answer: "A" }, { answer: "T" }],
        clues: [
          {
            cells: [0, 1, 2],
            direction: "Across",
            label: "1",
            text: [{ plain: "Feline" }],
          },
        ],
        dimensions: { width: 3, height: 1 },
      },
    ],
    ...more,
  },
});
const guardian = (more: object = {}) => ({
  format: "guardian",
  document: {
    dimensions: { cols: 3, rows: 1 },
    entries: [
      {
        id: "1-across",
        clue: "Feline",
        direction: "across",
        length: 3,
        group: ["1-across"],
        position: { x: 0, y: 0 },
        solution: "CAT",
      },
    ],
    solutionAvailable: true,
    ...more,
  },
});
const amuselabs = (more: object = {}) => ({
  format: "amuselabs",
  document: Buffer.from(
    JSON.stringify({
      w: 3,
      h: 1,
      box: [["C"], ["A"], ["T"]],
      placedWords: [
        { x: 0, y: 0, acrossNotDown: true, clue: { clue: "Feline" } },
      ],
      ...more,
    }),
  ).toString("base64"),
});

const cellsWords = (more: object = {}) => ({
  format: "cells-words",
  document: {
    title: "Daily",
    width: 3,
    cells: [{ answer: "C" }, { answer: "A" }, { answer: "T" }],
    words: [{ clue: "Feline", direction: "across", indexes: [0, 1, 2] }],
    ...more,
  },
});

/** What is kept of a document, which is accepted whatever it says here. */
function printed(body: unknown) {
  const result = dispatchIngest(body);
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result.printed;
}

describe("what a puzzle was printed with", () => {
  it("is nothing at all when the document says nothing", () => {
    for (const body of [
      xwordinfo(),
      nyt(),
      guardian(),
      amuselabs(),
      cellsWords(),
    ])
      expect(printed(body)).toEqual(NOTHING_PRINTED);
  });

  it("xwordinfo: the date, whose weekday it also gives, the publisher and the editor", () => {
    expect(
      printed(
        xwordinfo({
          date: "12/5/1976",
          dow: "Sunday",
          publisher: "The Synthetic Times &amp; Post",
          editor: "  Ed Itor ",
          copyright: "1976, Somebody Else",
        }),
      ),
    ).toEqual({
      date: "1976-12-05",
      number: null,
      publisher: "The Synthetic Times & Post",
      editor: "Ed Itor",
    });
  });

  it("xwordinfo: no date when the weekday does not agree with it or is not there, so a day is never taken for a month", () => {
    for (const day of [
      { date: "5/12/1976", dow: "Sunday" },
      { date: "12/5/1976" },
      { date: "12/5/1976", dow: null },
      { date: "2/30/2026", dow: "Monday" },
      { date: "12/5/76", dow: "Sunday" },
      { date: "1976-12-05", dow: "Sunday" },
      { date: 19761205, dow: "Sunday" },
    ])
      expect(printed(xwordinfo(day)).date, JSON.stringify(day)).toBeNull();
  });

  it("nyt: the day it is dated and its editor; who publishes it is not in the document", () => {
    expect(
      printed(
        nyt({
          publicationDate: "2026-07-12",
          editor: "Ed Itor",
          copyright: "2026",
          id: 23456,
        }),
      ),
    ).toEqual({
      date: "2026-07-12",
      number: null,
      publisher: null,
      editor: "Ed Itor",
    });
    for (const publicationDate of ["2026-02-30", "07/12/2026", 20260712, null])
      expect(printed(nyt({ publicationDate })).date).toBeNull();
  });

  it("guardian: its number, and the day in London at the instant it gives", () => {
    const at = (iso: string) =>
      printed(guardian({ number: 29876, date: Date.parse(iso) }));
    expect(at("2026-01-05T00:00:00Z")).toEqual({
      date: "2026-01-05",
      number: 29876,
      publisher: null,
      editor: null,
    });
    // Midnight in a London summer is the evening before on UTC.
    expect(at("2026-07-05T23:00:00Z").date).toBe("2026-07-06");
    expect(at("2026-07-06T00:00:00Z").date).toBe("2026-07-06");
    for (const date of [0, -1, 1.5, "1767571200000", null, 8.64e15 + 1, 1e15])
      expect(printed(guardian({ date })).date, String(date)).toBeNull();
    for (const number of [0, -4, 2.5, "29876", null, 2 ** 31])
      expect(printed(guardian({ number })).number, String(number)).toBeNull();
  });

  it("amuselabs: nothing, since the moment it went online is on no clock we know", () => {
    expect(printed(amuselabs({ publishTime: 1767571200000 }))).toEqual(
      NOTHING_PRINTED,
    );
  });

  it("cells-words: nothing, since whose the rights are and the site's own id are neither", () => {
    expect(
      printed(
        cellsWords({
          copyright: "2026 The Synthetic Times",
          puzzleId: "synthetic-2026-12-28",
        }),
      ),
    ).toEqual(NOTHING_PRINTED);
  });

  it("a name that is no text, or none, is null, and one too long is cut like a title", () => {
    const { editor, publisher } = printed(
      xwordinfo({ editor: 7, publisher: "x".repeat(400) }),
    );
    expect(editor).toBeNull();
    expect(publisher).toHaveLength(200);
    expect(printed(xwordinfo({ editor: "   " })).editor).toBeNull();
  });
});
