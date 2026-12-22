// The Studio (/studio): making crosswords. App loads this module only when someone opens it, so
// everything the Studio needs is imported from here down and nothing outside imports it.
import { useEffect } from "react";
import { Copy } from "@crossy/copy/studio";
import { Copy as SiteCopy } from "@crossy/copy/web";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Navigate } from "../nav";
import { InShell } from "./inShell";
import { studioDevice } from "./device";
import type { StudioDevice, StudioServer } from "./device";
import { PuzzleList } from "./home/PuzzleList";
import { PuzzlePage } from "./editor/PuzzlePage";
import "./studio.css";

/** While the Studio is open the page is kept out of search engines, and out of analytics whole:
 * the class on the body covers its menus and dialogs, which are drawn outside its own element, and
 * the app's sidebar beside it.
 * The tab's title names the Studio and never a puzzle, since a pageview carries it (INV-S11). */
function usePrivatePage(): void {
  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.append(robots);
    document.body.classList.add("ph-no-capture", "st-open");
    const title = document.title;
    document.title = `${Copy.studio.title} · ${SiteCopy.common.appName}`;
    return () => {
      robots.remove();
      document.body.classList.remove("ph-no-capture", "st-open");
      document.title = title;
    };
  }, []);
}

export interface StudioProps {
  /** The open puzzle; absent on the list of them. */
  puzzleId: string | undefined;
  params: URLSearchParams;
  navigate: Navigate;
  /** Where a maker's account is kept. */
  server?: StudioServer;
  /** It stands inside the app, beside its sidebar. */
  inShell?: boolean;
  /** The browser, for tests. */
  device?: StudioDevice;
}

export default function Studio({
  puzzleId,
  params,
  navigate,
  server,
  inShell = false,
  device = studioDevice(server),
}: StudioProps) {
  usePrivatePage();
  return (
    <InShell value={inShell}>
      <TooltipProvider delayDuration={150}>
        <div className="st-root ph-no-capture bg-background text-text">
          {puzzleId === undefined ? (
            <PuzzleList
              repository={device.repository}
              account={device.account}
              publishing={device.online?.publishing}
              params={params}
              navigate={navigate}
              now={device.now}
            />
          ) : (
            <PuzzlePage
              key={puzzleId}
              puzzleId={puzzleId}
              device={device}
              params={params}
              navigate={navigate}
            />
          )}
        </div>
      </TooltipProvider>
    </InShell>
  );
}
