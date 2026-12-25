// The browser every spec opens. It reaches this machine and nothing else: a test never waits on another
// company's server, and what asks for one fails there and then.

import { chromium } from "@playwright/test";
import type { Browser } from "@playwright/test";

export const launchBrowser = (args: readonly string[] = []): Promise<Browser> =>
  chromium.launch({
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost",
      ...args,
    ],
  });
