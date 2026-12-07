// The server card's words (docs/design/copy-catalog.md §8): @crossy/share-card holds no wording
// and imports nothing, so its words arrive in its input, and the API fills them from the server
// copy table. Each field is the catalog accessor itself; the card calls the ones with arguments with
// its own counts and its budget-cut author. The og summary's two counts are server only in the
// catalog, because only the server draws the link preview. Web fills the same type from
// @crossy/copy/web (apps/web/src/share/shareCardData.ts).
import { Copy } from "@crossy/copy/server";
import type { ShareCardSummaryWords, ShareCardWords } from "@crossy/share-card";

export const CARD_WORDS: ShareCardWords & ShareCardSummaryWords = {
  time: Copy.analysis.stats.time,
  solvers: Copy.analysis.stats.solvers,
  squares: Copy.analysis.stats.squares,
  sittings: Copy.share.card.sittings,
  sittingCount: Copy.analysis.stats.sittings,
  firstSquare: Copy.share.card.firstSquare,
  lastSquare: Copy.share.card.lastSquare,
  solvedBy: Copy.share.card.solvedBy,
  byline: Copy.share.card.byline,
  size: Copy.share.card.size,
  solverCount: Copy.share.card.solvers,
  squareCount: Copy.share.card.squares,
};
