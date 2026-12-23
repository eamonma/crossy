// A crew's link (PROTOCOL.md section 12d, "The link"): `https://crossy.party/crew/{token}`. The token is
// a secret that opens a list of first names to anyone who holds it, so it is never logged.
import { randomBytes } from "node:crypto";
import type { AppDeps } from "../context";

const WEB_ORIGIN = "https://crossy.party";
/** 128 bits: 22 characters of base64url (`CREW_TOKEN`). */
const TOKEN_BYTES = 16;

export const mintCrewToken = (): string =>
  randomBytes(TOKEN_BYTES).toString("base64url");

/** The link, whole, on the web app's own address. */
export function crewLink(
  deps: Pick<AppDeps, "webOrigin">,
  token: string,
): string {
  const configured = deps.webOrigin ?? "";
  const origin = /^https?:\/\//.test(configured) ? configured : WEB_ORIGIN;
  return `${origin.replace(/\/+$/, "")}/crew/${token}`;
}
