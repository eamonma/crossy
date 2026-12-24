import { useEffect, useMemo, useState } from "react";
import type { RoomShown } from "../look";
import { useAwake } from "../useAwake";
import { deal } from "./deal";
import { READOUTS } from "./readouts";
import "./numbers.css";

/** Seconds, counted while the page can be seen, and none with less motion. */
export function useSeconds(still: boolean): number {
  const awake = useAwake();
  const [seconds, setSeconds] = useState(0);
  const goes = awake && !still;
  useEffect(() => {
    if (!goes) return;
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [goes]);
  return seconds;
}

const written = (n: number): string => n.toLocaleString("en-GB");

/** Nonsense, counted with care. */
export function Numbers({
  shown: { step, deal: seed, still },
  most,
}: {
  shown: RoomShown;
  most: number;
}) {
  const all = useMemo(() => deal(READOUTS[step], seed), [step, seed]);
  const seconds = useSeconds(still);
  return (
    <dl className="art-numbers">
      {all.slice(0, most).map((one) => {
        const [name, from, grows, unit = ""] = one.split("|");
        const now = written(Number(from) + Number(grows) * seconds);
        return (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {/^[%°]|^$/.test(unit) ? `${now}${unit}` : `${now} ${unit}`}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
