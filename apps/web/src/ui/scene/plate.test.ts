// The signed-out pages' Scene shell (docs/design/crosstopher/web/scene/README.md): which plate each
// page shows, how much of a phone it takes, and the files behind it. The files are checked against
// public/scene/manifest.json, which post.py writes beside the renders, so a re-render that drops or
// renames a size fails here before a page asks for an image that is not there.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { framesFor, parseManifest } from "../../crosstopher/camera";
import {
  FINE_POINTER_QUERY,
  PLATE_TOP,
  PLATE_WIDTHS,
  SCENE_PAGES,
  SPLIT_QUERY,
  STACK_QUERY,
  plateSources,
  liveSetFor,
  sceneFor,
} from "./plate";

const publicDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../public",
);

/** The eyes=0 plate sets, in the live component's own folder. */
const platesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../crosstopher/plates",
);

interface Manifest {
  crops: Record<
    string,
    {
      size: { w: number; h: number };
      camera: Record<string, number>;
      stills: Record<string, { file: string; w: number; h: number }[]>;
    }
  >;
  themeColor: Record<string, string>;
}

/** apps/web/src/crosstopher's plate-set manifest, the fields this set uses. */
interface PlateSet {
  name: string;
  size: [number, number];
  camera: { lens: number; frame: number } & Record<string, number>;
  files: Record<string, Record<string, string>>;
}

const manifest = JSON.parse(
  readFileSync(join(publicDir, "scene/manifest.json"), "utf8"),
) as Manifest;

describe("sceneFor: the shell each signed-out page wears", () => {
  it("lights the gold beside him on every page a person can act on", () => {
    for (const page of ["landing", "invite", "confirm"] as const) {
      expect(sceneFor(page).plate).toBe("on");
    }
  });

  it("puts no cell beside him where a room won't open", () => {
    expect(sceneFor("wontOpen").plate).toBe("gone");
  });

  it("gives a phone's top less of the screen where the page has more to do", () => {
    expect(sceneFor("landing").band).toBe("full");
    expect(sceneFor("invite").band).toBe("mid");
    expect(sceneFor("confirm").band).toBe("brief");
    expect(sceneFor("wontOpen").band).toBe("brief");
  });

  it("covers every page the shell serves", () => {
    expect([...SCENE_PAGES].sort()).toEqual(
      ["confirm", "invite", "landing", "wontOpen"].sort(),
    );
  });
});

describe("liveSetFor: where his eyes go live over the plate", () => {
  const desk = { split: true, finePointer: true, reduce: false };

  it("draws the tall set beside the page and the wide one across a narrow window", () => {
    expect(liveSetFor("landing", desk)).toBe("scene-tall");
    expect(liveSetFor("landing", { ...desk, split: false })).toBe("scene-wide");
  });

  it("goes live on every page with the gold beside him", () => {
    for (const page of SCENE_PAGES) {
      if (sceneFor(page).plate === "on")
        expect(liveSetFor(page, desk), page).not.toBeNull();
    }
  });

  it("keeps the still where a room won't open: no cell, no live eyes", () => {
    expect(liveSetFor("wontOpen", desk)).toBeNull();
  });

  it("keeps the still on touch, where there is no pointer to follow", () => {
    expect(liveSetFor("landing", { ...desk, finePointer: false })).toBeNull();
    expect(
      liveSetFor("invite", { split: false, finePointer: false, reduce: false }),
    ).toBeNull();
  });

  it("keeps the still under Reduce Motion, where he would follow nothing and never blink", () => {
    expect(liveSetFor("landing", { ...desk, reduce: true })).toBeNull();
  });

  it("names only sets the component holds", () => {
    for (const split of [true, false]) {
      const name = liveSetFor("landing", { ...desk, split })!;
      expect(existsSync(join(platesDir, name, "manifest.json")), name).toBe(
        true,
      );
    }
  });

  it("asks for a mouse or trackpad, not a finger", () => {
    expect(FINE_POINTER_QUERY).toBe("(hover: hover) and (pointer: fine)");
  });
});

