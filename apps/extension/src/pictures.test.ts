// A puzzle's pictures, read by the extension (PROTOCOL.md section 12). Every address is made up.
import { afterEach, describe, expect, it, vi } from "vitest";
import { PICTURE_MAX_BYTES } from "@crossy/protocol";
import { buildEnvelope } from "./envelope";
import { syntheticNytPuzzle } from "./nyt/fixtures";
import { namedPictures, withPictures } from "./pictures";
import {
  mayAskForPictures,
  pictureOrigins,
  requestIngestPermissions,
} from "./settings";

const [WALL, FILM] = ["https://one.example/wall", "https://two.example/film"];
const document = (
  overlays: unknown,
  assets: unknown = [{ uri: WALL }, { uri: FILM }],
) => ({
  ...syntheticNytPuzzle,
  assets,
  body: [{ ...syntheticNytPuzzle.body[0], overlays }],
});
const envelope = (...asked: Parameters<typeof document>) =>
  buildEnvelope("nyt", document(...asked));
const BOTH = { beforeStart: 1, afterSolve: 2 };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the pictures a document names", () => {
  it("are found by their place in its list, from 1, and say which they are", () => {
    expect(namedPictures(envelope(BOTH))).toEqual([
      { place: "board", url: WALL },
      { place: "ending", url: FILM },
    ]);
    expect(namedPictures(envelope({ afterSolve: 1 }))).toEqual([
      { place: "ending", url: WALL },
    ]);
  });

  it("are none where the document is not as it is known to be, and none on an address that is not secure", () => {
    for (const odd of [
      envelope(undefined),
      envelope({ beforeStart: 3 }),
      envelope({ beforeStart: "1" }),
      envelope(BOTH, null),
      envelope(BOTH, [{}, { uri: 4 }]),
      envelope(BOTH, [{ uri: "http://one.example/a" }, { uri: "data:," }]),
      buildEnvelope("nyt", null),
      buildEnvelope("guardian", document(BOTH)),
    ])
      expect(namedPictures(odd)).toEqual([]);
  });
});

describe("the envelope with its pictures", () => {
  it("carries each beside the document, which is as it was (D21)", async () => {
    const read = vi.fn<typeof fetch>((url) =>
      Promise.resolve(new Response(url === WALL ? "wall" : "film")),
    );
    const bare = envelope(BOTH);
    const full = await withPictures(bare, read);
    expect(full).toEqual({
      ...bare,
      pictures: [
        { place: "board", data: btoa("wall") },
        { place: "ending", data: btoa("film") },
      ],
    });
    expect(full.document).toBe(bare.document);
    expect(read.mock.calls[0]).toMatchObject([
      WALL,
      { credentials: "include" },
    ]);
  });

  it("goes without one that cannot be read, is refused or is too large, and never fails for it", async () => {
    vi.spyOn(console, "warn").mockReturnValue();
    const large = new Blob([new Uint8Array(PICTURE_MAX_BYTES + 1)]);
    for (const wall of [
      () => Promise.reject(new TypeError("Failed to fetch")),
      () => Promise.resolve(new Response("", { status: 403 })),
      () => Promise.resolve(new Response(large)),
    ]) {
      const read = vi.fn<typeof fetch>((url) =>
        url === WALL ? wall() : Promise.resolve(new Response("film")),
      );
      expect((await withPictures(envelope(BOTH), read)).pictures).toEqual([
        { place: "ending", data: btoa("film") },
      ]);
    }
    const none = envelope({ beforeStart: 1 });
    const down = vi.fn<typeof fetch>(() => Promise.reject(new TypeError()));
    expect(await withPictures(none, down)).toBe(none);
  });

  it("asks for nothing when the document names none", async () => {
    const read = vi.fn<typeof fetch>();
    const bare = buildEnvelope("guardian", {});
    expect(await withPictures(bare, read)).toBe(bare);
    expect(read).not.toHaveBeenCalled();
  });
});

describe("the one request a click makes for access", () => {
  const API = "https://rest.crossy.party";
  const chromeWith = (
    request: (asked: { origins: string[] }) => boolean,
    held: readonly string[] = [],
  ) => {
    const permissions = {
      request: vi.fn((asked: { origins: string[] }) =>
        Promise.resolve(request(asked)),
      ),
      contains: vi.fn(({ origins }: { origins: string[] }) =>
        Promise.resolve(origins.every((one) => held.includes(one))),
      ),
    };
    vi.stubGlobal("chrome", { permissions, storage: { local } });
    return permissions;
  };
  const kept: Record<string, unknown> = {};
  const local = {
    get: (key: string) => Promise.resolve({ [key]: kept[key] }),
    set: (items: object) => Promise.resolve(void Object.assign(kept, items)),
  };
  afterEach(() => {
    for (const key of Object.keys(kept)) delete kept[key];
  });

  it("names each picture's host once, with the API, in one call and before anything is awaited (Firefox law)", () => {
    const { request } = chromeWith(() => true);
    const named = [...namedPictures(envelope(BOTH)), { url: `${WALL}2` }];
    void requestIngestPermissions(API, pictureOrigins(named));
    expect(request.mock.calls).toEqual([
      [
        {
          origins: [
            "https://rest.crossy.party/*",
            "https://one.example/*",
            "https://two.example/*",
          ],
        },
      ],
    ]);
  });

  it("goes on without the pictures when only they are refused, and stops when Crossy is", async () => {
    const pictures = pictureOrigins(namedPictures(envelope(BOTH)));
    chromeWith(() => false, ["https://rest.crossy.party/*"]);
    expect(await requestIngestPermissions(API, pictures)).toBe(true);
    chromeWith(() => false);
    expect(await requestIngestPermissions(API, pictures)).toBe(false);
  });

  it("may ask for a host once: not where it is allowed, nor where the pictures were refused, until they are allowed", async () => {
    const API_HOST = "https://rest.crossy.party/*";
    const [one, two] = ["https://one.example", "https://two.example"];
    chromeWith(() => false, [API_HOST, `${one}/*`]);
    expect(await mayAskForPictures([one])).toBe(false);
    expect(await mayAskForPictures([one, two])).toBe(true);

    await requestIngestPermissions(API, [two]);
    expect(await mayAskForPictures([two])).toBe(false);
    expect(await mayAskForPictures(["https://three.example"])).toBe(true);

    chromeWith(() => true, [API_HOST]);
    await requestIngestPermissions(API, [two]);
    expect(await mayAskForPictures([two])).toBe(true);
  });

  it("does not take a refusal of Crossy for one of the pictures", async () => {
    chromeWith(() => false);
    await requestIngestPermissions(API, ["https://two.example"]);
    expect(await mayAskForPictures(["https://two.example"])).toBe(true);
  });
});
