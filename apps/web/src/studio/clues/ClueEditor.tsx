// The clue editor: the list, one entry's page, and what crosses it, over the open puzzle's store.
// It fits the room it has: three columns with the grid in the last, two beside a grid of its own,
// or one, where the definition and crossing entries are a row of cards and the list is a sheet.
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { ChevronRightIcon, ListBulletIcon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ListRow, ListRowText } from "@/components/ui/list-row";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { DefinitionDetails } from "../definitions/DefinitionDetails";
import { DefinitionLine, NoDefinition } from "../definitions/DefinitionStrip";
import { DefinitionSources } from "../definitions/DefinitionSources";
import {
  type PanelProps,
  type StudioServices,
  type StudioStore,
} from "../contracts";
import { useSource } from "../../grid/source";
import { Segmented } from "@/components/ui/segmented";
import { createClueBook } from "./clueBook";
import { ClueList } from "./ClueList";
import { ClueReview } from "./ClueReview";
import { ContextCards, CrossingEntries } from "./CrossingEntries";
import { EntryPage, EntrySteps } from "./EntryPage";
import { SavedClues } from "./SavedClues";
import { ClueDeskProvider, useClueDesk, useClueDeskState } from "./useClueDesk";
import { cluesShown } from "@crossy/studio-desk";
import type { ClueBook, ClueView } from "@crossy/studio-desk";
import "./clues.css";

const text = Copy.studioClues;

type SheetName = "list" | "definition" | "saved" | "sources";
/** Which definition is open, and the word it opened on when that is not the answer. */
type OpenDefinition = { readonly start?: string } | null;

type Columns = 1 | 2 | 3;
/** The least widths, in points, that hold two and three columns. */
const TWO = 640;
const THREE = 1040;

function useColumns(form: "desktop" | "phone") {
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState<Columns>(form === "phone" ? 1 : 3);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null || form === "phone") return setColumns(1);
    const measure = (width: number): void => {
      if (width > 0) setColumns(width >= THREE ? 3 : width >= TWO ? 2 : 1);
    };
    measure(element.clientWidth);
    const observer = new ResizeObserver(([box]) =>
      measure(box?.contentRect.width ?? 0),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [form]);
  return [ref, columns] as const;
}

