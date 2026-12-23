// The set of definitions the site serves. Its files are packed in definitions.br;
// scripts/build.ts makes that file and prints these numbers, and pack.test.ts holds the two together.
// Imports nothing: the web's vite.config.ts loads it in plain Node, which cannot follow our imports.
export const DEFINITION_SET = {
  /** SHA-256 of the packed file. */
  sha256: "54492935eefd4146d31610141be2555c504c8cf46f6489671d6157c4c8eaa88d",
  /** Words of the word list it was asked about, without the slurs. */
  words: 248_615,
  /** Those with a definition or a name. For others it may know the spaces, or nothing. */
  defined: 137_589,
} as const;

/** Where the files are. The address changes with them, so a browser may keep one for good. */
export const DEFINITION_FILES = `/definitions/${DEFINITION_SET.sha256.slice(0, 12)}`;
