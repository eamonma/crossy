// The Solving page's manifest (vectors/settings/solving.json; its README is the format) names
// copy keys for every title, explanation and option the three clients draw. Each client pins its
// own registry to the manifest; this test pins the manifest to the catalog, so a key it names
// exists and ships on every platform that carries the setting or group naming it. It also holds
// the manifest's own shape, so a client test never has to second-guess it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalog, type Platform } from "./catalog";
import { REPO_ROOT } from "./generate";

type Client = "web" | "ios" | "android";
type Default = boolean | string | Readonly<Record<string, unknown>>;

interface Option {
  readonly value: string;
  readonly label: string;
  readonly explanation?: string;
}
interface Setting {
  readonly id: string;
  readonly kind: "switch" | "choice";
  readonly options?: readonly Option[];
  readonly default: Default;
  readonly group: string;
  readonly order: number;
  readonly copy: Readonly<Record<string, string>>;
  readonly platforms: readonly Client[];
}
interface Group {
  readonly id: string;
  readonly title: string;
  readonly demo: string | null;
  readonly footer?: string;
  readonly platforms: readonly Client[];
}
interface Manifest {
  readonly page: { readonly title: string; readonly footer: string };
  readonly groups: readonly Group[];
  readonly settings: readonly Setting[];
}

const CLIENTS: readonly Client[] = ["web", "ios", "android"];
const DEMOS = ["route", "clueHop", "swipePad", "makeRoom"];

const manifest = JSON.parse(
  readFileSync(join(REPO_ROOT, "vectors/settings/solving.json"), "utf8"),
) as Manifest;

const { catalog } = loadCatalog(REPO_ROOT);
const messages = new Map(
  catalog.surfaces
    .filter((s) => s.name === "settings")
    .flatMap((s) => s.messages)
    .map((m) => [m.key, m]),
);

/** Every copy key the manifest names, with the clients that draw it. */
function namedKeys(): { key: string; on: readonly Client[] }[] {
  const keys = [
    { key: manifest.page.title, on: CLIENTS },
    { key: manifest.page.footer, on: CLIENTS },
  ];
  for (const g of manifest.groups) {
    keys.push({ key: g.title, on: g.platforms });
    if (g.footer !== undefined) keys.push({ key: g.footer, on: g.platforms });
  }
  for (const s of manifest.settings) {
    for (const key of Object.values(s.copy))
      keys.push({ key, on: s.platforms });
    for (const o of s.options ?? []) {
      keys.push({ key: o.label, on: s.platforms });
      if (o.explanation !== undefined)
        keys.push({ key: o.explanation, on: s.platforms });
    }
  }
  return keys;
}

/** A default's value on one client: per-platform objects resolve, web's pointer pair included. */
function defaultsOn(s: Setting, client: Client): unknown[] {
  const d = s.default;
  if (typeof d !== "object") return [d];
  const value = d[client];
  if (value !== null && typeof value === "object")
    return Object.values(value as Record<string, unknown>);
  return [value];
}

describe("vectors/settings/solving.json: the manifest's shape", () => {
  it("names unique groups and settings, each setting in a known group its clients carry", () => {
    const groups = manifest.groups.map((g) => g.id);
    expect(new Set(groups).size).toBe(groups.length);
    const ids = manifest.settings.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of manifest.settings) {
      const group = manifest.groups.find((g) => g.id === s.group);
      expect(group, `${s.id}: group ${s.group}`).toBeDefined();
      for (const p of s.platforms)
        expect(group?.platforms, `${s.id} on ${p}`).toContain(p);
    }
  });

  it("orders each group's settings 1, 2, 3, listed in that order", () => {
    for (const g of manifest.groups) {
      const orders = manifest.settings
        .filter((s) => s.group === g.id)
        .map((s) => s.order);
      expect(orders, g.id).toEqual(orders.map((_, i) => i + 1));
    }
    // Groups appear in page order, and the settings list follows them.
    const seen = manifest.settings.map((s) =>
      manifest.groups.findIndex((g) => g.id === s.group),
    );
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it("gives each group a known demo or none, and every group at least one setting", () => {
    for (const g of manifest.groups) {
      if (g.demo !== null) expect(DEMOS).toContain(g.demo);
      expect(
        manifest.settings.some((s) => s.group === g.id),
        g.id,
      ).toBe(true);
    }
  });

  it("types each default by kind on every client that carries the setting", () => {
    for (const s of manifest.settings) {
      if (typeof s.default === "object")
        expect(Object.keys(s.default).sort(), s.id).toEqual(
          [...s.platforms].sort(),
        );
      for (const client of s.platforms)
        for (const value of defaultsOn(s, client)) {
          if (s.kind === "switch") expect(typeof value, s.id).toBe("boolean");
          else
            expect(
              s.options?.map((o) => o.value),
              s.id,
            ).toContain(value);
        }
      if (s.kind === "switch") {
        expect(s.options, s.id).toBeUndefined();
        expect(Object.keys(s.copy).sort(), s.id).toEqual([
          "off",
          "on",
          "title",
        ]);
      } else {
        expect(s.options?.length, s.id).toBeGreaterThanOrEqual(2);
        expect(Object.keys(s.copy), s.id).toEqual(["title"]);
      }
    }
  });
});

describe("vectors/settings/solving.json: every copy key it names", () => {
  it.each(namedKeys())(
    "$key exists in copy/settings.yaml and ships on $on",
    ({ key, on }) => {
      const message = messages.get(key);
      expect(message, key).toBeDefined();
      for (const client of on)
        expect(message?.platforms, `${key} on ${client}`).toContain(
          client as Platform,
        );
    },
  );
});
