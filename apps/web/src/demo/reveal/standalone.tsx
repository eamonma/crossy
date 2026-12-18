// Prototype only. The reveal prototype mounted alone, with no server, sign-in, config or
// analytics: the entry of reveal.html, built by `pnpm build:reveal` into a static site. The app's
// own entry (main.tsx) never imports it.
//
// It opens on 1b.1.1 Glaze, the standing reveal, unless the address names a node. The address's
// hash picks the scene, so a link can carry one even where a query string is dropped: #tv,
// #remote, #tv-remote, #no-tv, #later, #solo. The picker does the rest.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import RevealLab from "./RevealLab";
import { SCENES } from "./scenes";
import "../../styles.css";

const STANDING_NODE = "1b.1.1";

function readParams(): URLSearchParams {
  const p = new URLSearchParams(window.location.search);
  if (!p.has("node")) p.set("node", STANDING_NODE);
  const hash = window.location.hash.slice(1);
  if (SCENES.some((s) => s.key === hash)) p.set("scene", hash);
  return p;
}

// The lab keeps the address in step with its picker. A sandboxed frame can refuse a new address;
// the picker still works without it, so a refusal is not an error here.
const replaceState = window.history.replaceState.bind(window.history);
window.history.replaceState = (data, unused, url) => {
  try {
    replaceState(data, unused, url);
  } catch {
    // Keep playing; only the shareable address is lost.
  }
};

function Standalone() {
  const [params, setParams] = useState(readParams);
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const on = (): void => {
      setParams(readParams());
      setEpoch((n) => n + 1);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return <RevealLab key={epoch} params={params} />;
}

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("missing #root element");
document.documentElement.dataset.theme = "dark";
createRoot(rootEl).render(
  <StrictMode>
    <Standalone />
  </StrictMode>,
);
