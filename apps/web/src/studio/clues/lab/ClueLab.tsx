// The clue editor on an invented puzzle. A page for the dev server only (see index.html).
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useIsMobile } from "../../../hooks/use-mobile";
import { Segmented } from "../../../ui/settings/layout";
import { ThemeProvider } from "../../../ui/useTheme";
import { useSession, useStudio, type StudioStore } from "../../contracts";
import {
  drawn,
  fakeLayout,
  fakePreferences,
  fakeServices,
  fakeStudio,
} from "../../contracts/fakes";
import { createStaticDefinitionSource } from "../../definitions";
import { createClueBook } from "../clueBook";
import { ClueEditor, CluesPanel } from "../ClueEditor";
import { linkReferences } from "@crossy/clues";
import { entryAtCursor } from "@crossy/studio-desk";
import { CLUES, REVEALER, ROWS, SAVED, THEME, TITLE } from "./sample";
import "../../../styles.css";

const params = new URLSearchParams(window.location.search);

function samplePuzzle(): StudioStore {
  const studio = fakeStudio(drawn(ROWS), {
    editable: true,
  });
  studio.run({ type: "setMeta", meta: { title: TITLE } });
  for (const [, answer] of THEME) studio.run({ type: "addThemeEntry", answer });
  studio.run({ type: "addThemeEntry", answer: "circadian rhythm" });
  studio.run({
    type: "setAnswer",
    letters: REVEALER,
    fields: { revealer: true },
  });
  const { entries } = studio.read().view;
  const at = (tag: string): (typeof entries)[number] | undefined =>
    entries.find(
      (e) =>
        e.number === Number.parseInt(tag, 10) &&
        e.dir === (tag.endsWith("A") ? "across" : "down"),
    );
  if (!params.has("empty"))
    for (const [tag, drafts, final, difficulty, note] of CLUES) {
      const letters = at(tag)?.letters;
      if (letters == null) continue;
      drafts.forEach((text, i) => {
        const id = `${tag}-${i}`;
        studio.run({
          type: "addClue",
          letters,
          clue: {
            id,
            parts: linkReferences([{ t: text }], entries, []),
            source: "maker",
          },
        });
        if (difficulty !== 0)
          studio.run({
            type: "editClue",
            letters,
            clueId: id,
            difficulty: difficulty as 1 | 2 | 3,
          });
        if (final === i)
          studio.run({ type: "setFinalClue", letters, clueId: id });
      });
      if (note !== undefined)
        studio.run({ type: "setAnswer", letters, fields: { note } });
    }
  const start = at(params.get("at") ?? "18A");
  if (start !== undefined)
    studio.session.set({ cursor: start.squares[0]!, direction: start.dir });
  if (params.has("locked")) studio.setEditable(false);
  return studio;
}

const studio = samplePuzzle();
const services = {
  definitions: createStaticDefinitionSource(),
  newId: () => crypto.randomUUID(),
  preferences: fakePreferences({ showDefinitions: !params.has("ask") }),
};
const memory = new Map<string, string>();
const clueBook = createClueBook({
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => void memory.set(key, value),
});
for (const [letters, text, puzzle] of SAVED)
  clueBook.save(letters, { parts: [{ t: text }], puzzle, at: "2026-11-02" });

/** A stand-in for the Studio's board: it shows the grid and moves the cursor. */
function LabBoard() {
  const letters = useStudio(studio, (s) => s.view.slices);
  const entries = useStudio(studio, (s) => s.view.entries);
  const document = useStudio(studio, (s) => s.document);
  const session = useSession(studio.session, (s) => s);
  const { cols, rows } = letters.shape;
  const current = entryAtCursor(entries, session);
  const word = new Set(current === null ? [] : entries[current]!.squares);
  const rowsOfText = ROWS.join("");
  return (
    <svg
      viewBox={`0 0 ${cols * 36} ${rows * 36}`}
      className="block w-full"
      style={{ maxHeight: "45dvh" }}
      role="img"
      aria-label="The grid"
    >
      {document.grid.squares.map((square, i) => {
        const x = (i % cols) * 36;
        const y = Math.floor(i / cols) * 36;
        const paint =
          square.kind !== "open"
            ? "var(--cell-block)"
            : i === session.cursor
              ? "var(--cell-current)"
              : word.has(i)
                ? "var(--cell-word)"
                : "var(--cell-default)";
        return (
          <g
            key={i}
            onClick={() =>
              square.kind === "open" &&
              studio.session.set({
                cursor: i,
                ...(i === session.cursor && {
                  direction: session.direction === "across" ? "down" : "across",
                }),
              })
            }
          >
            <rect
              x={x}
              y={y}
              width={36}
              height={36}
              style={{ fill: paint, stroke: "var(--stroke)" }}
            />
            {square.kind === "open" && (
              <text
                x={x + 18}
                y={y + 26}
                textAnchor="middle"
                fontSize={22}
                style={{ fill: "var(--letter)", pointerEvents: "none" }}
              >
                {rowsOfText[i]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function ClueLab() {
  const phone = useIsMobile();
  const [view, setView] = useState<"write" | "review">(
    params.get("view") === "review" ? "review" : "write",
  );
  return (
    <div className="flex h-dvh flex-col bg-background">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
        <strong className="text-ui">{TITLE}</strong>
        <Segmented
          ariaLabel="View"
          value={view}
          options={[
            { value: "write", label: "Write" },
            { value: "review", label: "Review" },
          ]}
          onChange={setView}
        />
      </div>
      <div className="min-h-0 flex-1">
        <ClueEditor
          studio={studio}
          services={services}
          clueBook={clueBook}
          form={phone ? "phone" : "desktop"}
          view={view}
          onView={setView}
          board={<LabBoard />}
        />
      </div>
    </div>
  );
}

if (params.get("theme") === "dark")
  document.documentElement.setAttribute("data-theme", "dark");
/** `?panel=820`: the Clues panel at that width, as it stands beside the Studio's grid. */
function PanelLab({ width }: { width: number }) {
  return (
    <div className="h-dvh border-r border-border" style={{ width }}>
      <CluesPanel
        studio={studio}
        services={fakeServices(services)}
        layout={fakeLayout}
        form="desktop"
      />
    </div>
  );
}

const panel = Number(params.get("panel") ?? 0);
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <TooltipProvider>
        {panel > 0 ? <PanelLab width={panel} /> : <ClueLab />}
      </TooltipProvider>
    </ThemeProvider>
  </StrictMode>,
);
