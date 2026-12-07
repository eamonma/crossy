// Writing the outputs, and the drift check that holds the committed outputs to the catalog.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { loadCatalog, type Diagnostic } from "./catalog";
import { spliceRegion } from "./emit/html";
import {
  bindingDiagnostics,
  generate,
  generateRegions,
  OWNED,
} from "./generate";

export interface Drift {
  readonly diagnostics: readonly Diagnostic[];
  /** Committed outputs whose content differs from what the catalog generates. */
  readonly stale: readonly string[];
  /** Outputs the catalog generates that are not committed. */
  readonly missing: readonly string[];
  /** Files in generator-owned directories that the catalog no longer generates. */
  readonly orphans: readonly string[];
}

function ownedFiles(root: string): string[] {
  const out: string[] = [];
  for (const { dir, pattern } of OWNED) {
    const abs = join(root, dir);
    if (!existsSync(abs)) continue;
    for (const f of readdirSync(abs).sort())
      if (pattern.test(f)) out.push(`${dir}/${f}`);
  }
  return out;
}

/** Blocks inside files people own: path to a renderer at the begin marker's indent. */
export type Regions = ReadonlyMap<string, (indent: string) => string[]>;

/** A file with its block regenerated, or null when the file or its markers are missing. */
function spliced(
  root: string,
  path: string,
  render: (indent: string) => string[],
) {
  const abs = join(root, path);
  if (!existsSync(abs)) return null;
  const source = readFileSync(abs, "utf8");
  const next = spliceRegion(source, render);
  return next === null ? null : { abs, source, next };
}

export function writeOutputs(
  root: string,
  outputs: ReadonlyMap<string, string>,
  regions: Regions = new Map(),
): void {
  for (const [path, content] of outputs) {
    const abs = join(root, path);
    mkdirSync(dirname(abs), { recursive: true });
    if (!existsSync(abs) || readFileSync(abs, "utf8") !== content)
      writeFileSync(abs, content);
  }
  for (const path of ownedFiles(root))
    if (!outputs.has(path)) rmSync(join(root, path));
  for (const [path, render] of regions) {
    const file = spliced(root, path, render);
    if (file === null)
      throw new Error(
        `${path}: no copy:begin and copy:end markers to write the generated block between`,
      );
    if (file.next !== file.source) writeFileSync(file.abs, file.next);
  }
}

export function checkDrift(root: string): Drift {
  const loaded = loadCatalog(root);
  const { catalog } = loaded;
  const diagnostics =
    loaded.diagnostics.length > 0
      ? loaded.diagnostics
      : bindingDiagnostics(catalog);
  if (diagnostics.length > 0)
    return { diagnostics, stale: [], missing: [], orphans: [] };
  const outputs = generate(catalog);
  const stale: string[] = [];
  const missing: string[] = [];
  for (const [path, content] of outputs) {
    const abs = join(root, path);
    if (!existsSync(abs)) missing.push(path);
    else if (readFileSync(abs, "utf8") !== content) stale.push(path);
  }
  for (const [path, render] of generateRegions(catalog)) {
    const file = spliced(root, path, render);
    if (file === null) missing.push(path);
    else if (file.next !== file.source) stale.push(path);
  }
  const orphans = ownedFiles(root).filter((p) => !outputs.has(p));
  return { diagnostics, stale, missing, orphans };
}
