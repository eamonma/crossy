import { derive } from "@crossy/studio";
import { expect, test } from "vitest";
import type { Survey } from "../contracts";
import { drawn } from "../contracts/fakes";
import { todoOf } from "./todoOf";

const view = derive(drawn(["CAT", ".#.", "..."]));
const survey = {
  entries: view.entries.map(({ dir, row, col, squares }, i) => ({
    place: { dir, row, col },
    squares,
    wordsThatFit: 100,
    remaining: [1, 30, 4, 0][i]!,
    only: null,
  })),
  stuck: null,
} as unknown as Survey;
const said = (todo: ReturnType<typeof todoOf>) =>
  todo.groups.map(
    ({ id, rows }) =>
      `${id}: ${rows.map(({ entry }) => `${entry.number}${entry.dir[0]}`).join(" ")}`,
  );

test("each entry is in one group, the most pressing first", () => {
  const todo = todoOf(view, survey);
  expect(said(todo)).toEqual([
    "stuck: 2d",
    "few: 1d",
    "empty: 3a",
    "noClue: 1a",
  ]);
  expect(todo.left).toBe(4);
});

test("before the word list is here, an entry is not filled and no more is said", () => {
  expect(said(todoOf(view, null))).toEqual(["empty: 3a 1d 2d", "noClue: 1a"]);
});

test("an empty grid has not been started", () => {
  expect(todoOf(derive(drawn(["...", "..."])), null).notStarted).toBe(true);
  expect(todoOf(view, null).notStarted).toBe(false);
});
