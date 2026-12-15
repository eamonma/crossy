import { afterEach, describe, expect, it, vi } from "vitest";
import { loadAvatar } from "./avatarImage";

const src = "https://cdn.example.test/avatar.gif";
const image = new Uint8Array(
  Buffer.from(
    "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
    "base64",
  ),
);

afterEach(() => vi.unstubAllGlobals());

describe("loadAvatar", () => {
  it.each([200, 404])(
    "checks HTTP %i before using the image body",
    async (status) => {
      const response = new Response(image, {
        status,
        headers: { "Content-Type": "image/gif" },
      });
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));

      const result = await loadAvatar(src);
      if (status === 200) {
        expect(result).toBeInstanceOf(Blob);
        expect(result).toMatchObject({ type: "image/gif", size: image.length });
      } else {
        expect(result).toBeNull();
      }
    },
  );

  it("keeps URLs from hosts that allow embedding but block fetch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );

    await expect(loadAvatar(src)).resolves.toBe(src);
  });
});
