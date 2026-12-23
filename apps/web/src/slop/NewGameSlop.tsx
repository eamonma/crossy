// Slop's one row in New game, for someone with no crossword of their own. An account without Slop has
// nothing here.
import { ChevronRightIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import type { Identity } from "../identity";
import { useFeature } from "../hooks/useFeature";
import { slopHref } from "../nav";
import type { Navigate } from "../nav";

export function NewGameSlop({
  identity,
  params,
  navigate,
}: {
  identity: Identity;
  params: URLSearchParams;
  navigate: Navigate;
}) {
  if (!useFeature(identity, "slop")) return null;
  return (
    <button
      type="button"
      onClick={() => navigate(slopHref(params))}
      className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-dashed border-border-dashed px-5 text-left text-ui font-medium text-text outline-none hover:bg-fill-quiet focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset"
    >
      {Copy.slop.newGame.make}
      <ChevronRightIcon aria-hidden className="shrink-0 text-text-subtle" />
    </button>
  );
}
