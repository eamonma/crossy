import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadConfig } from "./config/config";
import { bridgeIdentityToAnalytics, createAnalytics } from "./analytics";
import { forgetOptOut } from "./endgame/forgetOptOut";
import { isExtensionEmailPath } from "./extensionEmail/route";
import { createIdentity } from "./identity";
import { isTvLocation } from "./party/tv/tvRoute";
import "./styles.css";

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("missing #root element");

// Boot: resolve the runtime config (config.json in the deployed image, VITE_ env or the mock
// in dev), build the identity and analytics ports from it, then finish any pending OAuth
// redirect before the first render so a returning user lands signed in. The bridge is wired
// before identity.load(), so the session that lands during load (an OAuth return, a restore)
// reaches analytics too; what each change cause captures is the bridge's call
// (identityBridge.ts, ANALYTICS.md).
async function boot(): Promise<void> {
  const config = await loadConfig();
  // The party TV's own origin, or `/tv` on any host: the TV and nothing else. It routes here before
  // the identity is built, so a TV never reads a person's sign-in, even in a browser that holds one
  // (PROTOCOL.md §12b; docs/security/screen-seat-threat-model.md).
  if (isTvLocation(window.location.hostname, window.location.pathname)) {
    const { TvApp } = await import("./party/tv/TvApp");
    createRoot(rootEl as HTMLElement).render(
      <StrictMode>
        <TvApp config={config} />
      </StrictMode>,
    );
    return;
  }
  // The page the browser extension opens for an email code. It routes here before the identity and the
  // analytics are built, so it never opens the website's session and nothing records what is typed.
  if (isExtensionEmailPath(window.location.pathname)) {
    const { ExtensionEmail } = await import("./extensionEmail/ExtensionEmail");
    createRoot(rootEl as HTMLElement).render(
      <StrictMode>
        <ExtensionEmail config={config} />
      </StrictMode>,
    );
    return;
  }
  forgetOptOut();
  const identity = createIdentity(config);
  const analytics = createAnalytics(config);
  bridgeIdentityToAnalytics(identity, analytics);
  analytics.capture("app_opened");
  await identity.load();
  createRoot(rootEl as HTMLElement).render(
    <StrictMode>
      <App config={config} identity={identity} />
    </StrictMode>,
  );
}

void boot();
