/**
 * Which drawing the pictures of a solve are. One may be kept for a year by whatever is between us and a reader, so when
 * they are drawn another way their address has to change, or an old link goes on showing the old one. Nothing reads it.
 */
const DRAWING = 2;

/** Where the pictures behind a share link are. A `variant` and a `ground` are added to it as they are wanted. */
export const cardUrlOf = (shareUrl: string): string =>
  `${shareUrl}/card.png?v=${DRAWING}`;
