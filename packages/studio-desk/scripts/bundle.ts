// Build the file an app loads, from the source in this checkout:
//   pnpm --filter @crossy/studio-desk bundle [where to write it]
// It is one script that leaves `Studio` behind, for a JavaScript engine with no modules.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));

export async function bundle(): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [resolve(here, "../src/bundle.ts")],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "Studio",
    // JavaScriptCore of iOS 17 and V8 of the same year have all of it.
    target: "es2022",
    // Nothing of a page or of node is there, so anything asked of either is an error here.
    platform: "neutral",
    minify: true,
    legalComments: "none",
    logLevel: "warning",
  });
  return outputFiles[0]!.text;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const to = resolve(
    process.argv[2] ?? resolve(here, "../dist/studio-desk.js"),
  );
  const text = await bundle().catch((error: unknown) => {
    // esbuild has said what is wrong and where, and a trace of its own says no more.
    if (error instanceof Error && "errors" in error) process.exit(1);
    throw error;
  });
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, text);
  const kb = (bytes: number): string => `${Math.round(bytes / 1024)} KB`;
  console.log(
    `${to}: ${kb(Buffer.byteLength(text))}, ${kb(gzipSync(text).length)} zipped`,
  );
}
