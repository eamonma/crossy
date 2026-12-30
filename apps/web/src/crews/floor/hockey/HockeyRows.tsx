// Air hockey in a crew's settings, once its reader has found the mallets on the floor: to play, and to have no more of it.
import { useSyncExternalStore } from "react";
import { CircleBackslashIcon, DiscIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { hockeyOf } from "./keeps";

const C = Copy.crews.hockey;

export function HockeyRows({
  you,
  onPlay,
}: {
  you: string;
  onPlay: () => void;
}) {
  const keeps = hockeyOf(you);
  const rows = useSyncExternalStore(keeps.subscribe, () => keeps.rows);
  const does = {
    play: { label: C.name, Icon: DiscIcon, on: onPlay },
    turnOff: {
      label: C.turnOff,
      Icon: CircleBackslashIcon,
      on: () => keeps.turn(false),
    },
    turnOn: { label: C.turnOn, Icon: DiscIcon, on: () => keeps.turn(true) },
  };
  return rows.map((row) => {
    const { label, Icon, on } = does[row];
    return (
      <button key={row} type="button" className="crew-item" onClick={on}>
        <Icon aria-hidden />
        {label}
      </button>
    );
  });
}
