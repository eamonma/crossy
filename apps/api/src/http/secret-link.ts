// A link that is a secret: a crew's (PROTOCOL.md section 12d) and a waiting room's (section 12e). It is on
// the web app's own address. Whoever holds the token is let in, so a token is never logged.
import { randomBytes } from "node:crypto";
import type { AppDeps } from "../context";

const WEB_ORIGIN = "https://crossy.party";
/** 128 bits: 22 characters of base64url (`CREW_TOKEN`, `SLOP_TOKEN`). */
const TOKEN_BYTES = 16;

export const mintToken = (): string =>
  randomBytes(TOKEN_BYTES).toString("base64url");

/** `https://crossy.party/{page}/{token}`, whole. */
export function secretLink(
  deps: Pick<AppDeps, "webOrigin">,
  page: "crew" | "slop",
  token: string,
): string {
  const configured = deps.webOrigin ?? "";
  const origin = /^https?:\/\//.test(configured) ? configured : WEB_ORIGIN;
  return `${origin.replace(/\/+$/, "")}/${page}/${token}`;
}
