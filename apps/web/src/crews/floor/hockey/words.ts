// What is said of air hockey: what the animals are called, how they play, and the score.
import { NUMBERS, wayOf } from "@crossy/air-hockey";
import type { WayName } from "@crossy/air-hockey";
import { Copy } from "@crossy/copy/web";
import { ANIMALS } from "../../../endgame/titles/animals";
import type { HockeySeen } from "./rinkside";

const C = Copy.crews.hockey;

/** An animal's name by the title it stands for, or null for one this build has no name for. */
export function sayAnimal(kind: string): string | null {
  const names: Readonly<Record<string, string>> = C.animals;
  const animal = ANIMALS.kinds[kind]?.animal;
  return animal === undefined ? null : (names[animal] ?? null);
}
/** Whoever has the far end. On a floor with no animal the mallet plays by itself. */
export const sayOther = (kind: string | null): string =>
  (kind === null ? null : sayAnimal(kind)) ?? C.nobody;

export const sayScore = ({ kind, score }: HockeySeen): string =>
  C.score({ mine: score.mine, animal: sayOther(kind), theirs: score.theirs });

const NAMES: Readonly<Record<WayName, string>> = {
  steady: C.steady,
  keeper: C.keeper,
  attacker: C.attacker,
  banker: C.banker,
};
export interface WayOfPlaying {
  readonly name: string;
  readonly animals: readonly { readonly kind: string; readonly name: string }[];
}
/** The animals of a crew by how they play and then by name. */
export const sayPlayers = (kinds: readonly string[]): WayOfPlaying[] =>
  (Object.keys(NUMBERS.ways) as WayName[]).flatMap((way) => {
    const animals = kinds
      .filter((kind) => wayOf(kind) === way)
      .flatMap((kind) => {
        const name = sayAnimal(kind);
        return name === null ? [] : [{ kind, name }];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return animals.length === 0 ? [] : [{ name: NAMES[way], animals }];
  });
