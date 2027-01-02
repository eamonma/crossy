// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { fitFirst } from "./FirstThatFits";

/** A place this wide, and ways to say its line that are as wide as these. */
function place(width: number, ways: readonly number[]) {
  const el = document.createElement("div");
  for (const wide of ways) {
    const way = document.createElement("div");
    way.dataset["wide"] = String(wide);
    el.append(way);
  }
  Object.defineProperties(el, {
    clientWidth: { get: () => width },
    scrollWidth: {
      get: () =>
        Math.max(
          width,
          ...[...el.children]
            .filter((way) => !(way as HTMLElement).hidden)
            .map((way) => Number((way as HTMLElement).dataset["wide"])),
        ),
    },
  });
  fitFirst(el);
  return [...el.children]
    .filter((way) => !(way as HTMLElement).hidden)
    .map((way) => Number((way as HTMLElement).dataset["wide"]));
}

it("shows the fullest way its place holds, and the others to nobody", () => {
  expect(place(500, [420, 300, 120])).toEqual([420]);
  expect(place(419, [420, 300, 120])).toEqual([300]);
  expect(place(299, [420, 300, 120])).toEqual([120]);
});

it("shows the last where none fits, which gives way by itself", () => {
  expect(place(80, [420, 300, 120])).toEqual([120]);
});
