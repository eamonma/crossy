// The Digital Asset Links file, which lets crossy.party's and the invite host's links open the Android app.
// Google fetches it as Apple fetches the AASA: the exact public path, no auth, no redirect,
// Content-Type application/json. One list of signing fingerprints stands behind every host, so the web's
// static copy is held equal to what the API serves.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createFakeAuthProvider } from "@crossy/auth";
import { buildApp } from "../app";
import type { Db } from "../db/client";
import {
  ANDROID_CERT_FINGERPRINTS,
  ANDROID_PACKAGE,
  ASSET_LINKS_PATH,
  assetLinks,
} from "./android";

// No database read; any touch is a test failure, not a hang.
const dbStub = new Proxy(
  {},
  {
    get(_target, prop) {
      throw new Error(`asset links suite touched the db (${String(prop)})`);
    },
  },
) as Db;

const FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");

async function makeApp() {
  return buildApp({
    db: dbStub,
    authPort: await createFakeAuthProvider(),
    sessionWsBase: "wss://session.crossy.test",
    inviteHost: "crossy.ing",
    webOrigin: "https://crossy.party",
  });
}

describe("the asset links file", () => {
  it("names the app and its keys, and lets it open links and nothing else", () => {
    expect(assetLinks([FINGERPRINT])).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "party.crossy.app",
          sha256_cert_fingerprints: [FINGERPRINT],
        },
      },
    ]);
  });

  it("is a valid file that claims nothing while no key is known", () => {
    expect(assetLinks([])).toEqual([]);
  });

  it("holds only whole SHA-256 fingerprints, as Google writes them", () => {
    for (const fingerprint of ANDROID_CERT_FINGERPRINTS)
      expect(fingerprint).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });

  it("is about the app the Android build makes", () => {
    const gradle = readFileSync(
      new URL("../../../android/app/build.gradle.kts", import.meta.url),
      "utf8",
    );
    expect(gradle).toContain(`applicationId = "${ANDROID_PACKAGE}"`);
  });

  it.each(["https://crossy.ing", "http://localhost"])(
    "is served from %s with no sign-in, as JSON",
    async (host) => {
      const res = await (await makeApp()).request(`${host}${ASSET_LINKS_PATH}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/json");
      expect(await res.json()).toEqual(assetLinks(ANDROID_CERT_FINGERPRINTS));
    },
  );

  it("reads the same on crossy.party, whose copy is a static file of the web app", () => {
    // When this fails, paste the expected value into the file: `pnpm prettier --write` lays it out.
    const file = readFileSync(
      new URL(
        "../../../web/public/.well-known/assetlinks.json",
        import.meta.url,
      ),
      "utf8",
    );
    expect(JSON.parse(file)).toEqual(assetLinks(ANDROID_CERT_FINGERPRINTS));
  });
});
