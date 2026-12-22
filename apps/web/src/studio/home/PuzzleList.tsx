// Your puzzles: everything being made in this browser and in the maker's account, newest first, with what was deleted in the
// last 30 days a press away.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { DotsHorizontalIcon, PlusIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apply, migrate } from "@crossy/studio";
import { homeHref, studioHref } from "../../nav";
import type { Navigate } from "../../nav";
import { relativeTime } from "../../ui/homeData";
import { Divider, Logo, PageTitle } from "../../ui/primitives";
import type { MakerPuzzles } from "../account/makerPuzzles";
import { AccountUnreachable, StorageFailed } from "../contracts";
import type {
  PublishingPort,
  PuzzleRepository,
  PuzzleSummary,
} from "../contracts";
import { DeletePublished } from "../publishing/DeletePublished";
import { Notice } from "../Notice";
import type { NoticeMessage } from "../Notice";
import { KEEP_DELETED_MS } from "../storage/deviceRepository";
import { GridPicture } from "./GridPicture";
import { NewPuzzleDialog } from "./NewPuzzleDialog";
import { makePuzzle } from "./newPuzzle";

const words = Copy.studio.list;
const DAY_MS = 24 * 60 * 60 * 1000;

type Shelf =
  | { state: "loading" }
  | { state: "failed" }
  | {
      state: "ready";
      puzzles: readonly PuzzleSummary[];
      deleted: readonly PuzzleSummary[];
    };

function useShelf(repository: PuzzleRepository): [Shelf, () => void] {
  const [shelf, setShelf] = useState<Shelf>({ state: "loading" });
  const load = useCallback(() => {
    Promise.all([repository.list(), repository.listDeleted()]).then(
      ([puzzles, deleted]) => setShelf({ state: "ready", puzzles, deleted }),
      () => setShelf({ state: "failed" }),
    );
  }, [repository]);
  useEffect(() => {
    load();
    return repository.subscribe(load);
  }, [repository, load]);
  return [shelf, load];
}

const titleOf = (puzzle: PuzzleSummary): string =>
  puzzle.title === "" ? words.untitled : puzzle.title;
/** Why something could not be saved, in words. */
const reasonOf = (error: unknown): string =>
  error instanceof StorageFailed && error.reason === "full"
    ? Copy.studio.storage.full
    : error instanceof AccountUnreachable
      ? words.unreachable
      : words.failed;
const never = (): (() => void) => () => {};

