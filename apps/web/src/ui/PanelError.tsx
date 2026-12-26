// A list that won't load: the Lost Plinth in the panel (docs/design/brand.md, 2026-12-14). Rooms, Puzzles
// and the Studio's puzzles.
import { Copy } from "@crossy/copy/web";
import { lostKind } from "./arrivals/arrivals";
import { LostPlinth } from "./arrivals/LostPlinth";

export function PanelError({
  label,
  body,
  retryLabel,
  onRetry,
}: {
  label: string;
  /** Why, where that is known. Offline says so without being told. */
  body?: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  const offline =
    typeof navigator !== "undefined" && navigator.onLine === false;
  return (
    <LostPlinth
      kind={lostKind({ retryable: true, offline })}
      title={label}
      body={body ?? (offline ? Copy.common.errors.network : undefined)}
      retry={{ label: retryLabel, onClick: onRetry }}
    />
  );
}
