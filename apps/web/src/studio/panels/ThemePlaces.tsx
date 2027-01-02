// Where a theme entry that is not in the grid could go: each place is tried against the rest of the grid,
// and a press puts the entry there.
import { useEffect, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { ListRow, ListRowText } from "@/components/ui/list-row";
import { goToEntry, nameOf, otherWords, placesFor } from "@crossy/studio-desk";
import type { ThemePlace } from "@crossy/studio-desk";
import { useSource } from "../../grid/source";
import type { EntryView, PanelProps, PuzzleView } from "../contracts";

const words = Copy.studioWords;
const text = words.theme;

/** Tried at most, best first: each takes a moment. */
const TRIED = 8;
type Verdict = "works" | "fails";

export function ThemePlaces({
  studio,
  autofill,
  letters,
  view,
  editable,
  onPlaced,
}: Pick<PanelProps, "studio"> & {
  autofill: PanelProps["services"]["autofill"];
  letters: string;
  view: PuzzleView;
  editable: boolean;
  onPlaced: () => void;
}) {
  const [verdicts, setVerdicts] = useState<ReadonlyMap<EntryView, Verdict>>(
    new Map(),
  );
  const survey = useSource(autofill.survey, (s) => s.status);
  const places = placesFor(letters, view).slice(0, TRIED);
  useEffect(() => {
    let left = false;
    const known = new Map<EntryView, Verdict>();
    void (async () => {
      for (const { entry } of placesFor(letters, view).slice(0, TRIED)) {
        const { fillable } = await autofill.surveyWith({
          letters: new Map(entry.squares.map((s, i) => [s, letters[i]!])),
          without: otherWords(view, entry).without,
        });
        if (left) return;
        known.set(entry, fillable === "no" ? "fails" : "works");
        setVerdicts(new Map(known));
      }
    })().catch(() => {}); // places stay unjudged, and can still be used
    return () => {
      left = true;
    };
  }, [autofill, letters, view, survey]);
  const put = ({ entry }: ThemePlace): void => {
    for (const command of otherWords(view, entry).put(letters))
      studio.run(command, { join: `theme/${letters}` });
    goToEntry(studio, entry);
    onPlaced();
  };
  if (places.length === 0)
    return (
      <p className="m-0 text-caption text-text-muted" role="status">
        {text.noPlace({ count: letters.length })}
      </p>
    );
  const trying = verdicts.size < places.length;
  const fails = places.filter(({ entry }) => verdicts.get(entry) === "fails");
  const rows = (some: readonly ThemePlace[]) => (
    <ul>
      {some.map((place) => (
        <li key={`${place.entry.dir}-${place.entry.number}`}>
          <ListRow disabled={!editable} onClick={() => put(place)}>
            <ListRowText
              note={
                place.replaces > 0
                  ? text.placeClears({ count: place.replaces })
                  : null
              }
            >
              {text.place({ entry: nameOf(place.entry) })}
            </ListRowText>
            {verdicts.get(place.entry) === "works" && (
              <span className="text-caption text-success-text">
                {words.fill.works}
              </span>
            )}
          </ListRow>
        </li>
      ))}
    </ul>
  );
  return (
    <div aria-busy={trying}>
      {rows(places.filter((place) => !fails.includes(place)))}
      {trying && (
        <p className="m-0 text-caption text-text-muted" role="status">
          {text.finding}
        </p>
      )}
      {fails.length > 0 && (
        <>
          <p className="mx-0 mt-2 mb-0 text-caption text-text-muted">
            {text.placesFail({ count: fails.length })}
          </p>
          {rows(fails)}
        </>
      )}
    </div>
  );
}
