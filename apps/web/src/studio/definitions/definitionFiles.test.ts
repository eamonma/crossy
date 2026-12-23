// How the definitions get from @crossy/definitions, where they are one file, to the browser.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { DEFINITION_FILES } from "@crossy/definitions";
import { PACK, unpack } from "@crossy/definitions/pack";
import { describe, expect, it } from "vitest";
import {
  serveDefinitions,
  writeDefinitions,
} from "../../../scripts/definitions";

describe("getting them to the browser", () => {
  it("the build writes each file, compressed, under the address the Studio asks", () => {
    const out = mkdtempSync(join(tmpdir(), "definitions-"));
    try {
      writeDefinitions(out);
      const files = unpack(readFileSync(PACK));
      for (const path of ["index.json", "LICENSES.txt", "o/XY.json"])
        expect(
          gunzipSync(readFileSync(join(out, DEFINITION_FILES, `${path}.gz`))),
        ).toEqual(Buffer.from(files.get(path)!));
    } finally {
      rmSync(out, { recursive: true });
    }
  });

  it("the dev server answers the same, and 404 for a file there is not", async () => {
    const server: Server = createServer((request, response) =>
      serveDefinitions(request, response, () => response.end("the app")),
    );
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const index = await fetch(`${at}${DEFINITION_FILES}/index.json`);
      expect(index.headers.get("content-type")).toContain("application/json");
      expect(await index.json()).toMatchObject({ complete: true });
      const missing = await fetch(`${at}${DEFINITION_FILES}/o/QQ.json`);
      expect(missing.status).toBe(404);
      expect(await (await fetch(`${at}/studio`)).text()).toBe("the app");
    } finally {
      server.close();
    }
  });
});
