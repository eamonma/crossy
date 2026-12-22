import { Copy } from "@crossy/copy/studio";

/** The place of a panel that is still being made. */
export function NotBuilt() {
  return (
    <p className="m-0 p-4 text-ui text-text-muted">
      {Copy.studio.panels.notBuilt}
    </p>
  );
}
