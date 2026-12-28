// @vitest-environment happy-dom
// The tab says that something waits while nobody looks, over whatever title the page has
// (design/solve/ASKING.md A24).
import { beforeEach, describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { sayMaking, sayNothing } from "../slop/tabTitle";
import { sayWaiting } from "./tabTitle";

const WAITING = Copy.asking.tab;
beforeEach(() => {
  sayWaiting(false);
  sayNothing();
  document.title = "Crossy";
});

describe("A24 the tab", () => {
  it("A24: says so, once however often, and is itself again", () => {
    sayWaiting(true);
    sayWaiting(true);
    expect(document.title).toBe(WAITING);
    sayWaiting(false);
    expect(document.title).toBe("Crossy");
    sayWaiting(false);
    expect(document.title).toBe("Crossy");
  });

  it("A24: a puzzle being made keeps its own title under it, whichever comes first", () => {
    sayMaking();
    sayWaiting(true);
    expect(document.title).toBe(WAITING);
    sayWaiting(false);
    expect(document.title).toBe(Copy.slop.tab.making);
    sayNothing();
    expect(document.title).toBe("Crossy");

    sayWaiting(true);
    sayMaking();
    expect(document.title).toBe(WAITING);
    sayNothing();
    sayWaiting(false);
    expect(document.title).toBe("Crossy");
  });
});
