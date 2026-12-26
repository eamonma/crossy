import { expect, it } from "vitest";
import { orNothing } from "./orNothing";

it("a drawing that will not load is not drawn, and takes nothing with it", async () => {
  const Drawing = () => null;
  const here = await orNothing(() => Promise.resolve({ default: Drawing }))();
  expect(here.default).toBe(Drawing);
  const gone = await orNothing<object>(() =>
    Promise.reject(new Error("404")),
  )();
  expect((gone.default as () => unknown)()).toBeNull();
});
