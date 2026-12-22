// The Studio (/studio): making crosswords. App loads this module only when someone opens it, so
// everything the Studio needs is imported from here down and nothing outside imports it.
import { useEffect } from "react";
import type { ComponentType } from "react";
import { Copy } from "@crossy/copy/studio";
import type { Navigate } from "../nav";
import { PageTitle } from "../ui/primitives";

/** While the Studio is open the page is kept out of search engines, and out of analytics whole:
 * the class on the body covers its menus and dialogs, which are drawn outside its own element. */
function usePrivatePage(): void {
  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.append(robots);
    document.body.classList.add("ph-no-capture");
    return () => {
      robots.remove();
      document.body.classList.remove("ph-no-capture");
    };
  }, []);
}

export interface StudioProps {
  /** The open puzzle; absent on the list of them. */
  puzzleId: string | undefined;
  params: URLSearchParams;
  navigate: Navigate;
}

const Studio: ComponentType<StudioProps> = () => {
  usePrivatePage();
  return (
    <main className="ph-no-capture min-h-dvh bg-background p-4">
      <PageTitle>{Copy.studio.list.title}</PageTitle>
    </main>
  );
};
export default Studio;
