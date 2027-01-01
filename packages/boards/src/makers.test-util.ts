// What a maker might put on a board beside a look: a pattern drawn on one square and repeated, colored squares,
// lamps that light the dark, and a hole that letters sink into.
import type { Mark, Place, Strip } from "@crossy/protocol/boards";
import { SQUARE, edgeOf, ellipse, middleOf, squares } from "./looks/geometry";
import { FIFTEEN } from "./grids.test-util";

const { cols, rows, blocks } = FIFTEEN;
const black = [...blocks];
const box = [0, 0, cols * 100, rows * 100] as const;
const frame = { x: 0, y: 0, w: cols, h: rows };
const both = (...all: string[]) => ({ day: all, night: all });
const places = (cells: readonly number[]): Place[] =>
  cells.map((cell) => [...middleOf(FIFTEEN, cell)]);
const row = (n: number): number[] =>
  Array.from({ length: cols }, (_, i) => n * cols + i);

/** Two marks on every square, one of them over its edge, seen only inside the rounded black ones. */
const pattern: Mark = {
  in: 1,
  marks: [
    { path: 0, at: squares(FIFTEEN, black) },
    {
      path: 2,
      color: 1,
      size: 0.3,
      at: squares(FIFTEEN, [...black, ...black.map((i) => i + 1)]),
    },
    {
      path: 3,
      color: 2,
      line: 10,
      at: places(black),
      turn: [45, 225],
      ease: "gentle",
    },
  ],
};
export const HOLE = [5 * cols + 3, 5 * cols + 4, 5 * cols + 5];
export const MAKERS: Strip = {
  things: [
    {
      id: "pattern",
      drawing: {
        box,
        paths: [
          SQUARE,
          edgeOf(FIFTEEN, 45),
          ellipse([0, 0], 100),
          "M-60 0 L60 0",
        ],
        marks: [pattern],
      },
    },
    {
      id: "squares",
      on: "open",
      drawing: {
        box,
        paths: [SQUARE],
        marks: [
          { path: 0, at: squares(FIFTEEN, row(7)) },
          { path: 0, color: 1, at: squares(FIFTEEN, row(1).slice(7)) },
        ],
      },
    },
    {
      id: "hole",
      drawing: {
        box,
        paths: [SQUARE, ellipse([0, 0], 100)],
        // One square after another, each cut to its own.
        marks: [
          {
            path: 1,
            in: 0,
            at: HOLE.map((cell, i): Place => {
              const [x, y] = middleOf(FIFTEEN, cell);
              return [x - 50, y - 50, 0, 1, i / HOLE.length];
            }),
            x: 50,
            y: 50,
            size: [0, 0.8],
            when: [0, 1 / HOLE.length],
            ease: "settle",
          },
        ],
      },
    },
    {
      id: "lamplight",
      over: "dark",
      drawing: {
        box,
        paths: [],
        marks: [
          {
            glow: 190,
            see: [0, 0.8],
            at: places(black.filter((_, i) => i % 4 === 0)),
          },
        ],
      },
    },
  ],
  boards: [
    {
      things: {
        pattern: {
          shown: 1,
          frame,
          colors: both("#3a2352", "#e9637a", "#f7c65b"),
        },
      },
    },
    {
      things: {
        pattern: { state: 1 },
        squares: {
          shown: 1,
          way: "left",
          frame,
          colors: both("#ffd7a8", "#bfe3d4"),
        },
      },
    },
    {
      hold: 1000,
      dark: { to: 1 },
      things: {
        lamplight: {
          shown: 1,
          state: 1,
          frame,
          colors: both("#ffd25a"),
          when: [0, 0],
        },
        hole: {
          shown: 1,
          state: 1,
          frame,
          colors: both("#0c0a10"),
          when: [0.5, 0.5],
          moves: [0.5, 0.8],
        },
      },
      gone: { cells: HOLE, when: [0.5, 0.8] },
      lit: { cells: [105, 107, 109, 111], line: "COSH" },
    },
  ],
};
