// The TV before it shows a room (PROTOCOL.md §12b): the lobby's composition with the code where
// the board will be. Front row greets in the board's cool light; the code stands in the middle as
// six squares of the moonlit board, two groups of three, read from a sofa; the QR of
// `{invite-host}/tv/{code}` sits in the corner where the lobby's join QR will. Once a member types
// the code in the room, the squares empty and the room opens.
//
// Nothing here takes input: the TV is paired from inside the room, never from this screen.
import { useMemo } from "react";
import { renderSVG } from "uqr";
import { Copy } from "@crossy/copy/web";
import { buildShareUrl } from "../../domain/invite";
import { useWakeLock } from "../../ui/useWakeLock";
import { FrontRow } from "./FrontRow";
import type { PairingView } from "./pairing";
import "./tv.css";

/** What the pairing screen shows: the loop's view, or the room opening once the code is taken. */
export type PairingShown = PairingView | { readonly kind: "opening" };

/** The invite host's origin, from the one place the web builds invite links. */
const INVITE_ORIGIN = new URL(buildShareUrl({ code: "tv" }) ?? "").origin;

/** The QR's link (§12b): the invite host's static page for any code, which never redeems it. */
export function pairingLink(code: string): string {
  return `${INVITE_ORIGIN}/tv/${code}`;
}

export function PairingScreen({
  shown,
  lost,
}: {
  shown: PairingShown;
  /** The TV just stopped showing a room: say so once, over the new code. */
  lost: boolean;
}) {
  useWakeLock(true);
  const code = shown.kind === "showing" ? shown.code : null;
  const line =
    shown.kind === "showing"
      ? Copy.party.pair.how
      : shown.kind === "offline"
        ? Copy.party.pair.offline
        : shown.kind === "asking"
          ? Copy.party.pair.asking
          : Copy.party.opening;

  return (
    <div className="tv tv-pair" data-theme="dark" data-tv-state={shown.kind}>
      <div className="tv-stage">
        <div className="tv-side tv-left tv-pair-side">
          <div className="tv-head">
            <FrontRow light="cool" enter={false} />
            <h1 className="tv-title">{Copy.party.pair.title}</h1>
          </div>
          <span />
        </div>

        <div className="tv-pair-middle">
          <CodeSquares code={code} />
          <p className="tv-pair-line" aria-live="polite">
            {line}
          </p>
          {lost && shown.kind !== "opening" && (
            <p className="tv-pair-lost">{Copy.party.pair.lost}</p>
          )}
        </div>

        <div className="tv-side tv-right tv-pair-side">
          <span />
          {code !== null ? <PairQr code={code} /> : <span />}
        </div>
      </div>
    </div>
  );
}

/** Six squares of the moonlit board, two groups of three. Empty while there is no code. */
function CodeSquares({ code }: { code: string | null }) {
  const chars = code === null ? null : [...code];
  const label =
    code === null
      ? undefined
      : Copy.party.pair.codeLabel({ code: [...code].join(" ") });
  return (
    <div
      className="tv-code-squares"
      role={code === null ? undefined : "img"}
      aria-label={label}
      data-empty={code === null || undefined}
    >
      {[0, 1].map((group) => (
        <div className="tv-code-group" key={group} aria-hidden>
          {[0, 1, 2].map((i) => {
            const c = chars?.[group * 3 + i] ?? "";
            return (
              <span className="tv-code-square" key={i}>
                {c}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function PairQr({ code }: { code: string }) {
  const markup = useMemo(
    () =>
      renderSVG(pairingLink(code), {
        ecc: "M",
        border: 2,
        whiteColor: "transparent",
        blackColor: "currentColor",
      }),
    [code],
  );
  return (
    <div className="tv-join">
      <div
        aria-hidden
        className="tv-qr tv-pair-qr"
        dangerouslySetInnerHTML={{ __html: markup }}
      />
      <div className="tv-join-hint">{Copy.party.pair.scan}</div>
    </div>
  );
}
