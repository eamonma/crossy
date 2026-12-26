// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeClipboard } from "./clipboard";

const writeText = vi.fn(() => Promise.resolve());
const write = vi.fn((items: { given: Record<string, Promise<Blob>> }[]) =>
  Promise.all(items.map((item) => item.given["text/plain"])).then(() => {}),
);
class Item {
  constructor(readonly given: Record<string, Promise<Blob>>) {}
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ClipboardItem", Item);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText, write },
    configurable: true,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("writing to the clipboard", () => {
  it("hands over text that is still on its way inside the press, which is all Safari allows", async () => {
    let arrive: (text: string) => void = () => {};
    const done = writeClipboard(new Promise((to) => (arrive = to)));
    expect(write).toHaveBeenCalledOnce();
    arrive("https://x");
    await done;
    const blob = await write.mock.calls[0]![0][0]!.given["text/plain"]!;
    expect(await blob.text()).toBe("https://x");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("writes text that is here as it always has", async () => {
    await writeClipboard("https://x");
    expect(writeText).toHaveBeenCalledWith("https://x");
    expect(write).not.toHaveBeenCalled();
  });

  it("waits for the text where a browser takes nothing else", async () => {
    vi.stubGlobal("ClipboardItem", undefined);
    await writeClipboard(Promise.resolve("https://x"));
    expect(writeText).toHaveBeenCalledWith("https://x");
  });

  it("fails when the text never comes", async () => {
    await expect(
      writeClipboard(Promise.reject(new Error("offline"))),
    ).rejects.toThrow();
  });
});
