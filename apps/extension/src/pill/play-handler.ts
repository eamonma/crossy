// The worker side of the pill's play click (D22): check the API-origin grant,
// mint a fresh token through the existing session path, POST the envelope, open
// the play intent. Dependencies are injected so the decision tree tests pure.
//
// Permission law: a content script cannot call permissions.request, and a message
// handler in the worker holds no user gesture, so this path only ever CHECKS the
// grant (permissions.contains). A missing grant answers "no_permission" and the
// pill defers to the toolbar popup, the invariant path, whose click can request.

import type { IngestOutcome } from "../api";
import type { TokenReply } from "../auth/messages";
import type { Envelope } from "../envelope";
import { namedPictures } from "../pictures";
import { originPattern, pictureOrigins } from "../settings";
import type { PlayReply } from "./messages";

export interface PlayDeps {
  readonly apiBaseUrl: string;
  readonly containsOrigins: (origins: readonly string[]) => Promise<boolean>;
  readonly freshAccessToken: () => Promise<TokenReply>;
  /** Adds the pictures that can be read without asking for anything (pictures.ts): there is no gesture here
   * to ask with. The popup asks, and what it was given holds here too. */
  readonly withPictures: (envelope: Envelope) => Promise<Envelope>;
  /** Whether the popup could still ask for one of these hosts: it is not allowed, and was not refused. */
  readonly mayAskFor: (origins: readonly string[]) => Promise<boolean>;
  readonly postPuzzle: (
    apiBaseUrl: string,
    token: string,
    envelope: Envelope,
  ) => Promise<IngestOutcome>;
  /** Where "Play in Crossy" lands: the web intent, or the app scheme on iOS. Injected so
   * the platform choice lives in the worker and this decision tree stays pure. */
  readonly playUrl: (puzzleId: string) => string;
  readonly openTab: (url: string) => Promise<void>;
}

export async function handlePlayRequest(
  envelope: Envelope,
  deps: PlayDeps,
): Promise<PlayReply> {
  const granted = await deps.containsOrigins([originPattern(deps.apiBaseUrl)]);
  if (!granted) return { ok: false, reason: "no_permission" };

  const token = await deps.freshAccessToken();
  if (!token.ok) return { ok: false, reason: token.reason };

  // A puzzle never comes in without its pictures unasked. Where only leave to read one is wanting, the popup
  // asks for that, and where it was refused the puzzle comes in as it is.
  const whole = await deps.withPictures(envelope);
  const unread = namedPictures(envelope).filter(
    ({ place }) => !whole.pictures?.some((one) => one.place === place),
  );
  if (unread.length > 0 && (await deps.mayAskFor(pictureOrigins(unread))))
    return { ok: false, reason: "no_permission" };

  let outcome: IngestOutcome;
  try {
    outcome = await deps.postPuzzle(deps.apiBaseUrl, token.accessToken, whole);
  } catch {
    return { ok: false, reason: "network" };
  }
  if (!outcome.ok) {
    // The named rejection's code (PROTOCOL.md section 12); the pill words it.
    return { ok: false, reason: "rejected", code: outcome.code };
  }
  await deps.openTab(deps.playUrl(outcome.puzzleId));
  return { ok: true };
}
