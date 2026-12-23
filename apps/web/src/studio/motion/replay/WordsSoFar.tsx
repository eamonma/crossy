// The other side of the grid while a replay is held: the words chosen so far, newest first, or where
// the theme entries are.
import { Copy } from "@crossy/copy/studio";
import type { Held } from "../../fill/players";
import type { Shown } from "./Part";
import type { Moment } from "./run";

const words = Copy.studioMotion.sofar;

export function WordsSoFar({ replay, state }: Shown) {
  const { moment, over } = state;
  if (over) return null;
  return moment.part === "build" ? (
    <ThemePlaces {...{ replay, moment }} />
  ) : (
    <Pile {...{ replay, moment }} />
  );
}

function Pile({
  replay,
  moment: { at, after },
}: Pick<Shown, "replay"> & { moment: Extract<Moment, { part: "fill" }> }) {
  const { run } = replay;
  const fill = run.fill!;
  const now = at < 0 ? -1 : fill.stepAt(at).slot;
  const pile: Held[] = [];
  for (let held = after.held; held !== null; held = held.under)
    if (held.word >= 0) pile.push(held);
  if (pile.length === 0) return null;
  const followed = after.filled - run.whole - pile.length;
  return (
    <section className="rp-sofar">
      <h2>{words.words}</h2>
      <p className="rp-note">
        {words.newest}
        {followed > 0 && ` ${words.followed({ count: followed })}`}
      </p>
      <ol reversed>
        {pile.map(({ slot, word, since, tried, forced }) => {
          const failed = forced ? tried : tried - 1;
          return (
            <li key={slot} data-hand={slot === now || undefined}>
              <button
                type="button"
                onClick={() => replay.holdAt(since + run.lead + 1)}
              >
                <span>{run.shortNameOf(slot)}</span>
                {fill.words[word]}
                {failed > 0 && (
                  <small>{words.didNotWork({ count: failed })}</small>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ThemePlaces({
  replay: { run },
  moment: { after },
}: Pick<Shown, "replay"> & { moment: Extract<Moment, { part: "build" }> }) {
  const { themeEntries, size } = run.build!.open;
  if (themeEntries.length === 0) return null;
  return (
    <section className="rp-sofar">
      <h2>{words.theme}</h2>
      <ul>
        {themeEntries.map((entry, i) => {
          const place = after.places[i] ?? null;
          const at = place !== null && {
            row: Math.floor(place.square / size) + 1,
            column: (place.square % size) + 1,
          };
          return (
            <li key={i} data-theme={place !== null || undefined}>
              {entry}
              <small>
                {!at
                  ? words.noPlace
                  : place!.dir === "across"
                    ? words.across(at)
                    : words.down(at)}
              </small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
