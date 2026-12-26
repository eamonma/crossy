// The two files that let the apps take crossy.party's links. Apple and Google each fetch one, follow no
// redirect, and must read JSON: with no block of its own a file would fall to the web app's page.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

it.each(["apple-app-site-association", "assetlinks.json"])(
  "nginx serves %s itself, as JSON",
  (name) => {
    const nginx = read("nginx/default.conf.template");
    const at = nginx.indexOf(`location = /.well-known/${name} {`);
    const block = nginx.slice(at, nginx.indexOf("}", at));
    expect(at).toBeGreaterThan(0);
    expect(block).toContain("default_type application/json;");
    expect(block).toContain(`try_files /.well-known/${name} =404;`);
    expect(() => JSON.parse(read(`public/.well-known/${name}`))).not.toThrow();
  },
);
