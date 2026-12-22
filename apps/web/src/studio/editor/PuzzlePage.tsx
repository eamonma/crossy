// `/studio/<id>`: open the puzzle, or say plainly why it is not here.
import { useEffect, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { studioHref } from "../../nav";
import type { Navigate } from "../../nav";
import type { StudioDevice } from "../device";
import { openPuzzle } from "../store/openPuzzle";
import type { OpenResult } from "../store/openPuzzle";
import { useMain } from "../inShell";
import { Editor } from "./Editor";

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
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let left = false;
    let opened: OpenResult | null = null;
    const close = (): void => {
      if (opened?.status === "open") opened.puzzle.close();
    };
    void openPuzzle(puzzleId, device)
      .catch((): OpenResult => ({ status: "failed", reason: "unavailable" }))
      .then((found) => {
        opened = found;
        if (left) close();
        else setResult(found);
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

  if (result === null)
    return <div role="status" aria-label={Copy.studio.editor.loading} />;
  const { damaged, notFound, newer, storage, unreachable } = Copy.studio;
  switch (result.status) {
    case "open":
      return (
        <Editor
          puzzle={result.puzzle}
          device={device}
          params={params}
          navigate={navigate}
        />
      );
    case "notFound":
      return (
        <Stopped {...notFound} onAction={() => navigate(studioHref(params))} />
      );
    case "madeByNewer":
      return <Stopped {...newer} onAction={() => window.location.reload()} />;
    case "damaged":
      return (
        <Stopped {...damaged} onAction={() => navigate(studioHref(params))} />
      );
    case "unreachable":
      return <Stopped {...unreachable} onAction={() => setTries(tries + 1)} />;
    case "failed":
      return (
        <Stopped
          title={storage.unavailable.title}
          body={storage.unavailable.body}
          action={storage.retry}
          onAction={() => setTries(tries + 1)}
        />
      );
  }
}

function Stopped({
  title,
  body,
  action,
  onAction,
}: {
  title: string;
  body: string;
  action: string;
  onAction: () => void;
}) {
  const Main = useMain();
  return (
    <Main className="st-home flex flex-col items-start justify-center gap-3">
      <h1 className="m-0 text-title font-medium">{title}</h1>
      <p className="st-prose m-0 text-body text-text-muted">{body}</p>
      <Button size="lg" onClick={onAction}>
        {action}
      </Button>
    </Main>
  );
}
