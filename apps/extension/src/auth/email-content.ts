// Content script on the hosted email page alone (manifest match). See email-page.ts.

import { bridgeEmailPage } from "./email-page";

bridgeEmailPage(window, (message) => chrome.runtime.sendMessage(message));
