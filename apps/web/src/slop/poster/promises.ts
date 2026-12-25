// What the poster promises, a row to a string. The sentence it starts is finished by whoever types.
import { card } from "../looks/kit/deal";

export const PROMISES = [
  "We will|harness the sun",
  "We will|borrow a sea",
  "We will empty|the libraries",
  "We will drill|for nouns",
  "We will bribe|the alphabet",
  "We will employ|an octopus",
  "We will sharpen|a forest",
  "We will swear in|a shrimp",
] as const;
export const promiseOf = (deal: number): readonly string[] =>
  card(PROMISES, deal, 0).split("|");

/** Under the promise, and over the words. */
export const ABOUT = "for one crossword about";
