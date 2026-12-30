import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createBucketStore, readBucketConfig, signed } from "./store";

const config = {
  endpoint: "https://store.example",
  bucket: "crossy-pictures",
  region: "auto",
  accessKeyId: "KEY",
  secretAccessKey: "SECRET",
};
const HASH = "ab".repeat(32);

describe("a signed request", () => {
  it("is signed as the service's own published example is", () => {
    // Amazon S3 API reference, "Example: GET Object".
    const headers = signed(
      {
        ...config,
        region: "us-east-1",
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      },
      {
        method: "GET",
        url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
        headers: { range: "bytes=0-9" },
      },
      new Date("2013-05-24T00:00:00.000Z"),
    );
    expect(headers["authorization"]).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request," +
        "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date," +
        "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
  });
});

describe("the bucket", () => {
  const answering = (answer: () => Response) => {
    const send = vi.fn<typeof fetch>(() => Promise.resolve(answer()));
    return { send, store: createBucketStore(config, send) };
  };

  it("keeps a picture under its hash, with its kind and the sum of its bytes", async () => {
    const { send, store } = answering(() => new Response(null));
    await store.put(HASH, new Uint8Array([1, 2, 3]), "image/png");
    const [url, init] = send.mock.calls[0]!;
    expect(String(url)).toBe(
      `https://crossy-pictures.store.example/pictures/${HASH}`,
    );
    expect(init).toMatchObject({
      method: "PUT",
      headers: {
        "content-type": "image/png",
        "x-amz-content-sha256": createHash("sha256")
          .update(new Uint8Array([1, 2, 3]))
          .digest("hex"),
      },
    });
  });

  it("gives the bytes back, null for none, and throws what is neither without its words", async () => {
    const bytes = new Uint8Array([4, 5]);
    expect(await answering(() => new Response(bytes)).store.get(HASH)).toEqual(
      bytes,
    );
    const gone = () => new Response("no such key", { status: 404 });
    expect(await answering(gone).store.get(HASH)).toBeNull();
    const shut = () => new Response("bucket crossy-pictures", { status: 403 });
    await expect(answering(shut).store.get(HASH)).rejects.toThrow(
      /^the picture bucket answered 403$/,
    );
    await expect(
      answering(shut).store.put(HASH, bytes, "image/gif"),
    ).rejects.toThrow("403");
  });

  it("is configured by five variables, all of them or none", () => {
    const env = {
      PICTURES_ENDPOINT: "https://store.example",
      PICTURES_BUCKET: "crossy-pictures",
      PICTURES_REGION: "auto",
      PICTURES_ACCESS_KEY_ID: "KEY",
      PICTURES_SECRET_ACCESS_KEY: "SECRET",
    };
    expect(readBucketConfig(env)).toEqual({ config });
    expect(readBucketConfig({ ...env, PICTURES_REGION: "" })).toEqual({
      config: null,
      missing: ["PICTURES_REGION"],
    });
  });
});