export function PuzzleList({
  repository,
  account,
  publishing,
  params,
  navigate,
  now,
}: {
  repository: PuzzleRepository;
  account?: MakerPuzzles | undefined;
  publishing?: PublishingPort | undefined;
  params: URLSearchParams;
  navigate: Navigate;
  now: () => number;
}) {
  const [shelf, load] = useShelf(repository);
  const inAccount = useSyncExternalStore(
    account?.onSession ?? never,
    () => account?.isKeeping() ?? false,
  );
  const [making, setMaking] = useState(false);
  const [makeError, setMakeError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<PuzzleSummary | null>(null);
  /** A published puzzle whose deletion has a question first. */
  const [asking, setAsking] = useState<PuzzleSummary | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const clearNotice = useCallback(() => setNotice(null), []);
  const open = (id: string): void => navigate(studioHref(params, id));

  /** Do something to the shelf, and say so if it fails. */
  const attempt = async (work: () => Promise<unknown>): Promise<boolean> => {
    try {
      await work();
      return true;
    } catch (error) {
      setNotice({ text: reasonOf(error) });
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
  const remove = async (puzzle: PuzzleSummary): Promise<void> => {
    if (!(await attempt(() => repository.remove(puzzle.id)))) return;
    setNotice({
      text: words.deleted({ title: titleOf(puzzle) }),
      undo: () => void attempt(() => repository.restore(puzzle.id)),
    });
  };

  const newButton = (
    <Button size="lg" onClick={() => setMaking(true)}>
      <PlusIcon />
      {words.new}
    </Button>
  );
  const empty = shelf.state === "ready" && shelf.puzzles.length === 0;
  return (
    <main className="st-home">
      <a
        href={homeHref(params)}
        className="st-home-link"
        aria-label={words.home}
        onClick={(e) => {
          // A new tab or window is the browser's to open.
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          navigate(homeHref(params));
        }}
      >
        <Logo size={24} />
      </a>
      <header className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>{words.title}</PageTitle>
          <p className="mt-1 mb-0 text-ui text-text-muted">
            {inAccount ? words.keptInAccount : words.kept}
          </p>
        </div>
        {shelf.state === "ready" && !empty && newButton}
      </header>
      <Divider className="mt-4 mb-5" />

      {shelf.state === "loading" && (
        <div role="status" aria-busy aria-label={words.loading} />
      )}
      {shelf.state === "failed" && (
        <section className="flex flex-col items-start gap-3" role="alert">
          <h2 className="m-0 text-lead font-medium">
            {Copy.studio.storage.unavailable.title}
          </h2>
          <p className="st-prose m-0 text-ui text-text-muted">
            {Copy.studio.storage.unavailable.body}
          </p>
          <Button variant="secondary" size="lg" onClick={load}>
            {Copy.studio.storage.retry}
          </Button>
        </section>
      )}
      {empty && (
        <section className="flex flex-col items-start gap-3">
          <h2 className="m-0 text-lead font-medium">{words.empty}</h2>
          <p className="st-prose m-0 text-ui text-text-muted">
            {words.emptyHint}
          </p>
          {newButton}
        </section>
      )}
      {shelf.state === "ready" && shelf.puzzles.length > 0 && (
        <ul className="st-cards">
          {shelf.puzzles.map((puzzle) => (
            <PuzzleCard
              key={puzzle.id}
              puzzle={puzzle}
              now={now()}
              href={studioHref(params, puzzle.id)}
              onOpen={() => open(puzzle.id)}
              onRename={() => setRenaming(puzzle)}
              onDuplicate={() => void attempt(() => duplicate(puzzle))}
              onDelete={() =>
                puzzle.published && publishing !== undefined
                  ? setAsking(puzzle)
                  : void remove(puzzle)
              }
              onSaveToAccount={
                puzzle.canSaveToAccount && account !== undefined
                  ? () => void attempt(() => account.saveToAccount(puzzle.id))
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {shelf.state === "ready" && shelf.deleted.length > 0 && (
        <section className="mt-6 flex flex-col items-start gap-3">
          <Button
            variant="quietLink"
            aria-expanded={showDeleted}
            onClick={() => setShowDeleted(!showDeleted)}
          >
            {showDeleted
              ? Copy.studio.trash.hide
              : Copy.studio.trash.show({ count: shelf.deleted.length })}
          </Button>
          {showDeleted && (
            <>
              <h2 className="m-0 text-body font-semibold">
                {Copy.studio.trash.title}
              </h2>
              <p className="m-0 text-ui text-text-muted">
                {Copy.studio.trash.hint}
              </p>
              <ul className="st-trash">
                {shelf.deleted.map((puzzle) => (
                  <li key={puzzle.id} className="flex items-center gap-3 py-2">
                    <GridPicture puzzle={puzzle} className="st-trash-picture" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ui font-medium">
                        {titleOf(puzzle)}
                      </span>
                      <span className="text-caption text-text-muted">
                        {Copy.studio.trash.left({
                          days: Math.max(
                            1,
                            Math.ceil(
                              (puzzle.deletedAt! + KEEP_DELETED_MS - now()) /
                                DAY_MS,
                            ),
                          ),
                        })}
                      </span>
                    </span>
                    <Button
                      variant="secondary"
                      aria-label={Copy.studio.trash.restoreNamed({
                        title: titleOf(puzzle),
                      })}
                      onClick={() =>
                        void attempt(() => repository.restore(puzzle.id))
                      }
                    >
                      {Copy.studio.trash.restore}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <NewPuzzleDialog
        open={making}
        error={makeError}
        onOpenChange={(next) => {
          setMaking(next);
          setMakeError(null);
        }}
        onCreate={async (puzzle) => {
          try {
            open(await repository.create(makePuzzle(puzzle)));
          } catch (error) {
            setMakeError(reasonOf(error));
          }
        }}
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
      <Notice message={notice} onDone={clearNotice} />
    </main>
  );
}

function PuzzleCard({
  puzzle,
  now,
  href,
  onOpen,
  onRename,
  onDuplicate,
  onDelete,
  onSaveToAccount,
}: {
  puzzle: PuzzleSummary;
  now: number;
  href: string;
  onOpen: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSaveToAccount: (() => void) | undefined;
}) {
  const title = titleOf(puzzle);
  const percent = Math.floor(
    (100 * puzzle.filled.length) / Math.max(1, puzzle.openSquares),
  );
  const facts = [
    words.size({ cols: puzzle.cols, rows: puzzle.rows }),
    words.filled({ percent: String(percent) }),
  ].join(" · ");
  return (
    <li className="st-card">
      <GridPicture puzzle={puzzle} className="st-card-picture" />
      <div className="flex items-start gap-1">
        <a
          href={href}
          className="st-card-link"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            onOpen();
          }}
        >
          <span className="block truncate text-body font-semibold">
            {title}
          </span>
          <span className="block text-caption text-text-muted">{facts}</span>
          <span className="block text-caption text-text-muted">
            {words.saved({
              ago: relativeTime(
                new Date(puzzle.savedAt).toISOString(),
                new Date(now),
              ),
            })}
          </span>
          {puzzle.goneFromAccount && (
            <span className="block text-caption text-text-muted">
              {words.goneFromAccount}
            </span>
          )}
        </a>
        <div className="st-card-menu">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={words.options({ title })}
              >
                <DotsHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={onRename}>
                {words.rename}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onDuplicate}>
                {words.duplicate}
              </DropdownMenuItem>
              {onSaveToAccount !== undefined && (
                <DropdownMenuItem onSelect={onSaveToAccount}>
                  {Copy.studio.account.save}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                {words.delete}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </li>
  );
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
              autoFocus
              autoComplete="off"
              maxLength={200}
              value={title}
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
