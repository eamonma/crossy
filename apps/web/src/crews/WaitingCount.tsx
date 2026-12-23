// The count of what waits at home: in the sidebar, as a row or on its icon; in a phone's header; and on
// a room's way out, the one thing about crews that shows while a board is on screen.
import { Copy } from "@crossy/copy/web";
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useWaitingCount } from "./InvitationsProvider";

const C = Copy.crews.waiting;

/** A table seen from above, and the chair kept for you pulled out from it, in gold. */
function ChairIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className="crew-chair-icon">
      <circle className="crew-chair-icon-top" cx="10" cy="9" r="4" />
      <circle cx="10" cy="2" r="1.6" />
      <circle cx="3" cy="9" r="1.6" />
      <circle cx="17" cy="9" r="1.6" />
      <circle className="crew-chair-icon-seat" cx="10" cy="17.2" r="2.6" />
    </svg>
  );
}

export function SidebarWaiting({ onHome }: { onHome: () => void }) {
  const count = useWaitingCount();
  if (count === 0) return null;
  const label = C.count({ count });
  return (
    <SidebarMenuItem>
      <SidebarMenuButton tooltip={C.one} aria-label={label} onClick={onHome}>
        <ChairIcon />
        <span className="flex-1">{C.one}</span>
        <span className="crew-count">{count}</span>
      </SidebarMenuButton>
      {/* The rail shows icons alone, so the count stands on this one. */}
      <span className="crew-count crew-rail-count" aria-hidden>
        {count}
      </span>
    </SidebarMenuItem>
  );
}

/** A phone's header, where the sidebar is shut. */
export function HeaderWaiting({ onHome }: { onHome: () => void }) {
  const count = useWaitingCount();
  if (count === 0) return null;
  return (
    <button
      type="button"
      className="crew-header-count"
      aria-label={C.count({ count })}
      onClick={onHome}
    >
      <ChairIcon />
      <span className="crew-count">{count}</span>
    </button>
  );
}

/** On a room's back button. At a width with the sidebar's rail the rail has the count already. */
export function BackCount() {
  const count = useWaitingCount();
  if (count === 0) return null;
  return (
    <span className="crew-count crew-back-count" aria-hidden>
      {count}
    </span>
  );
}
