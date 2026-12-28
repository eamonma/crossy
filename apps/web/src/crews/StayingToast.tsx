// The one message on every page but home and a board: about an invitation, or about a clue somebody asked
// the reader about. It stays until it is pressed: its button goes there, the cross puts it aside, and
// either way what it is about is still at home. A sheet or a dialog hides it while it is open (crews.css).
import { useId } from "react";
import type { AskedRoom } from "@crossy/protocol";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { AskFaces } from "../asks/AskFaces";
import { sayAsked } from "../asks/sayAsked";
import { clueName } from "../asks/words";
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
  const { placement, rows, list, asks } = useInvitationsView(desk);
  const toast = placement?.toast ?? null;
  if (desk === null) return null;
  // The region is always there, so what lands in it is announced.
  return (
    <div role="status" className="crew-stay-region">
      {asks.toast !== null ? (
        <AskedToast
          key={asks.toast.map((room) => room.gameId).join()}
          rooms={asks.toast}
          desk={desk}
          onHome={onHome}
        />
      ) : toast === null ? null : "several" in toast ? (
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
          </p>
          <Button variant="inverse" size="lg" onClick={onHome}>
            {C.waiting.show}
          </Button>
          <PutAside
            label={C.waiting.putAside}
            onPress={() => desk.store.putAside(toast.ids)}
          />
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
      <PutAside
        label={C.waiting.putAside}
        onPress={() => desk.store.putAside([row.invitationId])}
      />
    </div>
  );
}

/** One room leads into it, on the clue. Several lead home, where each has its card. */
function AskedToast({
  rooms,
  desk,
  onHome,
}: {
  rooms: readonly AskedRoom[];
  desk: InvitationsDesk;
  onHome: () => void;
}) {
  const said = useId();
  const [room, ...others] = rooms;
  const [busy, open] = usePress(() => desk.openAsked(room!));
  const { people, clues, title } = sayAsked(rooms);
  const [clue] = clues;
  if (room === undefined || clue === undefined) return null;
  const several = others.length > 0;
  return (
    <div className="crew-stay" data-testid="ask-stay" data-asked>
      <AskFaces people={people} px={36} />
      <p className="crew-stay-words">
        <span id={said} className="crew-stay-title">
          {title}
        </span>
        {!several && <span>{clue.text}</span>}
      </p>
      <Button
        variant="inverse"
        size="lg"
        aria-describedby={said}
        disabled={busy}
        onClick={several ? onHome : open}
      >
        {several
          ? Copy.asking.home.show
          : room.inRoom
            ? Copy.asking.goTo({ label: clueName(clue) })
            : Copy.asking.home.join}
      </Button>
      <PutAside
        label={Copy.asking.home.putAside}
        onPress={() => desk.store.putAsksAside(rooms)}
      />
    </div>
  );
}

function PutAside({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={label}
      title={label}
      onClick={onPress}
    >
      <Cross2Icon />
    </Button>
  );
}
