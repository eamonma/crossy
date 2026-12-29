// The page's side of its talk with the browser extension's content script
// (apps/extension/src/auth/email-content.ts). They share a window and nothing else, so they speak by
// posting to it: this origin only, and only messages this window posted are heard. The page learns
// whether the extension is waiting, hands over the address and the code, and hears how it went. A
// token never comes back.
//
// The message shapes are the contract between two apps that may not import each other;
// apps/extension/src/auth/email-page.test.ts there reads this file to keep the names the same.

const HELLO = "crossy/ext-email/hello";
const STATE = "crossy/ext-email/state";
const CODE = "crossy/ext-email/code";
const RESULT = "crossy/ext-email/result";

/** "waiting": the extension awaits a code from this tab. "ended": it is there but awaits none.
 *  "missing": nothing answered, so it is not installed or may not read this site. */
export type ExtensionLinkState = "waiting" | "ended" | "missing";

const RESULTS = ["ok", "rejected", "rate_limited", "network", "ended"] as const;
/** How the extension's sign-in with the code went. "rejected": wrong or too old, which the sign-in
 *  server does not tell apart. "ended": the extension is no longer waiting. */
export type HandOverResult = (typeof RESULTS)[number];

export interface ExtensionLink {
  handOver(email: string, code: string): Promise<HandOverResult>;
  close(): void;
}

/** The content script is there from the start of the document, so an answer takes milliseconds. */
const HELLO_WAIT_MS = 3_000;
/** Longer than the extension's own request can take to fail. */
const RESULT_WAIT_MS = 45_000;

export function connectToExtension(
  onState: (state: ExtensionLinkState) => void,
): ExtensionLink {
  const { origin } = window.location;
  const waiting = new Map<string, (result: HandOverResult) => void>();

  function onMessage(event: MessageEvent): void {
    if (event.source !== window || event.origin !== origin) return;
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null) return;
    const message = data as Record<string, unknown>;
    if (message["type"] === STATE) {
      clearTimeout(silence);
      onState(message["waiting"] === true ? "waiting" : "ended");
    } else if (message["type"] === RESULT) {
      const result = RESULTS.find((known) => known === message["result"]);
      waiting.get(String(message["id"]))?.(result ?? "network");
    }
  }

  window.addEventListener("message", onMessage);
  // A later answer still counts: onMessage does not mind that this has fired.
  const silence = setTimeout(() => onState("missing"), HELLO_WAIT_MS);
  window.postMessage({ type: HELLO }, origin);

  return {
    handOver(email, code) {
      const id = crypto.randomUUID();
      return new Promise((resolve) => {
        const settle = (result: HandOverResult): void => {
          clearTimeout(timer);
          waiting.delete(id);
          resolve(result);
        };
        const timer = setTimeout(() => settle("network"), RESULT_WAIT_MS);
        waiting.set(id, settle);
        window.postMessage({ type: CODE, id, email, code }, origin);
      });
    },
    close() {
      clearTimeout(silence);
      window.removeEventListener("message", onMessage);
    },
  };
}
