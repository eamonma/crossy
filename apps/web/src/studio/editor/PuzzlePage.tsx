// `/studio/<id>`: open the puzzle, or say plainly why it is not here.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { gameHref, homeHref, studioHref } from "../../nav";
import type { Navigate } from "../../nav";
import { openOnline } from "../account/openOnline";
import { AccountUnreachable } from "../contracts";
import type { PuzzleOnline } from "../contracts";
import type { StudioDevice } from "../device";
import { inviteHref } from "../publishing/inviteHref";
import { openPuzzle } from "../store/openPuzzle";
import type { OpenResult } from "../store/openPuzzle";
import { useMain } from "../inShell";
import { Editor } from "./Editor";
import { Opening } from "./Opening";

export function PuzzlePage({
  puzzleId,
  device,
  params,
  navigate,
}: {
  puzzleId: string;
  device: StudioDevice;
  params: URLSearchParams;
  navigate: Navigate;
}) {
  const [result, setResult] = useState<OpenResult | null>(null);
  const [online, setOnline] = useState<PuzzleOnline>();
  const [tries, setTries] = useState(0);
  const latest = useRef(params);
  useEffect(() => {
    latest.current = params;
  }, [params]);
  useEffect(() => {
    let left = false;
    let opened: OpenResult | null = null;
    let beside: ReturnType<typeof openOnline> | undefined;
    const close = (): void => {
      beside?.close();
      if (opened?.status === "open") opened.puzzle.close();
    };
    void openPuzzle(puzzleId, device)
      .catch((): OpenResult => ({ status: "failed", reason: "unavailable" }))
      .then((found) => {
        opened = found;
        if (left) return close();
        if (found.status === "open" && device.online !== undefined)
          beside = openOnline(found.puzzle, device.online, {
            saveToAccount: () =>
              void device.account?.saveToAccount(puzzleId).catch(() => {}),
            signInHref: homeHref(latest.current),
            inviteHref,
            roomHref: ({ gameId }) => gameHref(gameId, latest.current),
          });
        setOnline(beside);
        setResult(found);
      });
    return () => {
      left = true;
      close();
    };
  }, [puzzleId, device, tries]);
  // Whoever is here now may not be the one whose puzzle this is.
  useEffect(
    () =>
      device.account?.onSession(() => {
        void device.repository.open(puzzleId).then(
          (stored) => {
            if (stored === null) setTries((n) => n + 1);
          },
          () => {},
        );
      }),
    [puzzleId, device],
  );

  const toList = (): void => navigate(studioHref(params));
  /** Open it afresh, with the frame of a puzzle that is on its way. */
  const again = (): void => {
    setResult(null);
    setTries((n) => n + 1);
  };
  if (result === null) return <Opening onBack={toList} />;
  const { damaged, notFound, newer, storage, unreachable } = Copy.studio;
  switch (result.status) {
    case "open":
      return (
        <Editor
          puzzle={result.puzzle}
          online={online}
          device={device}
          params={params}
          navigate={navigate}
        />
      );
    case "notFound":
      return <Stopped {...notFound} onAction={toList} />;
    case "deleted":
      return (
        <Deleted
          restore={async () => {
            await device.repository.restore(puzzleId);
            again();
          }}
          onList={toList}
        />
      );
    case "madeByNewer":
      return <Stopped {...newer} onAction={() => window.location.reload()} />;
    case "damaged":
      return <Stopped {...damaged} onAction={toList} />;
    case "unreachable":
      return <Stopped {...unreachable} onAction={again} />;
    case "failed":
      return (
        <Stopped
          title={storage.unavailable.title}
          body={storage.unavailable.body}
          action={storage.retry}
          onAction={again}
        />
      );
  }
}

/** A puzzle in the trash, at its own address. */
function Deleted({
  restore,
  onList,
}: {
  restore: () => Promise<void>;
  onList: () => void;
}) {
  const { deleted, gone, list, notFound } = Copy.studio;
  const [failed, setFailed] = useState<string | null>(null);
  const onRestore = (): void => {
    setFailed(null);
    restore().catch((error: unknown) =>
      setFailed(
        error instanceof AccountUnreachable ? list.unreachable : list.failed,
      ),
    );
  };
  return (
    <Stopped title={deleted.title} action={gone.action} onAction={onRestore}>
      <Button variant="secondary" size="lg" onClick={onList}>
        {notFound.action}
      </Button>
      {failed !== null && (
        <p role="alert" className="st-prose m-0 basis-full text-ui">
          {failed}
        </p>
      )}
    </Stopped>
  );
}

function Stopped({
  title,
  body,
  action,
  onAction,
  children,
}: {
  title: string;
  body?: string;
  action: string;
  onAction: () => void;
  /** Beside the button, and under it. */
  children?: ReactNode;
}) {
  const Main = useMain();
  return (
    <Main className="st-home flex flex-col items-start justify-center gap-3">
      <h1 className="m-0 text-title font-medium">{title}</h1>
      {body !== undefined && (
        <p className="st-prose m-0 text-body text-text-muted">{body}</p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button size="lg" onClick={onAction}>
          {action}
        </Button>
        {children}
      </div>
    </Main>
  );
}
