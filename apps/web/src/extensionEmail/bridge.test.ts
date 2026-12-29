// @vitest-environment happy-dom
// The page's side of the talk with the extension's content script, over this window only.
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectToExtension } from "./bridge";
import type { ExtensionLink } from "./bridge";

let link: ExtensionLink | undefined;
let stopScript = (): void => {};
afterEach(() => {
  link?.close();
  stopScript();
  vi.useRealTimers();
});

type Heard = Record<string, unknown>;

function say(data: unknown, from: Partial<MessageEventInit> = {}): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data,
      origin: window.location.origin,
      source: window,
      ...from,
    }),
  );
}

/** Capture what the page posts, and to which origin. */
function listen(answer: (message: Heard) => void = () => {}) {
  const heard: Heard[] = [];
  const post = vi
    .spyOn(window, "postMessage")
    .mockImplementation((message: unknown, target?: unknown) => {
      expect(target).toBe(window.location.origin);
      heard.push(message as Heard);
      answer(message as Heard);
    });
  stopScript = () => post.mockRestore();
  return heard;
}

describe("connectToExtension", () => {
  it("says hello and reports whether the extension is waiting", () => {
    const heard = listen();
    const states: string[] = [];
    link = connectToExtension((state) => states.push(state));
    expect(heard).toEqual([{ type: "crossy/ext-email/hello" }]);
    say({ type: "crossy/ext-email/state", waiting: true });
    say({ type: "crossy/ext-email/state", waiting: false });
    expect(states).toEqual(["waiting", "ended"]);
  });

  it("reports missing when nothing answers, and recovers if an answer comes late", () => {
    vi.useFakeTimers();
    listen();
    const states: string[] = [];
    link = connectToExtension((state) => states.push(state));
    vi.advanceTimersByTime(5_000);
    expect(states).toEqual(["missing"]);
    say({ type: "crossy/ext-email/state", waiting: true });
    expect(states).toEqual(["missing", "waiting"]);
  });

  it("ignores another origin and another window", () => {
    listen();
    const states: string[] = [];
    link = connectToExtension((state) => states.push(state));
    const waiting = { type: "crossy/ext-email/state", waiting: true };
    say(waiting, { origin: "https://evil.test" });
    say(waiting, { source: null });
    expect(states).toEqual([]);
  });

  it("hands over the address and the code, and resolves with the answer to that hand-over", async () => {
    const heard = listen((message) => {
      if (message["type"] !== "crossy/ext-email/code") return;
      say({ type: "crossy/ext-email/result", id: "other", result: "ok" });
      say({
        type: "crossy/ext-email/result",
        id: message["id"],
        result: "rejected",
      });
    });
    link = connectToExtension(() => {});
    await expect(link.handOver("ada@example.com", "12345678")).resolves.toBe(
      "rejected",
    );
    expect(heard[1]).toMatchObject({
      type: "crossy/ext-email/code",
      email: "ada@example.com",
      code: "12345678",
    });
  });

  it("reads silence and an unknown answer as the network, never as success", async () => {
    vi.useFakeTimers();
    listen();
    link = connectToExtension(() => {});
    const silent = link.handOver("ada@example.com", "12345678");
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(silent).resolves.toBe("network");
    stopScript();
    listen((message) =>
      say({
        type: "crossy/ext-email/result",
        id: message["id"],
        result: "odd",
      }),
    );
    await expect(link.handOver("a@b.co", "12345678")).resolves.toBe("network");
  });
});
