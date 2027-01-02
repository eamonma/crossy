// What a design-system check says: one finding, and the names of the files it points at. The checks are
// ds-validate.ts (components), ds-stylesheet.ts (stylesheets) and ds-names.ts (the names in either).

export type Rule =
  | "raw-color"
  | "primitive-for-role"
  | "deprecated-token"
  | "unknown-token"
  | "limit-label"
  | "limit-per-view"
  | "replaces"
  | "allowed-classes"
  | "allowed-styles"
  | "type-scale"
  | "theme-drift";

export interface Finding {
  /** Repo-relative, forward slashes. */
  file: string;
  line: number;
  rule: Rule;
  /** The offending source text: with the file and rule, the baseline key. */
  text: string;
  message: string;
  /** What an ESLint report about the same mistake would quote; `text` when unset. */
  token?: string;
}

export const WEB = "apps/web";
export const SRC = `${WEB}/src`;
export const TOKENS_FILE = `${WEB}/TOKENS.md`;
/** The system components may name primitives and the aliases shadcn generates. */
export const SYSTEM_DIR = `${SRC}/components/ui/`;
export const REGENERATE = "pnpm --filter @crossy/web tokens";
