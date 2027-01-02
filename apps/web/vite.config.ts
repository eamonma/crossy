import { existsSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";
import { definitions } from "./scripts/definitions";
import { linkPages } from "./scripts/linkPages";

// The copy catalog's pseudo-locale (docs/design/copy-catalog.md §6): with CROSSY_COPY_PSEUDO=1
// (`pnpm dev:pseudo`), the web app reads the accented, lengthened table that
// `pnpm copy:gen --pseudo` writes in place of @crossy/copy/web and @crossy/copy/studio, so text
// that is not from the catalog and text that truncates show up before any translation exists.
// Never in a build or test.
const pseudoTable = (table: "web" | "studio"): string =>
  fileURLToPath(
    new URL(
      `../../packages/copy/generated/pseudo/${table}.ts`,
      import.meta.url,
    ),
  );
const pseudo = process.env.CROSSY_COPY_PSEUDO === "1";
if (pseudo && !existsSync(pseudoTable("studio")))
  throw new Error(
    "No pseudo-locale table: run `pnpm copy:gen --pseudo` first.",
  );

// Vitest config is folded into the Vite config so the client has one source of truth.
// Tailwind v4 runs as a Vite plugin (no PostCSS config, no content globs: it scans the
// source itself). The navigation and store suites are pure and run under node, so no
// jsdom/happy-dom dependency is pulled in; the .tsx suites render static markup through
// react-dom/server, which is node-clean too. The `@` alias mirrors tsconfig's paths
// entry; shadcn/ui's generated components import through it.
export default defineConfig({
  plugins: [react(), tailwindcss(), definitions(), linkPages()],
  resolve: {
    alias: [
      {
        find: "@",
        replacement: fileURLToPath(new URL("./src", import.meta.url)),
      },
      ...(pseudo
        ? [
            { find: /^@crossy\/copy\/web$/, replacement: pseudoTable("web") },
            {
              find: /^@crossy\/copy\/studio$/,
              replacement: pseudoTable("studio"),
            },
          ]
        : []),
    ],
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // CI runs other packages' heavy tests beside these, and a test that takes 2 seconds alone has
    // passed 5 there. A test that fails still fails at once; only a stuck one takes this long. It is longer
    // than a wait gives up after (packages/waits), so a wait that fails says what it was for.
    testTimeout: 30_000,
  },
});
