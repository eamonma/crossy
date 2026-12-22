import { describe, expect, it } from "vitest";
import { runKeys } from "./keys";
import type { KeyInput, KeyMap } from "./keys";

const press = (key: string, over: Partial<KeyInput> = {}): KeyInput => ({
  key,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...over,
});

interface Ctx {
  open: boolean;
}
const map: KeyMap<Ctx, string> = [
  { key: "Escape", run: ({ open }) => (open ? ["close"] : null) },
  { key: "Escape", run: () => ["rebus"] },
  { key: "ArrowUp", run: (_, e) => [e.shiftKey ? "grow" : "up"] },
  { key: (e) => e.key === "a" && (e.metaKey || e.ctrlKey), run: () => ["all"] },
  { key: "a", run: () => ["letter"] },
  { key: "Tab", run: () => [] },
];
const run = (e: KeyInput, open = false) => runKeys(map, { open }, e);

describe("runKeys: an ordered map, and the first binding that answers wins", () => {
  it("a binding that returns null passes the key on", () => {
    expect(run(press("Escape"), true)).toEqual(["close"]);
    expect(run(press("Escape"), false)).toEqual(["rebus"]);
  });

  it("a key nothing binds is the browser's", () => {
    expect(run(press("F5"))).toBeNull();
  });

  it("an answer of nothing is still an answer: the key is handled", () => {
    expect(run(press("Tab"))).toEqual([]);
  });

  it("a named key never fires under Control, Command or Alt, so shortcuts stay whole", () => {
    expect(run(press("a"))).toEqual(["letter"]);
    expect(run(press("a", { metaKey: true }))).toEqual(["all"]);
    expect(run(press("a", { ctrlKey: true }))).toEqual(["all"]);
    expect(run(press("a", { altKey: true }))).toBeNull();
    expect(run(press("Escape", { metaKey: true }))).toBeNull();
  });

  it("Shift is the binding's to read", () => {
    expect(run(press("ArrowUp", { shiftKey: true }))).toEqual(["grow"]);
  });
});
