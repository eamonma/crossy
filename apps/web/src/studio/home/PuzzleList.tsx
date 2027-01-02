// The Studio's first page: everything being made in this browser and in the maker's account, newest first,
// with what was deleted in the last 30 days a press away. With no puzzles it is the start of one, and so is
// the page New puzzle opens.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { PlusIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Copy as SiteCopy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apply, derive, migrate } from "@crossy/studio";
import { studioHref, studioNewHref } from "../../nav";
import type { Navigate } from "../../nav";
import { ErrorLine } from "../../ui/ErrorLine";
import { PanelError } from "../../ui/PanelError";
import { readSkeletonCount, writeSkeletonCount } from "../../ui/skeletonCount";
import type { MakerPuzzles } from "../account/makerPuzzles";
import type {
  PublishingPort,
  PuzzleRepository,
  PuzzleSummary,
  StudioDocument,
} from "../contracts";
import type { Exported } from "../files/ExportDialog";
import { useOpenFile } from "../files/useOpenFile";
import { laterDialog } from "../later";
import { DeletePublished } from "../publishing/DeletePublished";
import { useKeptFocus } from "../useKeptFocus";
import { DeletedPuzzles } from "./DeletedPuzzles";
import { ListPage } from "./ListPage";
import { useListToasts } from "./listToasts";
import { NewPuzzleDialog } from "./NewPuzzleDialog";
import { makePuzzle } from "./newPuzzle";
import { PuzzleRows, PuzzleRowsLoading, titleOf } from "./PuzzleRows";
import { reasonOf } from "./reasons";
import { startPuzzle } from "./startGrids";
import { StartPage } from "./StartPage";

const ExportDialog = laterDialog(() =>
  import("../files/ExportDialog").then((file) => file.ExportDialog),
);

const words = Copy.studio.list;
/** Lines drawn before the list is here: last visit's count, and a screenful at most. */
const LOADING = { cap: 12, fallback: 3 };

type Shelf =
  | { state: "loading" }
  | { state: "failed" }
  | {
      state: "ready";
      puzzles: readonly PuzzleSummary[];
      deleted: readonly PuzzleSummary[];
      /** What the account has said of its own (MakerPuzzles.listing). */
      account: ReturnType<MakerPuzzles["listing"]>;
    };

function useShelf(
  repository: PuzzleRepository,
  account: MakerPuzzles | undefined,
): [Shelf, () => void] {
  const [shelf, setShelf] = useState<Shelf>({ state: "loading" });
  const load = useCallback(() => {
    Promise.all([repository.list(), repository.listDeleted()]).then(
      ([puzzles, deleted]) =>
        setShelf({
          state: "ready",
          puzzles,
          deleted,
          account: account?.listing() ?? null,
        }),
      () => setShelf({ state: "failed" }),
    );
  }, [repository, account]);
  useEffect(() => {
    load();
    return repository.subscribe(load);
  }, [repository, load]);
  return [shelf, load];
}

const never = (): (() => void) => () => {};

