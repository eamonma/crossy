// Words set by HarfBuzz, as outlines: for scripts whose vowels move round their consonants and whose consonants join,
// which resvg's own setting gets wrong. HarfBuzz is what browsers and phones set text with, so a name looks as its
// person sees it there. It is WebAssembly, loaded with this module and so only on the painting thread.
import { readFileSync } from "node:fs";
import { Blob, Buffer, Face, Font, shape } from "harfbuzzjs";

const fonts = new Map<string, { readonly font: Font; readonly em: number }>();
function fontOf(file: string) {
  let kept = fonts.get(file);
  if (kept === undefined) {
    const { buffer, byteOffset, byteLength } = readFileSync(file);
    const bytes = buffer.slice(byteOffset, byteOffset + byteLength);
    const face = new Face(new Blob(bytes as ArrayBuffer));
    fonts.set(file, (kept = { font: new Font(face), em: face.upem }));
  }
  return kept;
}

/** SVG paths of the words, standing on 0 and starting at 0, `px` to the em. */
export function shaped(
  runs: readonly { readonly words: string; readonly file: string }[],
  px: number,
): string {
  let x = 0;
  const paths: string[] = [];
  for (const { words, file } of runs) {
    const { font, em } = fontOf(file);
    const k = px / em;
    const buffer = new Buffer();
    buffer.addText(words);
    buffer.guessSegmentProperties();
    shape(font, buffer);
    const places = buffer.getGlyphPositions();
    for (const [i, { codepoint: glyph }] of buffer.getGlyphInfos().entries()) {
      const { xAdvance, xOffset, yOffset } = places[i]!;
      const path = font.glyphToPath(glyph);
      if (path !== "")
        paths.push(
          `<path transform="translate(${x + xOffset * k} ${-yOffset * k}) scale(${k} ${-k})" d="${path}"/>`,
        );
      x += xAdvance * k;
    }
  }
  return paths.join("");
}