export function ClueEditor({
  studio,
  services,
  clueBook,
  form,
  view,
  onView,
  board,
}: {
  studio: StudioStore;
  services: Pick<StudioServices, "definitions" | "preferences" | "newId">;
  clueBook: ClueBook;
  form: "desktop" | "phone";
  view: ClueView;
  onView: (view: ClueView) => void;
  /** The grid, drawn by the Studio's board. */
  board?: ReactNode;
}) {
  const desk = useClueDeskState(studio, services, clueBook, view);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [definition, setDefinition] = useState<OpenDefinition>(null);
  const [ref, columns] = useColumns(form);
  const besides = columns === 3; // the definition has a column to open in

  function openDefinition(start?: string): void {
    if (!besides) {
      setDefinition(start === undefined ? {} : { start });
      setSheet("definition");
    } else if (start !== undefined) setDefinition({ start });
    else setDefinition(definition === null ? {} : null);
  }

  const more = (
    <div className="flex flex-wrap gap-x-4 border-t border-border px-4 py-2">
      <Button variant="quietLink" onClick={() => setSheet("saved")}>
        {text.saved.title}
      </Button>
      <Button variant="quietLink" onClick={() => setSheet("sources")}>
        {text.sources.title}
      </Button>
    </div>
  );
  const body =
    view === "review" ? (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ClueReview
          filters={cluesShown(studio).filter}
          onEdit={() => onView("write")}
        />
      </div>
    ) : columns === 1 ? (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="sc-board">{board}</div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <EntryPage
            definitionOpen={sheet === "definition"}
            onDefinition={openDefinition}
            context={
              form === "phone" ? (
                <ContextCards
                  definition={<DefinitionCard onOpen={openDefinition} />}
                />
              ) : (
                <DefinitionCard line onOpen={openDefinition} />
              )
            }
            beside={form === "phone" ? undefined : <CrossingEntries />}
          />
        </div>
        <EntrySteps
          list={
            <Button
              variant="secondary"
              size="icon-lg"
              aria-label={text.entry.openList}
              onClick={() => setSheet("list")}
            >
              <ListBulletIcon />
            </Button>
          }
        />
      </div>
    ) : (
      <div className="sc-desk" data-columns={columns}>
        <div className="min-h-0 border-r border-border">
          <ClueList foot={more} />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <EntryPage
              definitionOpen={definition !== null}
              onDefinition={openDefinition}
              beside={besides ? undefined : <CrossingEntries />}
            />
          </div>
          <EntrySteps />
        </div>
        {besides && (
          <aside className="flex min-h-0 flex-col gap-5 overflow-y-auto border-l border-border p-4">
            <div className="shrink-0">{board}</div>
            {definition === null ? (
              <CrossingEntries />
            ) : (
              <OpenDetails
                open={definition}
                onClose={() => setDefinition(null)}
              />
            )}
          </aside>
        )}
      </div>
    );

  return (
    <ClueDeskProvider value={desk}>
      <div
        ref={ref}
        className="sc-editor flex h-full min-h-0 flex-col bg-panel"
      >
        {body}
      </div>
      <Sheet
        open={sheet !== null}
        onOpenChange={(open) => {
          if (open) return;
          setSheet(null);
          if (!besides) setDefinition(null);
        }}
      >
        {sheet !== null && (
          <SheetContent
            side={form === "phone" ? "bottom" : "right"}
            showCloseButton={sheet !== "definition"}
          >
            <SheetHeader className={sheet === "definition" ? "sr-only" : ""}>
              <SheetTitle>{sheetTitle(sheet)}</SheetTitle>
              <SheetDescription className="sr-only">
                {sheetTitle(sheet)}
              </SheetDescription>
            </SheetHeader>
            <div className="sc-sheet" data-sheet={sheet}>
              {sheet === "list" && (
                <ClueList onSelect={() => setSheet(null)} foot={more} />
              )}
              {sheet === "saved" && (
                <div className="px-4 pb-5">
                  <SavedClues />
                </div>
              )}
              {sheet === "sources" && (
                <div className="flex flex-col gap-5 px-4 pb-5">
                  <DefinitionSetting />
                  <DefinitionSources />
                </div>
              )}
              {sheet === "definition" && definition !== null && (
                <div className="p-4">
                  <OpenDetails
                    open={definition}
                    onClose={() => {
                      setSheet(null);
                      setDefinition(null);
                    }}
                  />
                </div>
              )}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </ClueDeskProvider>
  );
}

const sheetTitle = (sheet: SheetName): string =>
  ({
    list: text.list.label,
    definition: text.definition.title,
    saved: text.saved.title,
    sources: text.sources.title,
  })[sheet];

function OpenDetails({
  open,
  onClose,
}: {
  open: { readonly start?: string };
  onClose: () => void;
}) {
  const { entries, current, known, act } = useClueDesk();
  const letters = current === null ? null : entries[current]!.letters;
  if (letters === null) return <CrossingEntries />;
  return (
    <DefinitionDetails
      key={`${letters}-${open.start ?? ""}`}
      letters={letters}
      known={known}
      want={act.wantDefinitions}
      start={open.start}
      onClose={onClose}
    />
  );
}

/** The first sense, or what is missing. It opens every definition. The phone's first card, or a line of
 * its own. */
function DefinitionCard({
  line = false,
  onOpen,
}: {
  line?: boolean;
  onOpen: (letters?: string) => void;
}) {
  const { entries, current, known, preferences, act } = useClueDesk();
  const letters = current === null ? null : entries[current]!.letters;
  if (letters === null) return null;
  const state = known.get(letters);
  const found = state.status === "ready" && state.definition?.found === true;
  const hidden = !preferences.showDefinitions;
  if (!found && !hidden && state.status === "failed")
    return (
      <NoDefinition
        letters={letters}
        state={state}
        onRetry={() => act.wantDefinitions([letters])}
        onLookUp={onOpen}
      />
    );
  const says = hidden ? (
    text.definition.show
  ) : (
    <DefinitionLine letters={letters} state={state} card />
  );
  if (line)
    return (
      <ListRow aria-haspopup="dialog" onClick={() => onOpen()}>
        <span className="sr-only">{text.definition.title}</span>
        <ListRowText>{says}</ListRowText>
        <ChevronRightIcon
          className="mt-0.5 flex-none self-start text-text-muted"
          aria-hidden
        />
      </ListRow>
    );
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => onOpen()}
      className="sc-definition-card flex h-full w-full flex-col gap-0.5 rounded-3 bg-fill-quiet px-3 py-2 text-left text-ui text-text outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
    >
      <span className="text-caption text-text-muted">
        {text.definition.title}
      </span>
      <span>{says}</span>
    </button>
  );
}

let deviceBook: ClueBook | null = null;

/** The Clues panel: the editor beside the Studio's own grid, with this device's saved clues. */
export function CluesPanel({ studio, services, form }: PanelProps) {
  const shows = cluesShown(studio).view;
  const view = useSource(shows);
  deviceBook ??= createClueBook();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="sc-views flex px-4 pt-3">
        <Segmented
          ariaLabel={text.title}
          value={view}
          options={[
            { value: "write", label: text.view.write },
            { value: "review", label: text.review.title },
          ]}
          onChange={shows.set}
        />
      </div>
      <div className="min-h-0 flex-1">
        <ClueEditor
          studio={studio}
          services={services}
          clueBook={deviceBook}
          form={form}
          view={view}
          onView={shows.set}
        />
      </div>
    </div>
  );
}

/** Whether definitions show without being asked (kept with the person's Studio choices). */
export function DefinitionSetting() {
  const { preferences, act } = useClueDesk();
  return (
    <Label>
      <Switch
        checked={preferences.showDefinitions}
        onCheckedChange={act.setShowDefinitions}
      />
      {text.definition.setting}
    </Label>
  );
}
