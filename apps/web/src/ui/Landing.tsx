// Landing (/): the signed-out arrival, in the Scene shell (ui/scene/SceneShell.tsx). Crosstopher's
// plate beside the page, one line set large, then the sign-in: the provider buttons (SignInButtons,
// AuthBar.tsx), the same control every gate uses, so a visitor never hunts for an account and the
// surface never contradicts itself. No label over the buttons and no line under the headline: the
// picture does the rest (docs/design/brand.md, 2026-12-13). One sign-in serves a new host and a
// returning player alike, and routing sends each to the right place once the OAuth return lands.
import { Copy } from "@crossy/copy/web";
import type { AppConfig } from "../config/config";
import type { Identity } from "../identity";
import { SignInButtons } from "./AuthBar";
import { SceneControls, SceneIntro, SceneShell } from "./scene/SceneShell";

export function Landing({
  identity,
  config,
}: {
  identity: Identity;
  config: AppConfig;
}) {
  return (
    <SceneShell page="landing">
      <SceneIntro title={Copy.arrival.welcome.headline} />
      <SceneControls>
        {/* No guest path on a cold landing (nothing to watch yet); it stays on the invite. */}
        <SignInButtons
          identity={identity}
          config={config}
          allowGuest={false}
          align="start"
        />
      </SceneControls>
    </SceneShell>
  );
}
