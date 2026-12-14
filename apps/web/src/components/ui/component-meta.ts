// What an agent reads before using a system component: when not to reach for it, the
// numeric limits it holds, and one canonical example. A `<name>.meta.ts` file sits beside
// each system component file and exports one object per component, each
// `satisfies ComponentMeta`. TOKENS.md ("Components") lists the files;
// component-meta.test.ts holds that list, these files and the components' exports together.

/** A case where the component is the wrong choice, why, and what to use. */
export interface WhenNotToUse {
  /** The situation, concrete enough to recognise at a call site. */
  when: string;
  /** What goes wrong if the component is used there. */
  why: string;
  /** The component or element to use. */
  instead: string;
}

export interface ComponentLimits {
  /** The longest visible label the component is built to hold, in characters. */
  maxLabelChars?: number;
  /** At most `max` instances with `prop` set to `value` in one view. */
  maxPerView?: { prop: string; value: string; max: number };
}

export interface ComponentMeta {
  /** The export this describes; for a compound component, its root. */
  component: string;
  whenNotToUse: WhenNotToUse[];
  limits?: ComponentLimits;
  /** Other names people call it. */
  aliases?: string[];
  /** Raw elements or older components it stands in for. */
  replaces?: string[];
  /** One canonical use, copied from a call site that follows the rules. */
  example: string;
  /** Classes a call site may pass through `className`. Unset means not yet ruled. */
  allowedClasses?: string[];
  /** Inline style properties a call site may set. Unset means not yet ruled. */
  allowedStyles?: string[];
}
