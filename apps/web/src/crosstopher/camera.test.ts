// Where his eyes land on each plate set. The stub and tile numbers below are what the prototype's
// camera produced, and the prototype's drawn `watching` was checked against the rendered one (the
// rig-versus-render sheet), so a port that matches them lands on the render. Every manifest in
// plates/ is also checked for shape and for the files it names, so a new set dropped in by a
// render either loads or fails here.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FLAT, framesFor, parseManifest } from "./camera";
import type { Frames, PlateManifest } from "./camera";

const platesDir = fileURLToPath(new URL("./plates/", import.meta.url));
const sets = readdirSync(platesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
const manifest = (name: string): PlateManifest =>
  parseManifest(
    JSON.parse(readFileSync(`${platesDir}${name}/manifest.json`, "utf8")),
  );

const PROTOTYPE = {
  stub: {
    L: {
      o: [0.22616526380228988, 0.44606505780585465],
      ex: [0.32038620337059714, -0.05198450261391513],
      ez: [-0.010351033740294557, -0.3937148544875574],
    },
    R: {
      o: [0.4003653638302632, 0.41780009052580797],
      ex: [0.32744806878924254, -0.053130330859487984],
      ez: [-0.018273121300898254, -0.3967157092877882],
    },
    centre: [0.31279153108295205, 0.432009448136932],
    span: 0.426,
  },
  tile: {
    L: {
      o: [0.30903644533200203, 0.42927275753037114],
      ex: [0.7072724246962888, 0],
      ez: [0, -0.7072724246962891],
    },
    R: {
      o: [0.6909635546679981, 0.42927275753037114],
      ex: [0.7072724246962886, 0],
      ez: [0, -0.7072724246962891],
    },
    centre: [0.5, 0.42927275753037114],
    span: 0.846,
  },
  flat: {
    L: {
      o: [0.2954545454545454, 0.42424242424242425],
      ex: [0.7575757575757576, 0],
      ez: [0, -0.7575757575757576],
    },
    R: {
      o: [0.7045454545454546, 0.42424242424242425],
      ex: [0.7575757575757576, 0],
      ez: [0, -0.7575757575757576],
    },
    centre: [0.5, 0.42424242424242425],
    span: 1,
  },
} as const;

type Want = {
  readonly [S in "L" | "R"]: {
    readonly [K in "o" | "ex" | "ez"]: readonly number[];
  };
} & { readonly centre: readonly number[] };

function expectFrames(got: Frames, want: Want): void {
  for (const side of ["L", "R"] as const) {
    for (const k of ["o", "ex", "ez"] as const) {
      got[side][k].forEach((v, i) =>
        expect(v).toBeCloseTo(want[side][k][i]!, 10),
      );
    }
  }
  got.centre.forEach((v, i) => expect(v).toBeCloseTo(want.centre[i]!, 10));
}

describe("the scene's camera places his eyes, from each set's manifest", () => {
  it("the stub: each eye's origin and axes on the plate, as rendered", () => {
    const f = framesFor(manifest("stub"));
    expectFrames(f, PROTOTYPE.stub);
    // his face's width on the plate, projected (the prototype set it by eye)
    expect(f.span).toBeGreaterThan(PROTOTYPE.stub.span * 0.95);
    expect(f.span).toBeLessThan(PROTOTYPE.stub.span * 1.1);
  });

  it("the tile: square on, and symmetric about its middle", () => {
    const f = framesFor(manifest("tile"));
    expectFrames(f, PROTOTYPE.tile);
    expect(f.L.o[0] + f.R.o[0]).toBeCloseTo(1, 12);
    expect(f.span).toBeGreaterThan(PROTOTYPE.tile.span * 0.95);
    expect(f.span).toBeLessThan(PROTOTYPE.tile.span * 1.15);
  });

  it("a flat face: no camera, his face filling the box", () => {
    expectFrames(FLAT, PROTOTYPE.flat);
    expect(FLAT.span).toBe(1);
  });

  it("a set's camera aim and roll move his eyes as scene.py's would", () => {
    const base = manifest("tile");
    const at = framesFor(base);
    // aiming the camera right of him moves him left on the plate, and aiming up moves him down
    const right = framesFor({
      ...base,
      camera: { ...base.camera, aim_x: 0.2, aim_z: 0.1 },
    });
    expect(right.centre[0]).toBeLessThan(at.centre[0]);
    expect(right.centre[1]).toBeGreaterThan(at.centre[1]);
    // a quarter turn of the camera about its view turns his eye line upright
    const turned = framesFor({
      ...base,
      camera: { ...base.camera, cam_roll: 90 },
    });
    expect(Math.abs(turned.R.ex[0])).toBeLessThan(1e-9);
    expect(Math.abs(turned.R.ex[1])).toBeGreaterThan(0.5);
    // the sensor fits horizontally (scene.py): `frame` is the view's width whatever the plate's
    // shape, so across the plate his eyes sit at the same fractions
    const wide = framesFor({ ...base, size: [768, 384] });
    expect(wide.centre[0]).toBeCloseTo(at.centre[0], 10);
    expect(wide.L.ex[0]).toBeCloseTo(at.L.ex[0], 10);
  });
});

describe("every plate set in plates/ is well formed", () => {
  it("there are the sets this build ships", () => {
    expect(sets).toEqual(expect.arrayContaining(["stub", "tile"]));
  });

  for (const name of sets) {
    it(`${name}: its manifest parses, names itself, and every file it names is there`, () => {
      const m = manifest(name);
      expect(m.name).toBe(name);
      for (const theme of ["light", "dark"] as const) {
        const files = m.files[theme];
        expect(files.plate ?? files.him, `${name} ${theme}`).toBeDefined();
        for (const file of Object.values(files)) {
          expect(existsSync(`${platesDir}${name}/${file}`), file).toBe(true);
        }
      }
    });
  }

  it("a manifest missing its camera, or with a malformed one, is refused", () => {
    const good = JSON.parse(
      readFileSync(`${platesDir}stub/manifest.json`, "utf8"),
    );
    expect(() => parseManifest({ ...good, camera: undefined })).toThrow();
    expect(() =>
      parseManifest({ ...good, camera: { ...good.camera, lens: "85" } }),
    ).toThrow();
    expect(() => parseManifest({ ...good, size: [1152] })).toThrow();
  });
});