export function PuzzleList({
  repository,
  account,
  publishing,
  params,
  navigate,
  starting,
  now,
  newId,
}: {
  repository: PuzzleRepository;
  account?: MakerPuzzles | undefined;
  publishing?: PublishingPort | undefined;
  params: URLSearchParams;
  navigate: Navigate;
  /** The page New puzzle opens. */
  starting: boolean;
  now: () => number;
  newId: () => string;
}) {
  const [shelf, load] = useShelf(repository, account);
  const kept = useKeptFocus<HTMLDivElement>({ lines: true });
  const inAccount = useSyncExternalStore(
    account?.onSession ?? never,
    () => account?.isKeeping() ?? false,
  );
  /** The box for any size is open, with the word it was opened with. */
  const [making, setMaking] = useState<{ word: string } | null>(null);
  const [makeError, setMakeError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<PuzzleSummary | null>(null);
  /** A published puzzle whose deletion has a question first. */
  const [asking, setAsking] = useState<PuzzleSummary | null>(null);
  const [exporting, setExporting] = useState<Exported | null>(null);
  const say = useListToasts();

  /** Do something to the shelf, and say so if it fails. */
  const attempt = async (work: () => Promise<unknown>): Promise<boolean> => {
    try {
      await work();
      return true;
    } catch (error) {
      say.failed(reasonOf(error));
      return false;
    }
  };
  /** Change a saved puzzle's document. */
  const edit = async (id: string, title: string): Promise<void> => {
    const stored = await repository.open(id);
    if (stored === null) return;
    const document = apply(migrate(stored.document), {
      type: "setMeta",
      meta: { title },
    });
    const result = await repository.save(
      id,
      document,
      stored.revision,
      stored.history,
    );
    if (result.status !== "saved") throw new Error(result.status);
  };
  const duplicate = async (puzzle: PuzzleSummary): Promise<void> => {
    const stored = await repository.open(puzzle.id);
    if (stored === null) return;
    const title = words.copyTitle({ title: titleOf(puzzle) });
    await repository.create(
      apply(migrate(stored.document), {
        type: "setMeta",
        meta: { title },
      }),
      puzzle.id,
    );
  };
  const readForExport = async (puzzle: PuzzleSummary): Promise<void> => {
    const stored = await repository.open(puzzle.id);
    if (stored === null) return;
    const document = migrate(stored.document);
    setExporting({ document, view: derive(document) });
  };
  const remove = async (puzzle: PuzzleSummary): Promise<void> => {
    if (!(await attempt(() => repository.remove(puzzle.id)))) return;
    say.deleted(
      words.deleted({ title: titleOf(puzzle) }),
      () => void attempt(() => repository.restore(puzzle.id)),
    );
  };

  const putIn = async (document: StudioDocument): Promise<void> => {
    const id = await repository.create(document);
    // Going back from a puzzle made on the page for one skips that page.
    navigate(studioHref(params, id), { replace: starting });
  };
  const fromFile = useOpenFile({
    newId,
    onOpen: async (document) => void (await attempt(() => putIn(document))),
  });
  /** Make the puzzle and open it, or say why not. */
  const create = async (document: StudioDocument): Promise<void> => {
    setMakeError(null);
    try {
      await putIn(document);
    } catch (error) {
      setMakeError(reasonOf(error));
    }
  };

  const ready = shelf.state === "ready" ? shelf : null;
  const none = ready !== null && ready.puzzles.length === 0;
  /** An empty list says nothing until the account has said what it has. */
  const waits =
    shelf.state === "loading" || (none && ready.account === "asking");
  const missing = ready?.account === "unreachable";
  const isEmpty = none && !waits && !missing;
  useEffect(() => {
    if (ready !== null && !waits && !missing)
      writeSkeletonCount("studio", ready.puzzles.length);
  }, [ready, waits, missing]);
  const line = inAccount ? null : words.kept;
  const deleted = ready !== null && (
    <DeletedPuzzles
      puzzles={ready.deleted}
      now={now()}
      onRestore={({ id }) => void attempt(() => repository.restore(id))}
    />
  );
  const startsHere = isEmpty || (starting && shelf.state !== "failed");

  return (
    <ListPage
      kept={kept}
      title={startsHere ? null : words.title}
      line={line}
      action={
        ready !== null &&
        !waits && (
          <div className="flex flex-wrap gap-2">
            <Button size="lg" variant="secondary" onClick={fromFile.choose}>
              {Copy.studioFiles.opening.show}
            </Button>
            <Button size="lg" onClick={() => navigate(studioNewHref(params))}>
              <PlusIcon />
              {words.new}
            </Button>
          </div>
        )
      }
    >
      {startsHere ? (
        <StartPage
          line={line}
          onBack={isEmpty ? undefined : () => navigate(studioHref(params))}
          onCreate={(size, word) => create(startPuzzle(size, word))}
          onAnotherSize={(word) => {
            setMakeError(null);
            setMaking({ word });
          }}
          onOpenFile={fromFile.choose}
          error={making === null ? makeError : null}
        >
          {isEmpty && deleted}
        </StartPage>
      ) : shelf.state === "failed" ? (
        <PanelError
          label={Copy.studio.storage.unavailable.title}
          body={Copy.studio.storage.unavailable.body}
          retryLabel={Copy.studio.storage.retry}
          onRetry={load}
        />
      ) : none && missing ? (
        <PanelError
          label={SiteCopy.puzzles.loadFailed}
          body={words.unreachable}
          retryLabel={Copy.studio.storage.retry}
          onRetry={() => account?.askAgain()}
        />
      ) : (
        <div className="flex flex-col gap-5 px-4 pt-4">
          {ready === null || waits ? (
            <PuzzlesLoading />
          ) : (
            <PuzzleRows
              puzzles={ready.puzzles}
              now={now()}
              actions={{
                href: (id) => studioHref(params, id),
                onOpen: ({ id }) => navigate(studioHref(params, id)),
                onRename: setRenaming,
                onDuplicate: (puzzle) => void attempt(() => duplicate(puzzle)),
                onExport: (puzzle) => void attempt(() => readForExport(puzzle)),
                onDelete: (puzzle) =>
                  puzzle.published && publishing !== undefined
                    ? setAsking(puzzle)
                    : void remove(puzzle),
                onSaveToAccount: ({ id }) =>
                  void attempt(() => account!.saveToAccount(id)),
              }}
            />
          )}
          {missing && (
            <div className="flex flex-col items-start gap-3">
              <ErrorLine>{words.unreachable}</ErrorLine>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => account?.askAgain()}
              >
                {Copy.studio.storage.retry}
              </Button>
            </div>
          )}
          {deleted}
        </div>
      )}

      <NewPuzzleDialog
        open={making !== null}
        word={making?.word ?? ""}
        error={makeError}
        onOpenChange={(open) => {
          if (!open) setMaking(null);
          setMakeError(null);
        }}
        onCreate={(puzzle) => create(makePuzzle(puzzle))}
      />
      {fromFile.boxes}
      <ExportDialog
        open={exporting !== null}
        onOpenChange={(open) => !open && setExporting(null)}
        puzzle={() => exporting!}
      />
      <RenameDialog
        key={renaming?.id}
        puzzle={renaming}
        onClose={() => setRenaming(null)}
        onSave={(id, title) => {
          setRenaming(null);
          void attempt(() => edit(id, title));
        }}
      />
      {publishing !== undefined && (
        <DeletePublished
          key={asking?.id}
          puzzle={asking && { id: asking.id, title: titleOf(asking) }}
          port={publishing}
          onClose={() => setAsking(null)}
          onDelete={() => {
            const puzzle = asking!;
            setAsking(null);
            void remove(puzzle);
          }}
        />
      )}
    </ListPage>
  );
}

/** The count is read once, as the wait begins. */
function PuzzlesLoading() {
  const [count] = useState(() => readSkeletonCount("studio", LOADING));
  return <PuzzleRowsLoading count={count} />;
}

function RenameDialog({
  puzzle,
  onClose,
  onSave,
}: {
  puzzle: PuzzleSummary | null;
  onClose: () => void;
  onSave: (id: string, title: string) => void;
}) {
  const [title, setTitle] = useState(puzzle?.title ?? "");
  return (
    <Dialog open={puzzle !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{Copy.studio.rename.title}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (puzzle !== null) onSave(puzzle.id, title.trim());
          }}
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="studio-rename">{Copy.studio.rename.label}</Label>
            <Input
              id="studio-rename"
              autoComplete="off"
              maxLength={200}
              value={title}
              // The box puts the keyboard here itself as it opens. `autoFocus` comes before it has seen
              // where the keyboard was, and it could not put the keyboard back.
              onFocus={(e) => e.target.select()}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" size="lg" onClick={onClose}>
              {Copy.studio.create.cancel}
            </Button>
            <Button type="submit" size="lg">
              {Copy.studio.rename.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