describe("plateSources: the stills behind the shell", () => {
  it("serves the tall crop beside the type and the wide one over it", () => {
    const s = plateSources("light", "on");
    expect(s.tall.split(", ")).toHaveLength(PLATE_WIDTHS.tall.length);
    expect(s.wide.split(", ")).toHaveLength(PLATE_WIDTHS.wide.length);
    expect(s.tall).toContain("/scene/tall-light-on-2000.webp 2000w");
    expect(s.wide).toContain("/scene/wide-light-on-1536.webp 1536w");
    expect(s.src).toBe("/scene/wide-light-on-1024.webp");
  });

  it("follows the theme and the plate", () => {
    expect(plateSources("dark", "gone").tall).toContain(
      "/scene/tall-dark-gone-1000.webp 1000w",
    );
  });

  it("names only files the render set holds", () => {
    for (const theme of ["light", "dark"] as const) {
      for (const state of ["on", "gone"] as const) {
        const s = plateSources(theme, state);
        const urls = [s.src, ...`${s.tall}, ${s.wide}`.split(", ")].map(
          (entry) => entry.split(" ")[0]!,
        );
        for (const url of urls) {
          expect(existsSync(join(publicDir, url)), url).toBe(true);
        }
        for (const crop of ["tall", "wide"] as const) {
          const listed = manifest.crops[crop]!.stills[`${theme}-${state}`]!;
          expect(listed.map((f) => f.w)).toEqual([...PLATE_WIDTHS[crop]]);
        }
      }
    }
  });

  it("keeps the eyes=0 plate sets the live component draws over, in its format", () => {
    for (const crop of ["tall", "wide"] as const) {
      const name = `scene-${crop}`;
      const folder = join(platesDir, name);
      const raw: unknown = JSON.parse(
        readFileSync(join(folder, "manifest.json"), "utf8"),
      );
      // The component's own reader accepts it.
      expect(() => parseManifest(raw)).not.toThrow();
      const set = raw as PlateSet;
      expect(set.name).toBe(name);
      expect(set.size).toEqual([
        manifest.crops[crop]!.size.w,
        manifest.crops[crop]!.size.h,
      ]);
      // The camera the stills were rendered with, so his drawn eyes land on the baked ones.
      expect(set.camera).toEqual(manifest.crops[crop]!.camera);
      expect(set.camera.lens).toBeGreaterThan(0);
      expect(set.camera.frame).toBeGreaterThan(0);
      for (const theme of ["light", "dark"] as const) {
        const files = set.files[theme]!;
        expect(files.plate).toBeDefined();
        expect(files.gone).toBeDefined();
        for (const f of Object.values(files)) {
          expect(existsSync(join(folder, f)), f).toBe(true);
        }
      }
    }
  });
});

describe("the plate sets' cameras", () => {
  // Where each eye's centre sits in the eyes-on stills (watching), read off the renders in plate
  // pixels. The component's projection of the set's camera must land its drawn eyes there.
  const BAKED = {
    "scene-tall": { L: [550, 1130], R: [1075, 1075], w: 2000, h: 2500 },
    "scene-wide": { L: [464, 710], R: [826, 672], w: 2048, h: 1600 },
  } as const;

  for (const [name, baked] of Object.entries(BAKED)) {
    it(`${name}: the drawn eyes land on the rendered ones, within 2% of the plate`, () => {
      const m = parseManifest(
        JSON.parse(
          readFileSync(join(platesDir, name, "manifest.json"), "utf8"),
        ),
      );
      const frames = framesFor(m);
      for (const side of ["L", "R"] as const) {
        const [x, y] = frames[side].o;
        expect(Math.abs(x * baked.w - baked[side][0])).toBeLessThan(
          baked.w * 0.02,
        );
        expect(Math.abs(y * baked.h - baked[side][1])).toBeLessThan(
          baked.h * 0.02,
        );
      }
    });
  }
});

describe("the plate's top edge", () => {
  it("is the colour the render set measured, per theme", () => {
    expect(PLATE_TOP.light).toBe(manifest.themeColor["light"]);
    expect(PLATE_TOP.dark).toBe(manifest.themeColor["dark"]);
  });
});

describe("the split", () => {
  it("is a landscape window from 1024px, and the stack is everything else", () => {
    expect(SPLIT_QUERY).toBe("(min-width: 64rem) and (min-aspect-ratio: 5/4)");
    expect(STACK_QUERY).toBe(`not all and ${SPLIT_QUERY}`);
  });
});
