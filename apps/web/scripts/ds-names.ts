// The mistakes one string of source can hold: a raw colour, a primitive where a role fits, a name no token
// has, a deprecated one, a size off the type scale. A class list and a CSS value read the same way.
import { RING_BY_HAND } from "./ds-controls";
import { REGENERATE, TOKENS_FILE, type Rule } from "./ds-findings";
import {
  CLASS_START,
  TOKEN_NAMESPACES,
  UTILITY_KINDS,
  lengthPx,
  near,
  parseColor,
  type Oklch,
  type Role,
  type System,
  type Theme,
  type TypeRole,
} from "./ds-system";

/** One mistake in a string, by its place in it. */
export interface Mistake {
  rule: Rule;
  index: number;
  text: string;
  message: string;
}

/** A px or rem length anywhere in a value: what the type-scale rule flags. */
export const PX_OR_REM = /(?<![\w-])\d*\.?\d+(?:px|rem)(?![\w-])/;
const UNKNOWN_VAR = new RegExp(
  `\\(\\s*(--(?:${TOKEN_NAMESPACES.join("|")})-[\\w-]+)`,
  "g",
);
/** text-[...]: an arbitrary text value, size or colour; the content is group 1. */
const ARBITRARY_TEXT = new RegExp(`${CLASS_START}text-\\[([^\\]\\s]+)\\]`, "g");
/** A class that draws a ring on focus, whatever it draws it with. */
const RING_CLASS =
  /(?<![\w-])focus(?:-visible|-within)?:(?:ring|outline|border|shadow)(?:-[^\s"'`]+)?/g;
const COLOR_LITERAL =
  /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|\b(?:rgba?|hsla?|oklch)\([^()]*\)/g;

function roleMatches(system: System, color: Oklch, theme: Theme): Role[][] {
  const roles = [...system.roles.values()];
  const by = (exact: boolean) =>
    roles.filter((role) => {
      const target = role.color[theme];
      return target !== null && near(color, target, exact);
    });
  return [by(true), by(false)];
}

const notes = (roles: Role[]) =>
  roles
    .map((role) => role.note)
    .filter((note) => note !== "")
    .join(" ");

/** The whitespace-delimited token a match sits in, up to the match: its variants. */
function variantsBefore(text: string, index: number): string {
  return /\S*$/.exec(text.slice(0, index))![0];
}

/** The type-scale finding's message: the roles, and the nearest one for a plain length. */
export function offScale(system: System, shown: string, value: string): string {
  const px = lengthPx(value);
  const sized = system.type.filter((role) => role.px !== null);
  let nearest: TypeRole | undefined;
  if (px !== null)
    for (const role of sized)
      if (
        nearest === undefined ||
        Math.abs(role.px! - px) < Math.abs(nearest.px! - px) ||
        // A tie goes up.
        (Math.abs(role.px! - px) === Math.abs(nearest.px! - px) &&
          role.px! > nearest.px!)
      )
        nearest = role;
  const roles = system.type
    .map((role) => `text-${role.name} (${role.size})`)
    .join(", ");
  const near =
    nearest === undefined
      ? "Pick the role by its job."
      : `Nearest: text-${nearest.name}, or var(--text-${nearest.name}) in CSS. ${nearest.note}`;
  return `${shown} is off the type scale (${TOKENS_FILE}, "Type"). The roles: ${roles}. ${near} em is for proportions inside a component.`.trim();
}

/** Every mistake in `text`. The system components may name primitives and deprecated aliases. */
export function mistakesIn(
  text: string,
  system: System,
  inSystem: boolean,
): Mistake[] {
  const { doc, roles, scan } = system;
  const mistakes: Mistake[] = [];
  const add = (rule: Rule, index: number, shown: string, message: string) =>
    mistakes.push({ rule, index, text: shown, message });

  for (const m of text.matchAll(COLOR_LITERAL)) {
    const color = parseColor(m[0]);
    const theme: Theme = /(?:^|:)dark:/.test(variantsBefore(text, m.index))
      ? "dark"
      : "light";
    const where = theme === "dark" ? " in the dark theme" : "";
    const [exact, close] =
      color === null ? [[], []] : roleMatches(system, color, theme);
    const matched = exact!.length > 0 ? exact! : close!;
    const relation =
      exact!.length > 0 ? "equals" : "is within the merge threshold of";
    let message: string;
    if (matched.length === 1) {
      const role = matched[0]!;
      message = `${m[0]} is a raw colour and ${relation} the role "${role.name}"${where}. Use the role: var(--color-${role.name}), or a utility ending in -${role.name}. ${role.note}`;
    } else if (matched.length > 1)
      message = `${m[0]} is a raw colour and ${relation} several roles${where} (${matched.map((role) => role.name).join(", ")}); choose by job. ${notes(matched)}`;
    else
      message = `${m[0]} is a raw colour. No role is within the merge threshold${where}: pick a role by its job in ${TOKENS_FILE}, or add a token there.`;
    add("raw-color", m.index, m[0], message.trim());
  }

  for (const m of text.matchAll(scan.primitive)) {
    const [whole, utility, hue, step] = m;
    const primitive = `${hue}-${step}`;
    const shown =
      utility === undefined
        ? `${text.slice(0, m.index).endsWith("var") ? "var" : ""}(--color-${primitive})`
        : whole;
    if (!system.primitives.has(primitive)) {
      // An undefined var() is the next loop's finding; an undefined class is this one's.
      if (utility !== undefined)
        add(
          "unknown-token",
          m.index,
          whole,
          `${whole} names ${primitive}, a step ${TOKENS_FILE} does not define. Use a defined step or a role, or add the step to the front matter and run \`${REGENERATE}\`.`,
        );
      continue;
    }
    if (inSystem) continue;
    const kinds = utility === undefined ? null : UTILITY_KINDS[utility];
    if (kinds === undefined) continue;
    const dark = /(?:^|:)dark:/.test(variantsBefore(text, m.index));
    const pointing = [...roles.values()].filter(
      (role) =>
        // Nobody draws the focus ring by hand, so a bare var() never wants its role.
        (kinds?.includes(role.kind) ?? role.kind !== "Focus") &&
        role.ref.dark === primitive &&
        (dark || role.ref.light === primitive),
    );
    if (pointing.length !== 1) continue;
    const role = pointing[0]!;
    const instead =
      utility === undefined
        ? `var(--color-${role.name})`
        : `${utility}-${role.name}`;
    add(
      "primitive-for-role",
      m.index,
      shown,
      `${shown} names a primitive the role "${role.name}" points at. Use ${instead}. ${role.note}`.trim(),
    );
  }

  for (const m of text.matchAll(UNKNOWN_VAR)) {
    const name = m[1]!;
    if (system.defined.has(name)) continue;
    if (system.notTokens.some((pattern) => pattern.test(name))) continue;
    const shown = text.slice(0, m.index).endsWith("var")
      ? `var(${name})`
      : name;
    add(
      "unknown-token",
      m.index,
      shown,
      `${shown} is not a token ${TOKENS_FILE} defines. Use a defined token, or add this one to the front matter and run \`${REGENERATE}\`.`,
    );
  }

  for (const m of text.matchAll(ARBITRARY_TEXT)) {
    if (!PX_OR_REM.test(m[1]!)) continue;
    add("type-scale", m.index, m[0], offScale(system, m[0], m[1]!));
  }

  if (inSystem) return mistakes;
  for (const m of text.matchAll(RING_CLASS))
    add("focus-ring", m.index, m[0], RING_BY_HAND);
  const deprecated = (index: number, shown: string, tail: string) =>
    add(
      "deprecated-token",
      index,
      shown,
      `${shown} is a deprecated alias (${TOKENS_FILE}, "Deprecated aliases"). ${tail}`.trim(),
    );
  const colorTail = (target: string, live: (role: string) => string) =>
    roles.has(target)
      ? `Use ${live(target)}. ${roles.get(target)!.note}`
      : `It resolves to the literal ${target}, with no live token behind it: pick a role by its job.`;
  const radiusTail = (target: string, live: (step: string) => string) => {
    const step = /^radius-(.+)$/.exec(target)?.[1];
    return step !== undefined && step in doc.radius
      ? `Use ${live(step)}.`
      : `It resolves to ${target}, with no live step behind it: use a radius step.`;
  };
  for (const m of scan.aliasClass === null
    ? []
    : text.matchAll(scan.aliasClass))
    deprecated(
      m.index,
      m[0],
      colorTail(doc.deprecated.shadcn[m[2]!]!, (role) => `${m[1]}-${role}`),
    );
  for (const m of scan.radiusClass === null
    ? []
    : text.matchAll(scan.radiusClass))
    deprecated(
      m.index,
      m[0],
      radiusTail(doc.deprecated.radius[m[2]!]!, (step) => `${m[1]}-${step}`),
    );
  for (const m of scan.themeClass === null
    ? []
    : text.matchAll(scan.themeClass))
    deprecated(m.index, m[0], `Use ${doc.deprecated.theme[m[1]!]}.`);
  for (const m of scan.aliasVar === null ? [] : text.matchAll(scan.aliasVar)) {
    const name = m[1]!;
    const wrap = text.slice(0, m.index).endsWith("var")
      ? (property: string) => `var(--${property})`
      : (property: string) => `--${property}`;
    const alias = name.replace(/^color-/, "");
    const radius = /^radius-(.+)$/.exec(name)?.[1];
    let tail: string;
    if (name in doc.deprecated.root)
      tail = `Use ${wrap(doc.deprecated.root[name]!)}.`;
    else if (name in doc.deprecated.theme)
      tail = `Use ${wrap(doc.deprecated.theme[name]!)}.`;
    else if (radius !== undefined && radius in doc.deprecated.radius)
      tail = radiusTail(doc.deprecated.radius[radius]!, (step) =>
        wrap(`radius-${step}`),
      );
    else if (alias in doc.deprecated.shadcn) {
      // --color-border is the role; only the bare shadcn --border is the alias.
      if (name !== alias && roles.has(alias)) continue;
      tail = colorTail(doc.deprecated.shadcn[alias]!, (role) =>
        wrap(`color-${role}`),
      );
    } else continue;
    deprecated(m.index, wrap(name), tail);
  }
  for (const m of scan.textClass === null ? [] : text.matchAll(scan.textClass))
    deprecated(m.index, m[0], `Use text-${doc.deprecated.text[m[1]!]}.`);
  for (const m of scan.textVar === null ? [] : text.matchAll(scan.textVar)) {
    const wrap = text.slice(0, m.index).endsWith("var")
      ? (name: string) => `var(--text-${name})`
      : (name: string) => `--text-${name}`;
    deprecated(
      m.index - (text.slice(0, m.index).endsWith("var") ? 3 : 0),
      wrap(m[1]!),
      `Use ${wrap(doc.deprecated.text[m[1]!]!)}.`,
    );
  }
  return mistakes;
}
