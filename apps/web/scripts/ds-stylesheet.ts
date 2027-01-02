import { TOKENS_FILE, type Finding } from "./ds-findings";
import { PX_OR_REM, offScale } from "./ds-names";
import type { System } from "./ds-system";

/** A stylesheet: only the type rules read it. Comments are blanked, keeping offsets. */
export function validateStylesheet(
  file: string,
  source: string,
  system: System,
): Finding[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (c) =>
    c.replace(/[^\n]/g, " "),
  );
  const lineAt = (index: number) => text.slice(0, index).split("\n").length;
  const findings: Finding[] = [];
  for (const m of text.matchAll(/font-size\s*:\s*([^;}]*)/g)) {
    const value = m[1]!.trim();
    if (!PX_OR_REM.test(value)) continue;
    const shown = `font-size: ${value}`;
    findings.push({
      file,
      line: lineAt(m.index),
      rule: "type-scale",
      text: shown,
      message: offScale(system, shown, value),
    });
  }
  for (const m of system.scan.textVar === null
    ? []
    : text.matchAll(system.scan.textVar)) {
    const step = m[1]!;
    const role = system.doc.deprecated.text[step]!;
    const shown = `var(--text-${step})`;
    findings.push({
      file,
      line: lineAt(m.index),
      rule: "deprecated-token",
      text: shown,
      message: `${shown} is a deprecated alias (${TOKENS_FILE}, "Deprecated aliases"). Use var(--text-${role}).`,
    });
  }
  return findings.sort((a, b) => a.line - b.line);
}
