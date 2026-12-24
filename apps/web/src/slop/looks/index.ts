// The looks there are. A new one is a folder and a line here.
//
// Which look an ask gets follows from its id and these names (pick.ts), so a name is never changed: that
// would be taking one look out and putting another in.
import type { Look, LookPage } from "./look";
import { lookOf } from "./pick";

const LOOKS = {
  headline: () => import("./headline"),
  pileup: () => import("./pileup"),
  camera: () => import("./camera"),
  compute: () => import("./compute"),
} as const satisfies Record<string, () => Promise<{ readonly look: Look }>>;

export type LookName = keyof typeof LOOKS;
export const LOOK_NAMES = Object.keys(LOOKS) as LookName[];
const FOLDERS: Readonly<
  Record<string, () => Promise<{ readonly look: Look }>>
> = LOOKS;

/** The look for an id, or the one asked for by name (`?look=`), if there is one of that name. */
export const lookFor = (id: string, asked: string | null): string | null =>
  asked !== null && Object.hasOwn(FOLDERS, asked)
    ? asked
    : lookOf(id, Object.keys(FOLDERS));

async function picture(src: string): Promise<void> {
  const image = new Image();
  image.src = src;
  await image.decode();
}

/** A look with everything it needs for a page. It rejects if any of that does not come. */
export async function loadLook(name: string, page: LookPage): Promise<Look> {
  const { look } = await FOLDERS[name]!();
  await Promise.all([
    ...look.needs.fonts.map((font) => document.fonts.load(font)),
    ...look.needs[page].map(picture),
  ]);
  return look;
}
