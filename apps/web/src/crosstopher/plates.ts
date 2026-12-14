// His plate sets, as data. Each folder under plates/ is one set: its renders and a manifest.json
// that names them and carries the camera they were rendered with (camera.ts reads it to place his
// eyes). A new crop is a new folder; nothing here or in the rig changes. The format, and how to
// render a set, are in docs/design/crosstopher/web/README.md.
//
// The pictures are imported, so Vite fingerprints them (cached for good), and only the lazy chunk
// that draws him references them: a page without him loads none.
import { framesFor, parseManifest } from "./camera";
import type { Frames, PlateFiles, PlateManifest } from "./camera";

const manifests = import.meta.glob<unknown>("./plates/*/manifest.json", {
  eager: true,
  import: "default",
});
const pictures = import.meta.glob<string>("./plates/*/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

/** A set, ready to draw: its manifest, its eyes' frames and its pictures' URLs. */
export interface PlateSet {
  readonly manifest: PlateManifest;
  readonly frames: Frames;
  readonly urls: { light: PlateFiles; dark: PlateFiles };
}

function resolve(path: string, raw: unknown): PlateSet {
  const manifest = parseManifest(raw);
  const dir = path.slice(0, path.lastIndexOf("/") + 1);
  const urls = (files: PlateFiles): PlateFiles => {
    const out: PlateFiles = {};
    for (const [k, file] of Object.entries(files) as [
      keyof PlateFiles,
      string,
    ][]) {
      const url = pictures[dir + file];
      if (url === undefined)
        throw new Error(`plate set ${manifest.name}: no ${file}`);
      out[k] = url;
    }
    return out;
  };
  return {
    manifest,
    frames: framesFor(manifest),
    urls: {
      light: urls(manifest.files.light),
      dark: urls(manifest.files.dark),
    },
  };
}

const SETS = new Map<string, PlateSet>();
for (const [path, raw] of Object.entries(manifests)) {
  const set = resolve(path, raw);
  SETS.set(set.manifest.name, set);
}

/** A plate set by name (its folder and manifest `name`), or undefined. */
export function plateSet(name: string): PlateSet | undefined {
  return SETS.get(name);
}

export function plateSetNames(): string[] {
  return [...SETS.keys()];
}
