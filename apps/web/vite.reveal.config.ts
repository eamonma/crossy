import { mergeConfig } from "vite";
import app from "./vite.config";

// The reveal prototype as a static site (reveal.html, src/demo/reveal/standalone.tsx), for
// showing it where no dev server runs. Relative asset paths so it plays from any folder, no
// public/ files, and its own output folder. The app's build never reads reveal.html.
export default mergeConfig(app, {
  base: "./",
  publicDir: false,
  build: {
    outDir: "dist/reveal",
    emptyOutDir: true,
    rollupOptions: { input: "reveal.html" },
  },
});
