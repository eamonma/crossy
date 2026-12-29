"use strict";
(() => {
  // src/auth/messages.ts
  var AUTH_EMAIL_STATE = "crossy/auth/email-state";
  var AUTH_EMAIL_CODE = "crossy/auth/email-code";

  // src/auth/email-page.ts
  var PAGE_HELLO = "crossy/ext-email/hello";
  var PAGE_STATE = "crossy/ext-email/state";
  var PAGE_CODE = "crossy/ext-email/code";
  var PAGE_RESULT = "crossy/ext-email/result";
  function bridgeEmailPage(page, askWorker) {
    const { origin } = page.location;
    async function tellState() {
      const waiting = await askWorker({ type: AUTH_EMAIL_STATE }).catch(
        () => false
      );
      page.postMessage({ type: PAGE_STATE, waiting: waiting === true }, origin);
    }
    async function handOver(message) {
      const { id, email, code } = message;
      const result = await askWorker({
        type: AUTH_EMAIL_CODE,
        email,
        code
      }).catch(() => "ended");
      page.postMessage({ type: PAGE_RESULT, id, result }, origin);
    }
    page.addEventListener("message", (event) => {
      if (event.source !== page || event.origin !== origin) return;
      const data = event.data;
      if (typeof data !== "object" || data === null) return;
      const message = data;
      if (message["type"] === PAGE_HELLO) void tellState();
      if (message["type"] === PAGE_CODE) void handOver(message);
    });
    void tellState();
  }

  // src/auth/email-content.ts
  bridgeEmailPage(window, (message) => chrome.runtime.sendMessage(message));
})();
