// Every state of Publish, and a puzzle's versions, without the frame. A page for the dev server only
// (see index.html). Its own words are for us, so they are not in the catalog.
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "../../../ui/useTheme";
import { NavPrefsProvider } from "../../../ui/useNavPrefs";
import { StudioBoard } from "../../board";
import {
  fakeLayout,
  fakeServices,
  fakeStudio,
  drawn,
} from "../../contracts/fakes";
import type {
  CannotPublish,
  Command,
  PanelProps,
  PublishedEdition,
  PublishingState,
  PuzzleOnline,
  StudioDocument,
} from "../../contracts";
import { CLUES, ROWS, TITLE } from "../../clues/lab/sample";
import { VersionList } from "../../versions/VersionList";
import { withVersions } from "../../versions/WithVersions";
import { inviteHref } from "../inviteHref";
import { PanelFoot } from "../../parts/PanelFoot";
import { ReviewFoot } from "../ReviewFoot";
import { openPanels } from "../panels.test-util";
import { printOf } from "../print";
import "../../../styles.css";
import "../../studio.css";
import "../../panels/panels.css";

const params = new URLSearchParams(window.location.search);
const form = params.has("phone") ? "phone" : "desktop";
const MINUTE = 60_000;

/** The sample puzzle, with a clue for every entry. */
function sample(): StudioDocument {
  const studio = fakeStudio(drawn(ROWS));
  studio.run({ type: "setMeta", meta: { title: TITLE } });
  const written = new Map(CLUES.map(([tag, drafts]) => [tag, drafts[0]]));
  for (const { letters, number, dir } of studio.read().view.entries) {
    if (letters === null) continue;
    const text = written.get(`${number}${dir === "across" ? "A" : "D"}`);
    studio.run({
      type: "addClue",
      letters,
      clue: {
        id: `${number}${dir}`,
        parts: [{ t: text ?? `A clue for ${number}` }],
        source: "maker",
      },
    });
  }
  return studio.read().document;
}

// ---- Publish

const now = Date.now();
const EDITION: PublishedEdition = {
  number: 1,
  puzzleId: "z",
  revision: 3,
  publishedAt: now - 42 * MINUTE,
  withdrawnAt: null,
};
const NONE: PublishingState = {
  editions: [],
  publishing: null,
  withdrawing: false,
  room: { step: "none" },
  print: null,
  stop: null,
  trouble: null,
};
interface Shown {
  readonly name: string;
  readonly state?: Partial<PublishingState>;
  readonly hurdle?: CannotPublish;
  readonly untitled?: true;
}
const ROOM: PublishingState["room"] = {
  step: "open",
  room: { gameId: "7b0c0f3e-6d1b-4a57-9a51-2f1f7d5a9c11", code: "7KQ4MXRA" },
};
const published = (print: string | null): Partial<PublishingState> => ({
  editions: [EDITION],
  print,
});
const states = (print: string | null): Shown[] => [
  { name: "Not ready", untitled: true },
  { name: "Ready" },
  { name: "Saving first", state: { publishing: "saving" } },
  {
    name: "Asked, and offline",
    state: { publishing: "sent", trouble: "offline" },
  },
  { name: "Published", state: published(print) },
  { name: "A room is open", state: { ...published(print), room: ROOM } },
  {
    name: "Changed since",
    state: { ...published("another"), room: ROOM },
  },
  {
    name: "Changed, with an error",
    state: published("another"),
    untitled: true,
  },
  {
    name: "Withdrawn",
    state: { editions: [{ ...EDITION, withdrawnAt: now - 5 * MINUTE }] },
  },
  { name: "Signed out", hurdle: "signedOut" },
  { name: "On this device only", hurdle: "here" },
  { name: "Offline", hurdle: "offline" },
  { name: "After a clash", state: { stop: { why: "clash" } } },
  { name: "Typed on after the press", state: { stop: { why: "movedOn" } } },
  { name: "Open in another tab", hurdle: "elsewhere" },
  { name: "Without the feature", hurdle: "notAllowed" },
];

