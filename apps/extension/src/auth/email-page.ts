// The talk between the hosted email page and its content script. The page has no extension API and the
// script shares no variables with it, so they post messages to the window they both have: to its own
// origin, and heard only from that window. The script passes on the address and the code and brings
// back an outcome; it keeps nothing, and a token never comes this way.
//
// The other side is apps/web's extensionEmail/bridge.ts, which these names must match.

import type { EmailCodeResult } from "./messages";
import { AUTH_EMAIL_CODE, AUTH_EMAIL_STATE } from "./messages";

export const PAGE_HELLO = "crossy/ext-email/hello";
export const PAGE_STATE = "crossy/ext-email/state";
export const PAGE_CODE = "crossy/ext-email/code";
export const PAGE_RESULT = "crossy/ext-email/result";

/** The slice of the page's window this needs. */
export interface PageWindow {
  readonly location: { readonly origin: string };
  addEventListener(
    type: "message",
    listener: (event: MessageEvent) => void,
  ): void;
  postMessage(message: unknown, targetOrigin: string): void;
}

export function bridgeEmailPage(
  page: PageWindow,
  askWorker: (message: unknown) => Promise<unknown>,
): void {
  const { origin } = page.location;

  // The worker is unreachable once the extension is updated or removed: then nothing is waiting.
  async function tellState(): Promise<void> {
    const waiting = await askWorker({ type: AUTH_EMAIL_STATE }).catch(
      () => false,
    );
    page.postMessage({ type: PAGE_STATE, waiting: waiting === true }, origin);
  }

  async function handOver(message: Record<string, unknown>): Promise<void> {
    const { id, email, code } = message;
    const result = await (
      askWorker({
        type: AUTH_EMAIL_CODE,
        email,
        code,
      }) as Promise<EmailCodeResult>
    ).catch(() => "ended" as const);
    page.postMessage({ type: PAGE_RESULT, id, result }, origin);
  }

  page.addEventListener("message", (event) => {
    if ((event.source as unknown) !== page || event.origin !== origin) return;
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null) return;
    const message = data as Record<string, unknown>;
    if (message["type"] === PAGE_HELLO) void tellState();
    if (message["type"] === PAGE_CODE) void handOver(message);
  });
  // The page may have said hello before this was listening.
  void tellState();
}
