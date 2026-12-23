// The one message about invitations on every page but home and a board. It stays until it is pressed:
// Join answers it, the cross puts it aside, and either way the invitation is still at home. A sheet or
// a dialog hides it while it is open (crews.css).
import { useId } from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import type { AnyInvitation } from "./invitationStore";
import { InvitationTable } from "./InvitationCard";
import {
  useInvitationsDesk,
  useInvitationsView,
  usePress,
} from "./InvitationsProvider";
import type { InvitationsDesk } from "./InvitationsProvider";
import { sayInvitation } from "./invitationWords";

const C = Copy.crews;

export function StayingToast({ onHome }: { onHome: () => void }) {
  const desk = useInvitationsDesk();
  const { placement, rows, list } = useInvitationsView(desk);
  const toast = placement?.toast ?? null;
  if (desk === null) return null;
  // The region is always there, so what lands in it is announced.
  return (
    <div role="status" className="crew-stay-region">
      {toast === null ? null : "several" in toast ? (
        <div className="crew-stay" data-testid="crew-stay">
          <InvitationTable
            rows={(list?.waiting ?? []).slice(0, 1)}
            you={desk.you}
            waiting
          />
          <p className="crew-stay-words">
            <span className="crew-stay-title">
              {C.waiting.many({ count: toast.several })}
            </span>
            <span>{C.waiting.answerAtHome}</span>
          </p>
          <Button variant="inverse" size="lg" onClick={onHome}>
            {C.waiting.show}
          </Button>
          <PutAside desk={desk} ids={toast.ids} />
        </div>
      ) : (
        rows.has(toast.id) && (
          <OneToast key={toast.id} row={rows.get(toast.id)!} desk={desk} />
        )
      )}
    </div>
  );
}

function OneToast({
  row,
  desk,
}: {
  row: AnyInvitation;
  desk: InvitationsDesk;
}) {
  const said = useId();
  const [busy, join] = usePress(() => desk.join(row.invitationId));
  const { title, line } = sayInvitation(row, desk.you);
  return (
    <div className="crew-stay" data-testid="crew-stay">
      <InvitationTable rows={[row]} you={desk.you} waiting />
      <p className="crew-stay-words">
        <span id={said} className="crew-stay-title">
          {title}
        </span>
        <span>{line}</span>
      </p>
      <Button
        variant="inverse"
        size="lg"
        aria-describedby={said}
        disabled={busy}
        onClick={join}
      >
        {row.kind === "crew" ? C.waiting.joinCrew : C.page.joinPuzzle}
      </Button>
      <PutAside desk={desk} ids={[row.invitationId]} />
    </div>
  );
}

function PutAside({
  desk,
  ids,
}: {
  desk: InvitationsDesk;
  ids: readonly string[];
}) {
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={C.waiting.putAside}
      title={C.waiting.putAside}
      onClick={() => desk.store.putAside(ids)}
    >
      <Cross2Icon />
    </Button>
  );
}
