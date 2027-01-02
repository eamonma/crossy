// The measures with a token each: weights, spaces, corners and the page's layers. A number in their place is
// a finding, with the token it is or the two it stands between.
import postcss, { type Declaration } from "postcss";
import type { Report, Rule } from "./ds-findings";
import { lengthPx, type System } from "./ds-system";

interface Scale {
  rule: Rule;
  props: RegExp;
  /** The numbers of a value, as written, with the measure the tokens are compared in. */
  numbers: (value: string) => [written: string, size: number][];
  tokens: (doc: System["doc"]) => Record<string, string>;
  /** What the token's name begins with. */
  prefix: string;
  /** The other way to say it, given the steps that fit. */
  or: (steps: readonly string[]) => string;
}

/** Smaller than any step: an optical nudge, not a space or a corner. */
const NUDGE = 3;
/** Layers inside one box count from 1. From here up a number reaches over the page. */
const PAGE_LAYER = 10;
const WEIGHT_NAMES: Record<string, number> = { normal: 400, bold: 700 };

const lengths = (value: string): [string, number][] =>
  postcss.list
    .space(value)
    .map((part): [string, number] => [
      part,
      lengthPx(part.replace(/^-/, "")) ?? 0,
    ])
    .filter(([, px]) => px > NUDGE);

const classes = (prefix: string, steps: readonly string[]) =>
  steps.map((step) => `${prefix}${step}`).join(" or ");

const SCALES: readonly Scale[] = [
  {
    rule: "font-weight",
    props: /^font-weight$/,
    numbers: (value) => {
      const weight = WEIGHT_NAMES[value] ?? Number(value);
      return Number.isNaN(weight) ? [] : [[value, weight]];
    },
    tokens: (doc) => doc.type.weight,
    prefix: "--font-weight-",
    or: (steps) => `or ${classes("font-", steps)} on the element`,
  },
  {
    rule: "spacing",
    props: /^(padding|margin)(-\w+)*$|^(row-|column-)?gap$/,
    numbers: lengths,
    tokens: (doc) => doc.spacing,
    prefix: "--spacing-",
    or: (steps) => `or a class that ends in ${classes("-", steps)}`,
  },
  {
    rule: "radius",
    props: /^border(-\w+)*-radius$/,
    numbers: lengths,
    tokens: (doc) => doc.radius,
    prefix: "--radius-",
    or: (steps) => `or ${classes("rounded-", steps)} on the element`,
  },
  {
    rule: "z-index",
    props: /^z-index$/,
    numbers: (value) =>
      Math.abs(Number(value)) >= PAGE_LAYER ? [[value, Number(value)]] : [],
    tokens: (doc) => doc.z,
    prefix: "--z-",
    or: () =>
      `or a number under ${PAGE_LAYER} in a box with isolation: isolate`,
  },
];

interface Step {
  name: string;
  token: string;
  /** The measure as the doc writes it, and to compare by. */
  written: string;
  size: number;
}

/** A scale's steps, smallest first. */
const stepsOf = ({ tokens, prefix }: Scale, { doc }: System): Step[] =>
  Object.entries(tokens(doc))
    .map(([name, written]) => ({
      name,
      token: `var(${prefix}${name})`,
      written,
      size: lengthPx(written) ?? Number(written),
    }))
    .sort((a, b) => a.size - b.size);

/** The steps either side of a size that is none of them. */
const beside = (steps: readonly Step[], size: number): Step[] =>
  [
    steps.findLast((step) => step.size < size),
    steps.find((step) => step.size > size),
  ].filter((step) => step !== undefined);

export function offTheScale(
  { prop, value }: Declaration,
  system: System,
  report: Report,
): void {
  const scale = SCALES.find(({ props }) => props.test(prop));
  if (scale === undefined) return;
  const steps = stepsOf(scale, system);
  for (const [written, size] of scale.numbers(value)) {
    const shown = `${prop}: ${written}`;
    const exact = steps.find((step) => step.size === size);
    if (exact !== undefined) {
      const token = written.startsWith("-")
        ? `calc(-1 * ${exact.token})`
        : exact.token;
      report(
        scale.rule,
        shown,
        `${shown} has a token. Use ${token}, ${scale.or([exact.name])}.`,
      );
      continue;
    }
    const nearest = beside(steps, size);
    const tokens = nearest.map((step) => `${step.token} (${step.written})`);
    report(
      scale.rule,
      shown,
      `${shown} is off the scale. The nearest: ${tokens.join(" or ")}, ${scale.or(nearest.map(({ name }) => name))}.`,
    );
  }
}
