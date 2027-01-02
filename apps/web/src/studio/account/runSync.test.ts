// What this device remembers of the account from before the document's schema went up (INV-S9).
import { describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { merge } from "@crossy/studio";
import { drawing, drawn } from "../contracts/fakes";
import type { AccountPort, StudioDocument, SyncRecord } from "../contracts";
import { runSync } from "./runSync";

const before = (document: StudioDocument): StudioDocument => ({
  ...document,
  schemaVersion: 1 as unknown as 2,
});
const unused = () => Promise.reject(new Error("not asked for"));

function begin(record: SyncRecord, working: StudioDocument, port: object) {
  let shown = working;
  return {
    shown: () => shown,
    sync: runSync({
      id: "p",
      port: {
        open: unused,
        create: unused,
        save: unused,
        ...port,
      } as unknown as AccountPort,
      merge,
      copy: {
        read: () => shown,
        subscribe: () => () => {},
        show: (document) => (shown = document),
        store: () => Promise.resolve(1),
      },
      storage: {
        keep: () => Promise.resolve(true),
        forgetAccount: () => Promise.resolve(),
      },
      record,
      now: Date.now,
    }),
  };
}

describe("a puzzle remembered in an older schema", () => {
  it("INV-S9: is saved already when nothing but its schema differs, so opening it sends nothing", () => {
    const cat = drawn(["CAT"]);
    const base = { revision: 3, document: before(cat) };
    const { sync } = begin({ base, sent: null }, cat, {});
    expect(sync.read().status).toEqual({ status: "saved" });
    sync.stop();
  });

  it("INV-S6, INV-S9: a save that was never answered goes again in today's schema, and meets what a newer Crossy saved", async () => {
    const base = drawn(["...", "###", "..."]);
    const mine = drawn(["C..", "###", "..."]);
    const theirs = drawn(["...", "###", "..T"]);
    const saved: [StudioDocument, number][] = [];
    const save = vi.fn((_: string, document: StudioDocument, from: number) => {
      saved.push([document, from]);
      return Promise.resolve(
        from === 5
          ? { status: "saved", revision: 6 }
          : { status: "changedElsewhere" },
      );
    });
    const open = () =>
      Promise.resolve({
        status: "opened",
        revision: 5,
        document: theirs,
        savedAt: 0,
      });
    const { sync, shown } = begin(
      {
        base: { revision: 4, document: before(base) },
        sent: { document: before(mine), from: 4, keepPrevious: false },
      },
      mine,
      { save, open },
    );
    await waitFor(() =>
      expect(sync.read().status).toEqual({ status: "saved" }),
    );
    sync.stop();
    expect(drawing(shown())).toEqual(["C..", "###", "..T"]);
    expect(saved.map(([d, from]) => [d.schemaVersion, from])).toEqual([
      [2, 4],
      [2, 5],
    ]);
  });
});
