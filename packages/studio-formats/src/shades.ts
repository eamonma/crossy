// A shade in the Studio and a colour in a file. The Studio's own shade has a name and follows the theme. Any
// other came in from a file and keeps what the file said, a colour or a word, so it goes back out the same.

/** The Studio's own shade, and the grey it is to a program that knows no names. */
const GRAY = { name: "gray", color: "D3D3D3" } as const;
const HEX = /^#?([0-9A-Fa-f]{6})$/;

export const toFileShade = (shade: string): string =>
  shade === GRAY.name
    ? GRAY.color
    : (HEX.exec(shade)?.[1]?.toUpperCase() ?? shade);

export function fromFileShade(shade: string): string {
  const color = HEX.exec(shade)?.[1];
  if (color === undefined) return shade;
  return color.toUpperCase() === GRAY.color
    ? GRAY.name
    : `#${color.toLowerCase()}`;
}
