// A shade in the Studio and a colour in a file. The Studio's own shade has a name and follows the theme; any
// other came in from a file, and is kept as it was.

/** The Studio's one shade with a name, and the grey it is to a program that knows no names. */
const GRAY = { name: "gray", hex: "D3D3D3" } as const;
const KEPT = /^#([0-9a-f]{6})$/;

export const toFileShade = (shade: string): string =>
  KEPT.exec(shade)?.[1]?.toUpperCase() ?? GRAY.hex;
