// `pnpm icons:gen` writes the phones' files from squares.ts. A drawing that is dropped there leaves
// its file behind, which squares.test.ts names.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { files } from "./files";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
for (const [path, text] of files()) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  console.log(path);
}
