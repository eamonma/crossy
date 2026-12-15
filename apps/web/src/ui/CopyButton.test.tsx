// @vitest-environment happy-dom
// CopyButton answers on itself, because it is still under the pointer: a copy swaps the label to
// Copied, and a clipboard the browser refused swaps it to say the copy failed, never silence.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { CopyButton } from "./CopyButton";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const writeText = vi.fn<(text: string) => Promise<void>>();
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  writeText.mockReset();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(<CopyButton resolve={() => "https://x"} label="Copy it" />),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function press(): Promise<void> {
  await act(async () => {
    host.querySelector("button")!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("CopyButton", () => {
  it("swaps to Copied when the clipboard took it", async () => {
    writeText.mockResolvedValue(undefined);
    await press();
    expect(host.textContent).toBe(Copy.share.copied);
  });

  it("says the copy failed, in place, when the browser refused the clipboard", async () => {
    writeText.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    await press();
    expect(host.textContent).toBe(Copy.share.copyFailed);
  });
});
