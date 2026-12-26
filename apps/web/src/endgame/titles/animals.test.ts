// What ships for the porcelain animals: each kind has the stills the page draws, and nothing else.
import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { ANIMALS, STILLS } from "./animals";

const DIR = new URL("./animals/", import.meta.url);

it("every kind has the stills the page draws at both sizes, its thrown sheet, and no other file", () => {
  const files = readdirSync(DIR, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".webp"))
    .sort();
  const wanted = Object.keys(ANIMALS.kinds).flatMap((kind) => [
    ...[256, 512].flatMap((px) => STILLS.map((s) => `${kind}/${px}/${s}.webp`)),
    `${kind}/thrown.webp`,
  ]);
  expect(files).toEqual(wanted.sort());
});

it("every animal is glazed at its name but the veto's", () => {
  const bisque = Object.entries(ANIMALS.kinds).filter(([, k]) => !k.glazes);
  expect(bisque.map(([kind]) => kind)).toEqual(["veto"]);
});
