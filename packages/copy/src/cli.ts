// `pnpm copy:gen` writes every platform's outputs from copy/*.yaml; `pnpm copy:check` fails when
// the catalog does not lint or a committed output differs from what it generates.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadCatalog, type Diagnostic } from "./catalog";
import { checkDrift, writeOutputs } from "./drift";
import {
  bindingDiagnostics,
  generate,
  generateRegions,
  REPO_ROOT,
} from "./generate";
import { PSEUDO_TABLES, pseudoPath, pseudoTable } from "./pseudo";

function print(diagnostics: readonly Diagnostic[]): void {
  for (const d of diagnostics) {
    console.error(
      `${d.file}${d.key ? ` ${d.key}` : ""}: ${d.rule}: ${d.message}`,
    );
  }
}

const command = process.argv[2];
if (command === "gen") {
  const loaded = loadCatalog(REPO_ROOT);
  const { catalog } = loaded;
  const diagnostics =
    loaded.diagnostics.length > 0
      ? loaded.diagnostics
      : bindingDiagnostics(catalog);
  if (diagnostics.length > 0) {
    print(diagnostics);
    process.exit(1);
  }
  if (process.argv.includes("--pseudo")) {
    // A developer tool, not an output: gitignored, never drift-checked, never shipped.
    for (const table of PSEUDO_TABLES) {
      const path = join(REPO_ROOT, pseudoPath(table));
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, pseudoTable(catalog, table));
      console.log(
        `copy: pseudo-locale ${table} table written to ${pseudoPath(table)}`,
      );
    }
    process.exit(0);
  }
  const outputs = generate(catalog);
  writeOutputs(REPO_ROOT, outputs, generateRegions(catalog));
  const keys = catalog.surfaces.reduce((n, s) => n + s.messages.length, 0);
  console.log(
    `copy: ${keys} keys in ${catalog.surfaces.length} surfaces, ${outputs.size} files`,
  );
} else if (command === "check") {
  const drift = checkDrift(REPO_ROOT);
  print(drift.diagnostics);
  for (const p of drift.stale) console.error(`${p}: differs from the catalog`);
  for (const p of drift.missing) console.error(`${p}: not generated`);
  for (const p of drift.orphans)
    console.error(`${p}: no longer in the catalog`);
  const failed =
    drift.diagnostics.length +
    drift.stale.length +
    drift.missing.length +
    drift.orphans.length;
  if (failed > 0) {
    console.error(
      "copy: out of date. Fix the catalog, then run `pnpm copy:gen`.",
    );
    process.exit(1);
  }
  console.log("copy: every committed output matches the catalog");
} else {
  console.error("usage: cli.ts gen [--pseudo] | check");
  process.exit(2);
}
