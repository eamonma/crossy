// What the crews and Slop routes each do with a request before a use case sees it, and with an answer
// that is asked for again and again (PROTOCOL.md sections 12d and 12e).
import { createHash } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import type { ApiEnv } from "../context";
import { fail } from "./errors";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** An id as Postgres writes it, or null for a string that is none. */
export const readId = (raw: string): string | null =>
  UUID.test(raw) ? raw.toLowerCase() : null;

/** The body as JSON. A body that will not parse reads as undefined, which every reader refuses. */
export const readBody = (c: Context): Promise<unknown> =>
  c.req.json().catch(() => undefined);

export const byUser = (c: Context<ApiEnv>): string => c.get("identity").userId;

export const noStore: MiddlewareHandler<ApiEnv> = (c, next) => {
  c.header("cache-control", "no-store");
  return next();
};

/** Refuses a guest, saying what needs the full account. */
export const fullAccount =
  (message: string): MiddlewareHandler<ApiEnv> =>
  async (c, next) =>
    c.get("identity").isAnonymous
      ? fail(c, "FULL_ACCOUNT_REQUIRED", message)
      : next();

/** Answer with a body and its tag, or `304` to a request that names the tag. */
export function answerTagged(c: Context, answer: unknown): Response {
  const body = JSON.stringify(answer);
  const tag = `"${createHash("sha256").update(body).digest("base64url")}"`;
  c.header("cache-control", "private, no-cache");
  c.header("etag", tag);
  if (names(c.req.header("if-none-match"), tag)) return c.body(null, 304);
  c.header("content-type", "application/json");
  return c.body(body);
}

/** Whether an `If-None-Match` names a tag. One that a proxy weakened still counts. */
const names = (header: string | undefined, tag: string): boolean =>
  (header ?? "")
    .split(",")
    .some((one) => one.trim().replace(/^W\//, "") === tag);
