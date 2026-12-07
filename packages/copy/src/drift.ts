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
import { bindingDiagnostics, generate, OWNED } from "./generate";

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

export function writeOutputs(
  root: string,
  outputs: ReadonlyMap<string, string>,
): void {
  for (const [path, content] of outputs) {
    const abs = join(root, path);
    mkdirSync(dirname(abs), { recursive: true });
    if (!existsSync(abs) || readFileSync(abs, "utf8") !== content)
      writeFileSync(abs, content);
  }
  for (const path of ownedFiles(root))
    if (!outputs.has(path)) rmSync(join(root, path));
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
  const orphans = ownedFiles(root).filter((p) => !outputs.has(p));
  return { diagnostics, stale, missing, orphans };
}
