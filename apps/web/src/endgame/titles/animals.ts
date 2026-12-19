// The titles' porcelain animals (design/post-game/ENDGAME.md 5.9, ruling 57): one per kind, Fable's
// 28, rendered once in Blender and shipped as stills (docs/design/titles/animals/fable, rebuilt by
// its render.sh). Each kind has five stills at 256 and 512 px, the ink-dot look only (bisque, mask,
// shade, sheen and the shadow), and a sheet of 30 bisque frames at 256 px for the Thrown arrival.
// The page fetches only the kinds a room earned.
//
// Every still is 1.6 squares across (`frame`), centred on the square it stands on, its foot at
// `foot` of the still; `glazed` is the share of the frame's width the glaze spans, which a shared
// title's bands are cut over.
const manifest = Object.values(
  import.meta.glob<unknown>("./animals/manifest.json", {
    eager: true,
    import: "default",
  }),
)[0];

export type Wears = "one" | "shared" | "room" | "nobody";

export interface AnimalKind {
  readonly animal: string;
  readonly wears: Wears;
  readonly squares: boolean;
  readonly glazed: readonly [number, number];
}

export const ANIMALS = manifest as unknown as {
  readonly frame: number;
  readonly foot: readonly [number, number];
  readonly thrown: {
    readonly frames: number;
    readonly columns: number;
    readonly px: number;
  };
  readonly kinds: Readonly<Record<string, AnimalKind>>;
};

/** The kinds this build has an animal for. */
export const ANIMAL_KINDS: ReadonlySet<string> = new Set(
  Object.keys(ANIMALS.kinds),
);

export type StillName = "bisque" | "mask" | "shade" | "sheen" | "shadow";
export const STILLS: readonly StillName[] = [
  "bisque",
  "mask",
  "shade",
  "sheen",
  "shadow",
];

export type Px = 256 | 512;

const urls = import.meta.glob<string>("./animals/*/*/*.webp", {
  query: "?url",
  import: "default",
});
const sheets = import.meta.glob<string>("./animals/*/thrown.webp", {
  query: "?url",
  import: "default",
});

/** A still's URL, fetched on demand; null for a kind this build has no animal for. */
export function stillUrl(
  kind: string,
  px: Px,
  still: StillName,
): Promise<string> | null {
  const load = urls[`./animals/${kind}/${px}/${still}.webp`];
  return load === undefined ? null : load();
}

/** The Thrown sheet's URL: 30 bisque frames, 6 across, 256 px each. */
export function thrownUrl(kind: string): Promise<string> | null {
  const load = sheets[`./animals/${kind}/thrown.webp`];
  return load === undefined ? null : load();
}
