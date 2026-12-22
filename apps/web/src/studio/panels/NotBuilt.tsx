import { Copy } from "@crossy/copy/studio";
import type { PanelDefinition, PanelId } from "../contracts";

/** The place of a panel that is still being made: its name, and that it is not ready. */
export const notBuilt = (id: PanelId): PanelDefinition["Component"] =>
  function NotBuilt() {
    return (
      <div className="p-4">
        <h2 className="m-0 text-body font-semibold">
          {Copy.studio.panels[id].title}
        </h2>
        <p className="mt-1 mb-0 text-ui text-text-muted">
          {Copy.studio.panels.notBuilt}
        </p>
      </div>
    );
  };
