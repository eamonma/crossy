// One of the titles' animals under its clear glaze: white porcelain, whoever its title names
// (design/post-game/ENDGAME.md ruling 57). The board's kiln (kilnDraw.ts) and a crew's laid puzzles
// (crews/floor) both draw their animals with this, so they are the same animals.

/** A glazed figure keeps this much of its shading. */
const SHADE = 0.35;
/** The soft shade round it: how dark, and its blur as a share of the still. */
const RIM = { strength: 0.5, blur: 0.03 };

export interface PorcelainStills {
  readonly bisque: CanvasImageSource;
  readonly shade: CanvasImageSource;
  readonly sheen: CanvasImageSource;
}

/**
 * The bisque lit up by itself (screened, so its ink-dot eyes stay ink), its shading thinned to a grey, the
 * satin white, and no wider than the bisque. Under it all, its rim: a soft shade close round it, so a lit
 * edge stands off a white board. `g` is a clear canvas `px` across.
 */
export function drawPorcelain(
  g: CanvasRenderingContext2D,
  { bisque, shade, sheen }: PorcelainStills,
  px: number,
): void {
  g.imageSmoothingQuality = "high";
  g.drawImage(bisque, 0, 0, px, px);
  g.globalCompositeOperation = "screen";
  g.drawImage(bisque, 0, 0, px, px);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = SHADE;
  g.drawImage(shade, 0, 0, px, px);
  g.globalAlpha = 1;
  g.drawImage(sheen, 0, 0, px, px);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(bisque, 0, 0, px, px);
  g.globalCompositeOperation = "destination-over";
  g.shadowColor = `rgb(0 0 0 / ${RIM.strength})`;
  g.shadowBlur = RIM.blur * px;
  g.drawImage(bisque, 0, 0, px, px);
}
