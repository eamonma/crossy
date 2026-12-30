// The Share card button's work, with the server and the browser stood in for.
import { describe, expect, it, vi } from "vitest";
import { cardFilename, fetchCard, groundFromTheme, sendCard } from "./sendCard";
import type { Hands } from "./sendCard";

const PNG = new Blob([new Uint8Array([137, 80, 78, 71])], {
  type: "image/png",
});
const cardUrl = () => Promise.resolve("https://crossy.ing/s/abc/card.png?v=2");
const answer = (status: number, headers: Record<string, string> = {}) =>
  status === 200
    ? new Response(PNG, { status, headers: { "content-type": "image/png" } })
    : new Response(null, { status, headers });

describe("the picture", () => {
  it("is the server's tall one on the page's ground, at the address the link gave, with no cookie", async () => {
    const get = vi.fn().mockResolvedValue(answer(200));
    const picture = await fetchCard({ cardUrl }, "dark", get);
    expect(picture.type).toBe("image/png");
    expect(get).toHaveBeenCalledOnce();
    const [url, init] = get.mock.calls[0]!;
    expect(url).toBe(
      "https://crossy.ing/s/abc/card.png?v=2&variant=portrait&ground=dark",
    );
    expect(init).toMatchObject({ credentials: "omit" });
  });

  it("is asked for again when too many are waiting, after as long as the server said", async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce(answer(503, { "retry-after": "3" }))
      .mockResolvedValueOnce(answer(503))
      .mockResolvedValueOnce(answer(200));
    const pause = vi.fn().mockResolvedValue(undefined);
    await fetchCard({ cardUrl }, "light", get, pause);
    expect(pause.mock.calls).toEqual([[3000], [5000]]);
  });

  it("is given up after three times, and at once for any other answer", async () => {
    const pause = vi.fn().mockResolvedValue(undefined);
    const busy = vi.fn().mockImplementation(async () => answer(503));
    await expect(fetchCard({ cardUrl }, "light", busy, pause)).rejects.toThrow(
      "503",
    );
    expect(busy).toHaveBeenCalledTimes(3);
    const gone = vi.fn().mockResolvedValue(answer(404));
    await expect(fetchCard({ cardUrl }, "light", gone)).rejects.toThrow("404");
    expect(gone).toHaveBeenCalledOnce();
  });

  it("is not whatever else an address may answer with", async () => {
    const page = new Response("<p>hello</p>", {
      headers: { "content-type": "text/html" },
    });
    await expect(
      fetchCard({ cardUrl }, "light", vi.fn().mockResolvedValue(page)),
    ).rejects.toThrow("not a picture");
  });
});

const refusal = (name: string): Error =>
  Object.assign(new Error(name), { name });
function hands(over: Partial<Hands> = {}): Hands {
  return {
    canShareFiles: false,
    canWriteClipboardImage: false,
    share: vi.fn().mockResolvedValue(undefined),
    copy: vi.fn().mockResolvedValue(undefined),
    download: vi.fn(),
    ...over,
  };
}
const here = Promise.resolve(PNG);
const none = (): Promise<Blob> => {
  const picture = Promise.reject<Blob>(new Error("no picture"));
  picture.catch(() => {});
  return picture;
};

describe("sending it", () => {
  it("opens the share sheet with the picture as a file where there is one", async () => {
    const own = hands({ canShareFiles: true, canWriteClipboardImage: true });
    expect(await sendCard(here, "crossy-1.png", own)).toBe("shared");
    const file = vi.mocked(own.share).mock.calls[0]![0];
    expect([file.name, file.type]).toEqual(["crossy-1.png", "image/png"]);
    expect(own.download).not.toHaveBeenCalled();
  });

  it("does nothing more when the person closes the sheet", async () => {
    const share = vi.fn().mockRejectedValue(refusal("AbortError"));
    const own = hands({ canShareFiles: true, share });
    expect(await sendCard(here, "a.png", own)).toBe("canceled");
    expect(own.download).not.toHaveBeenCalled();
  });

  it("asks for another press when the first is too long ago for the sheet, and the next one opens it", async () => {
    const share = vi
      .fn()
      .mockRejectedValueOnce(refusal("NotAllowedError"))
      .mockResolvedValueOnce(undefined);
    const own = hands({ canShareFiles: true, share });
    expect(await sendCard(here, "a.png", own)).toBe("ready");
    expect(own.download).not.toHaveBeenCalled();
    expect(await sendCard(here, "a.png", own, true)).toBe("shared");
  });

  it("downloads it when the sheet will not open at all", async () => {
    const share = vi.fn().mockRejectedValue(refusal("NotAllowedError"));
    const own = hands({ canShareFiles: true, share });
    expect(await sendCard(here, "a.png", own, true)).toBe("downloaded");
    expect(own.download).toHaveBeenCalledWith(PNG, "a.png");
  });

  it("asks the clipboard before the picture is here, or Safari refuses", () => {
    const own = hands({ canWriteClipboardImage: true });
    const coming = new Promise<Blob>(() => {});
    void sendCard(coming, "a.png", own);
    // Nothing has been awaited yet.
    expect(own.copy).toHaveBeenCalledWith(coming);
  });

  it("downloads it when the clipboard refuses, or there is neither", async () => {
    const copy = vi.fn().mockRejectedValue(refusal("NotAllowedError"));
    const refused = hands({ canWriteClipboardImage: true, copy });
    expect(await sendCard(here, "a.png", refused)).toBe("downloaded");
    expect(await sendCard(here, "a.png", hands())).toBe("downloaded");
  });

  it.each([
    ["the sheet", { canShareFiles: true }],
    ["the clipboard", { canWriteClipboardImage: true }],
    ["a download", {}],
  ])(
    "fails, and sends nothing, when there is no picture for %s",
    async (_, can) => {
      const own = hands({
        ...can,
        copy: (picture) => picture.then(() => undefined),
      });
      expect(await sendCard(none(), "a.png", own)).toBe("failed");
      expect(own.share).not.toHaveBeenCalled();
      expect(own.download).not.toHaveBeenCalled();
    },
  );
});

it("takes the page's ground, and names the file after the game", () => {
  expect([null, "light", "dark"].map(groundFromTheme)).toEqual([
    "light",
    "light",
    "dark",
  ]);
  expect(cardFilename("0f6c2b1a-1111-4222-8333-444455556666")).toBe(
    "crossy-0f6c2b1a.png",
  );
});
