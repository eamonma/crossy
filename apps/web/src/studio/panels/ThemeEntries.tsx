// Theme entries: what the puzzle is about. Write them down, find each a place, or have a whole grid
// built around them.
import { useMemo, useState, useSyncExternalStore } from "react";
import { Copy } from "@crossy/copy/studio";
import { newThemeEntry, noGridYet, themeEntriesOf } from "@crossy/studio-desk";
import { Button } from "@/components/ui/button";
import { useSource } from "../../grid/source";
import { useStudio } from "../contracts";
import type { PanelProps } from "../contracts";
import { FieldWithButton } from "../parts/FieldWithButton";
import { PanelHead } from "../parts/Head";
import { PanelFoot } from "../parts/PanelFoot";
import { useInSight } from "../parts/useInSight";
import { AutofillOptionsButton } from "./AutofillOptions";
import { FillRun } from "./FillRun";
import { writtenOf } from "./ThemeEntry";
import type { ThemeRow } from "./ThemeEntry";
import { ThemeList } from "./ThemeList";
import "./panels.css";

const text = Copy.studioWords.theme;

export function ThemeEntries(props: PanelProps) {
  const { studio, services, form, layout } = props;
  // The Fill panel beside this one has what autofill says and its options, so neither is here too.
  const fillBeside = useSyncExternalStore(
    layout.subscribe,
    () => form === "desktop" && layout.read().panels.includes("fill"),
  );
  const rows = useRows(studio);
  const stops = rows.find(
    ({ tooLong, record }) => tooLong && record.required !== false,
  );
  const [line, setLine] = useState<HTMLElement | null>(null);
  return (
    <div className="sw-panel" data-form={form}>
      <div className="sw-top">
        <PanelHead>{Copy.studio.panels.themeEntries.title}</PanelHead>
        {rows.length === 0 && (
          <p className="m-0 text-ui text-text-muted">{text.intro}</p>
        )}
        <Add studio={studio} />
        {!fillBeside && (
          <FillRun studio={studio} autofill={services.autofill} only="build" />
        )}
      </div>
      <div className="sw-scroll">
        <ThemeList {...props} {...{ rows, stops }} onLine={setLine} />
      </div>
      <Foot {...props} {...{ stops, line }} options={!fillBeside} />
    </div>
  );
}

function useRows(studio: PanelProps["studio"]): readonly ThemeRow[] {
  const document = useStudio(studio, (s) => s.document);
  const view = useStudio(studio, (s) => s.view);
  return useMemo(() => {
    const { cols, rows } = view.slices.shape;
    return themeEntriesOf(document).map((letters) => ({
      letters,
      record: document.answers[letters]!,
      at: view.entries.find((entry) => entry.letters === letters),
      tooLong: letters.length > Math.max(cols, rows),
    }));
  }, [document, view]);
}

function Add({ studio }: Pick<PanelProps, "studio">) {
  const editable = useStudio(studio, (s) => s.editable);
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const add = (): void => {
    const entry = newThemeEntry(studio.read().document, typed);
    if ("wrong" in entry) return setWrong(entry.wrong);
    studio.run({ type: "addThemeEntry", answer: entry.answer });
    setTyped("");
  };
  return (
    <FieldWithButton
      label={text.field}
      placeholder={text.placeholder}
      button={text.add}
      // A press on too little says how much is enough.
      ready
      disabled={!editable}
      maxLength={50}
      value={typed}
      wrong={wrong}
      onType={(now) => {
        setTyped(now);
        setWrong(null);
      }}
      onPress={add}
    />
  );
}

/** A whole grid: the offer while there is none, a choice once there is one. When a grid can't be built it
 * says why, unless the line that says so can be seen. */
function Foot({
  studio,
  services,
  stops,
  line,
  options,
}: PanelProps & {
  /** The entry that keeps a grid from being built, and its line in the list. */
  stops: ThemeRow | undefined;
  line: HTMLElement | null;
  options: boolean;
}) {
  const { autofill } = services;
  const document = useStudio(studio, (s) => s.document);
  const editable = useStudio(studio, (s) => s.editable);
  const fresh = noGridYet(useStudio(studio, (s) => s.view.numbers));
  const run = useSource(autofill.run);
  const ready = useSource(autofill.survey, (s) => s.status === "ready");
  const inSight = useInSight(line);
  const busy =
    run.status === "working" || (run.status === "ended" && !run.placed);
  // Asked again for each version of the document, which is what the answer depends on.
  void document;
  const why = autofill.cannotBuild();
  const says = (): string | null => {
    if (why === null) return fresh ? null : text.buildReplaces;
    if (why !== "themeEntries" || stops === undefined) return text.cannot[why];
    return inSight ? null : text.tooLongFor({ answer: writtenOf(stops) });
  };
  return (
    <PanelFoot says={says()}>
      <Button
        variant={fresh ? "default" : "secondary"}
        size="lg-wrap"
        disabled={!editable || !ready || busy || why !== null}
        onClick={autofill.build}
      >
        {fresh ? text.build : text.buildAgain}
      </Button>
      {options && (
        <span className="ml-auto">
          <AutofillOptionsButton {...{ studio, services }} short />
        </span>
      )}
    </PanelFoot>
  );
}
