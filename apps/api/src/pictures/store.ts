// Where the pictures of puzzles are kept: beside them, each once, under its own hash (DESIGN.md D51). The
// port, and its one adapter, a private S3 bucket. The requests are signed here with node's own crypto, so
// no package is needed for the two there are.
import { createHash, createHmac } from "node:crypto";
import type { PictureType } from "@crossy/protocol";

export interface PictureStore {
  /** Keep a picture under its hash. Keeping it again changes nothing. */
  put(hash: string, bytes: Uint8Array, type: PictureType): Promise<void>;
  /** The bytes under a hash, or null when there are none. */
  get(hash: string): Promise<Uint8Array | null>;
}

export interface BucketConfig {
  /** The address of the service, without the bucket: `https://t3.storageapi.dev`. */
  readonly endpoint: string;
  readonly bucket: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

const NAMES = {
  endpoint: "PICTURES_ENDPOINT",
  bucket: "PICTURES_BUCKET",
  region: "PICTURES_REGION",
  accessKeyId: "PICTURES_ACCESS_KEY_ID",
  secretAccessKey: "PICTURES_SECRET_ACCESS_KEY",
} as const satisfies Record<keyof BucketConfig, string>;

/** The bucket the environment names, or null with what is missing of it. */
export function readBucketConfig(
  env: Readonly<Record<string, string | undefined>>,
):
  | { readonly config: BucketConfig }
  | { readonly config: null; readonly missing: readonly string[] } {
  const missing = Object.values(NAMES).filter((name) => !env[name]);
  if (missing.length > 0) return { config: null, missing };
  const read = Object.entries(NAMES).map(([field, name]) => [field, env[name]]);
  return { config: Object.fromEntries(read) as unknown as BucketConfig };
}

const sha256 = (data: string | Uint8Array): string =>
  createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Uint8Array, data: string): Buffer =>
  createHmac("sha256", key).update(data).digest();

/** The headers of one request to the bucket, signed (AWS Signature Version 4). Header names are lowercase
 * and the path needs no escaping. */
export function signed(
  { region, accessKeyId, secretAccessKey }: BucketConfig,
  request: {
    readonly method: "GET" | "PUT";
    readonly url: URL;
    readonly headers?: Readonly<Record<string, string>>;
    readonly body?: Uint8Array;
  },
  now: Date,
): Record<string, string> {
  const at = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const day = at.slice(0, 8);
  const headers: Record<string, string> = {
    ...request.headers,
    host: request.url.host,
    "x-amz-content-sha256": sha256(request.body ?? ""),
    "x-amz-date": at,
  };
  const names = Object.keys(headers).sort();
  const asked = [
    request.method,
    request.url.pathname,
    "",
    ...names.map((name) => `${name}:${headers[name]!}`),
    "",
    names.join(";"),
    headers["x-amz-content-sha256"],
  ].join("\n");
  const scope = `${day}/${region}/s3/aws4_request`;
  const key = [day, region, "s3", "aws4_request"].reduce<string | Buffer>(
    hmac,
    `AWS4${secretAccessKey}`,
  );
  const signature = hmac(
    key,
    ["AWS4-HMAC-SHA256", at, scope, sha256(asked)].join("\n"),
  ).toString("hex");
  const { host, ...sent } = headers;
  void host; // fetch writes it from the address
  return {
    ...sent,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope},SignedHeaders=${names.join(";")},Signature=${signature}`,
  };
}

/** Long enough for the largest picture, and short enough that adding a puzzle does not hang on it. */
const TIMEOUT_MS = 10_000;

export function createBucketStore(
  config: BucketConfig,
  send: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): PictureStore {
  const { protocol, host } = new URL(config.endpoint);
  const ask = async (
    method: "GET" | "PUT",
    hash: string,
    body?: Uint8Array,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<Response> => {
    const url = new URL(
      `${protocol}//${config.bucket}.${host}/pictures/${hash}`,
    );
    const request = { method, url, headers, ...(body && { body }) };
    return send(url, {
      method,
      headers: signed(config, request, now()),
      ...(body && { body: body as Uint8Array<ArrayBuffer> }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  };
  // The answer's own words may name the bucket, so only its status is said.
  const refused = (answer: Response): Error =>
    new Error(`the picture bucket answered ${answer.status}`);
  return {
    async put(hash, bytes, type) {
      const answer = await ask("PUT", hash, bytes, { "content-type": type });
      await answer.body?.cancel();
      if (!answer.ok) throw refused(answer);
    },
    async get(hash) {
      const answer = await ask("GET", hash);
      if (answer.ok) return new Uint8Array(await answer.arrayBuffer());
      await answer.body?.cancel();
      if (answer.status === 404) return null;
      throw refused(answer);
    },
  };
}
