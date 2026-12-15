// The strip of names and faces under the TV's board, a thin render over strip.ts: each face in
// its person's colour, lit by the room's state (`data-glow`, tv.css), the name under it.
import { useState } from "react";
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import type { StripMember } from "./strip";

export function PeopleStrip({
  members,
  extra,
  colorOf,
}: {
  members: readonly StripMember[];
  extra: number;
  /** A person's colour on the night ground. */
  colorOf: (wireColor: string) => string;
}) {
  if (members.length === 0)
    return (
      <div className="tv-strip">
        <p className="tv-empty">{Copy.party.empty}</p>
      </div>
    );
  return (
    <ul className="tv-strip">
      {members.map((m) => (
        <li
          key={m.userId}
          className="tv-person"
          data-enter
          data-glow={m.glow}
          style={{ "--who": colorOf(m.color) } as CSSProperties}
        >
          <Face member={m} />
          <span className="tv-name">{m.name}</span>
        </li>
      ))}
      {extra > 0 && (
        <li className="tv-more">{Copy.room.overflow({ count: extra })}</li>
      )}
    </ul>
  );
}

/** The face: the avatar over the coloured initial, which shows while it loads, when there is none
 * and when it fails (PROTOCOL.md section 4). */
function Face({ member }: { member: StripMember }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="tv-face" aria-hidden>
      {member.initial}
      {member.avatarUrl !== null && !failed && (
        <img src={member.avatarUrl} alt="" onError={() => setFailed(true)} />
      )}
    </span>
  );
}
