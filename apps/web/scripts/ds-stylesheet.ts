// The design-system check on one stylesheet. It asks of CSS what ESLint and ds-validate.ts ask of a
// component: that a value with a token is the token, and that a shared part is not restyled from outside.
//
// A drawing keeps its own colours and measures. Which stylesheets are drawings, and why, is the `drawings`
// list in TOKENS.md. A drawing is still held on controls, on the type scale and on the names of tokens.
import postcss, { type AtRule, type Declaration, type Rule } from "postcss";
import { NAMED_COLOR } from "./css-colors";
import { focusRing, sharedPart } from "./ds-controls";
import {
  SRC,
  SYSTEM_DIR,
  TOKENS_FILE,
  type Finding,
  type MetaEntry,
  type Report,
  type Rule as RuleName,
} from "./ds-findings";
import { PX_OR_REM, mistakesIn, offScale } from "./ds-names";
import { offTheScale } from "./ds-scales";
import { fullSelectors, targets } from "./ds-selectors";
import type { System } from "./ds-system";

/** The rules that hold a value to its token. A drawing and a system component answer for their own. */
const VALUE_RULES: readonly RuleName[] = [
  "raw-color",
  "primitive-for-role",
  "line-height",
  "font-weight",
  "spacing",
  "radius",
  "z-index",
];
/** The rules that keep a control in its component, which a system component is. */
const CONTROL_RULES: readonly RuleName[] = ["focus-ring", "shared-part"];

export function validateStylesheet(
  file: string,
  source: string,
  system: System,
  metas: readonly MetaEntry[],
): Finding[] {
  const inSystem = file.startsWith(SYSTEM_DIR);
  const isDrawing = file.slice(SRC.length + 1) in system.doc.drawings;
  const off = new Set<RuleName>([
    ...(isDrawing || inSystem ? VALUE_RULES : []),
    ...(inSystem ? CONTROL_RULES : []),
  ]);
  const findings: Finding[] = [];
  const root = postcss.parse(source, { from: file });
  const own = new Set<string>();
  root.walkDecls(/^--/, ({ prop }) => void own.add(prop));

  root.walkDecls((declaration) => {
    const report: Report = (rule, text, message) => {
      if (off.has(rule)) return;
      const line = declaration.source!.start!.line;
      findings.push({ file, line, rule, text, message });
    };
    names(declaration, system, inSystem, own, report);
    type(declaration, system, report);
    offTheScale(declaration, system, report);
    const rule = ruleOf(declaration);
    if (rule === null) return;
    const aimedAt = fullSelectors(rule).flatMap(targets);
    focusRing(declaration, aimedAt, report);
    sharedPart(declaration, aimedAt, metas, report);
  });
  return findings.sort((a, b) => a.line - b.line);
}

/** The style rule a declaration is in, through any at-rule round it. Null in a keyframe or a font face. */
function ruleOf(declaration: Declaration): Rule | null {
  const { parent } = declaration;
  if (parent?.type !== "rule") return null;
  const around = parent.parent as AtRule | undefined;
  return around?.type === "atrule" && /keyframes$/.test(around.name)
    ? null
    : (parent as Rule);
}

// ---- Names and colours

/** A mask's colours are how much shows through, never a colour anybody sees. */
const ALPHA_ONLY = /^(-webkit-)?mask/;
/** The properties a colour can be named in. Elsewhere `tan` or `gold` is somebody's own word. */
const TAKES_A_COLOR =
  /^(color|background(-color|-image)?|border(-\w+)*|outline(-color)?|fill|stroke|box-shadow|text-shadow|filter|(caret|accent|text-decoration|stop)-color|--.+)$/;

function names(
  { prop, value }: Declaration,
  system: System,
  inSystem: boolean,
  own: ReadonlySet<string>,
  report: Report,
): void {
  // An address is not a colour: url(#clip), url(red.png).
  const said = value.replace(/url\([^)]*\)/g, "");
  for (const { rule, text, message } of mistakesIn(said, system, inSystem)) {
    if (rule === "raw-color" && ALPHA_ONLY.test(prop)) continue;
    if (rule === "unknown-token" && own.has(/--[\w-]+/.exec(text)![0]))
      continue;
    report(rule, text, message);
  }
  if (!TAKES_A_COLOR.test(prop)) return;
  for (const [name] of said.matchAll(NAMED_COLOR))
    report(
      "raw-color",
      name,
      `${name} is a raw colour. Pick a role by its job in ${TOKENS_FILE} ("Color roles"), or add a token there.`,
    );
}

// ---- Type

const TEXT_SIZE = /^var\(--text-([\w-]+)\)$/;

function type(declaration: Declaration, system: System, report: Report): void {
  const { prop, value } = declaration;
  const shown = `${prop}: ${value}`;
  if ((prop === "font-size" || prop === "font") && PX_OR_REM.test(value))
    report("type-scale", shown, offScale(system, shown, value));

  const sibling = (name: string) =>
    declaration.parent!.nodes!.find(
      (node): node is Declaration => node.type === "decl" && node.prop === name,
    )?.value;
  const lineOf = (size: string | undefined) => {
    const name = TEXT_SIZE.exec(size ?? "")?.[1];
    return name !== undefined && name in system.doc.type.scale ? name : null;
  };

  if (prop === "font-size") {
    const size = lineOf(value);
    if (size !== null && sibling("line-height") === undefined)
      report(
        "line-height",
        shown,
        `${shown} comes without its line height, so the text takes whatever is round it. Add line-height: var(--text-${size}--line-height), or drop both for the class text-${size} on the element.`,
      );
  }
  if (prop === "line-height" && /^[\d.]/.test(value) && value !== "1") {
    const size = lineOf(sibling("font-size"));
    report(
      "line-height",
      shown,
      size === null
        ? `${shown} is a number of its own. Each type size has its line: var(--text-<size>--line-height), or the class text-<size> on the element (${TOKENS_FILE}, "Type").`
        : `${shown} is beside var(--text-${size}), which has a line of its own. Use var(--text-${size}--line-height), or drop both for the class text-${size} on the element.`,
    );
  }
}
