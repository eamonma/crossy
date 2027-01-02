// What a design-system check says: one finding, and the names of the files it points at. The checks are
// ds-validate.ts (components), ds-stylesheet.ts with ds-scales.ts and ds-controls.ts (stylesheets), and
// ds-names.ts (the names in either).

import type { ComponentMeta } from "../src/components/ui/component-meta";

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
  | "line-height"
  | "font-weight"
  | "spacing"
  | "radius"
  | "z-index"
  | "focus-ring"
  | "shared-part"
  | "drawings"
  | "theme-drift";

/** What is known of a system component: its metadata, and the file that holds it. */
export interface MetaEntry {
  /** The *.meta.ts file, repo-relative. */
  file: string;
  meta: ComponentMeta;
}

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

/** How a check on one declaration says what it found. */
export type Report = (rule: Rule, text: string, message: string) => void;

export const WEB = "apps/web";
export const SRC = `${WEB}/src`;
export const TOKENS_FILE = `${WEB}/TOKENS.md`;
/** The system components may name primitives and the aliases shadcn generates. */
export const SYSTEM_DIR = `${SRC}/components/ui/`;
export const REGENERATE = "pnpm --filter @crossy/web tokens";
