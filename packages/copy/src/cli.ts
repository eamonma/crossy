// `pnpm copy:gen` writes every platform's outputs from copy/*.yaml; `pnpm copy:check` fails when
// the catalog does not lint or a committed output differs from what it generates.
import { loadCatalog, type Diagnostic } from "./catalog";
import { checkDrift, writeOutputs } from "./drift";
import {
  bindingDiagnostics,
  generate,
  generateRegions,
  REPO_ROOT,
} from "./generate";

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
  console.error("usage: cli.ts gen | check");
  process.exit(2);
}