function Gallery() {
  const document = useMemo(sample, []);
  const print = useMemo(() => printOf(document), [document]);
  return (
    <main
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(auto-fill, ${form === "phone" ? 390 : 400}px)`,
        gap: 24,
        padding: 24,
      }}
    >
      {states(print).map(({ name, state, hurdle, untitled }) => (
        <Case
          key={name}
          name={name}
          document={
            untitled
              ? { ...document, meta: { ...document.meta, title: "" } }
              : document
          }
          state={{ ...NONE, ...state }}
          hurdle={hurdle ?? null}
        />
      ))}
    </main>
  );
}

function Case({
  name,
  document,
  state,
  hurdle,
}: {
  name: string;
  document: StudioDocument;
  state: PublishingState;
  hurdle: CannotPublish | null;
}) {
  const props = useMemo((): PanelProps => {
    const nothing = (): void => {};
    const later = (): Promise<void> => Promise.resolve();
    const online: PuzzleOnline = {
      publishing: {
        read: () => state,
        subscribe: () => nothing,
        publish: later,
        withdraw: later,
        startRoom: later,
        wake: nothing,
        close: nothing,
      },
      versions: null as never,
      hurdle: () => hurdle,
      subscribe: () => nothing,
      saveToAccount: nothing,
      editHere: nothing,
      restore: nothing,
      signIn: nothing,
      inviteHref,
      roomHref: ({ gameId }) => `/game/${gameId}`,
      now: Date.now,
    };
    return {
      studio: fakeStudio(document),
      services: fakeServices({ online }),
      layout: fakeLayout,
      form,
    };
  }, [document, state, hurdle]);
  return (
    <section data-case={name}>
      <h2
        style={{ font: "500 12px var(--font-sans)", margin: "0 0 6px" }}
        className="text-text-muted"
      >
        {name}
      </h2>
      {/* As the panel's own foot bar has it. */}
      <div
        className="sw-panel"
        data-form={form}
        style={{
          height: "auto",
          minHeight: 0,
          background: "var(--color-panel)",
          border: "1px solid var(--color-border)",
          borderRadius: 8,
        }}
      >
        <PanelFoot>
          <ReviewFoot {...props} />
        </PanelFoot>
      </div>
    </section>
  );
}

// ---- Versions

const Board = withVersions(StudioBoard);
type Opened = Awaited<ReturnType<typeof openPanels>>;

async function withHistory(): Promise<Opened> {
  const document = sample();
  const opened = await openPanels(document);
  const { server, id, online } = opened;
  const older = (...commands: Command[]): StudioDocument => {
    const studio = fakeStudio(document);
    for (const command of commands) studio.run(command);
    return studio.read().document;
  };
  const hour = 60 * MINUTE;
  const { entries } = studio(document);
  const [first, second] = entries;
  const corner = [first!, second!].flatMap(({ squares }) => squares);
  const at = (ago: number, keep: () => { id: string }): void => {
    const { id: kept } = keep();
    const list = server.versions.get(id)!;
    const i = list.findIndex((v) => v.id === kept);
    list[i] = {
      ...list[i]!,
      keptAt: Date.now() - ago,
      entries: entries.length,
      clued: entries.length - Math.round(ago / hour / 3),
    };
  };
  const cleared = older({ type: "clear", squares: corner });
  at(75 * hour, () => server.keep(id, "automatic", cleared, 1));
  at(74 * hour, () =>
    server.keep(id, "named", cleared, 2, "Before the top corner"),
  );
  at(27 * hour, () => server.keep(id, "clash", older(), 3));
  at(3 * hour, () => server.keep(id, "edition", older(), 4));
  at(1.2 * hour, () => {
    const swapped = older(
      {
        type: "fill",
        squares: first!.squares.slice(0, 3),
        values: ["O", "P", "E"],
      },
      {
        type: "editClue",
        letters: entries[4]!.letters!,
        clueId: `${entries[4]!.number}${entries[4]!.dir}`,
        parts: [{ t: "An earlier try at this clue" }],
      },
    );
    return server.keep(id, "automatic", swapped, 5);
  });
  await online.versions.refresh();
  return opened;
}
const studio = (document: StudioDocument) => fakeStudio(document).read().view;

function VersionsPage() {
  const [opened, setOpened] = useState<Opened | null>(null);
  useMemo(() => void withHistory().then(setOpened), []);
  if (opened === null) return null;
  const props = { ...opened.props, form } as const;
  const list = <VersionList {...props} onClose={() => {}} />;
  const board = <Board {...props} />;
  return form === "phone" ? (
    <main style={{ width: 390 }}>
      <div style={{ height: 390, padding: 8 }}>{board}</div>
      <div style={{ background: "var(--color-panel)" }}>{list}</div>
    </main>
  ) : (
    <main style={{ display: "flex", height: "100vh" }}>
      <div
        style={{
          width: 336,
          background: "var(--color-panel)",
          borderRight: "1px solid var(--color-border)",
        }}
      >
        {list}
      </div>
      <div style={{ flex: 1, padding: 24 }}>{board}</div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <NavPrefsProvider>
        <TooltipProvider>
          <div
            className="bg-background text-text"
            style={{ minHeight: "100vh" }}
          >
            {params.get("view") === "versions" ? <VersionsPage /> : <Gallery />}
          </div>
        </TooltipProvider>
      </NavPrefsProvider>
    </ThemeProvider>
  </StrictMode>,
);
