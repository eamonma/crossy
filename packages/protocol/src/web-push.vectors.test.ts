// Runs every case of vectors/web-push (PROTOCOL.md sections 12d and 12h, "In a browser"). The vectors were
// written first and outrank the code (CLAUDE.md). A `then` is exact, so each result is compared whole.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { askNotificationForWeb } from "./asks";
import type { AskToSend } from "./asks";
import { crewNotificationForWeb } from "./crews";
import type { InvitationToSend } from "./crews";
import { isAndroid, isPhone, isWeb, readDevice } from "./device";
import type { WebNotificationSent } from "./web-push";

const folder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../vectors/web-push",
);

interface Case<G> {
  readonly name: string;
  readonly given: G;
  readonly then: WebNotificationSent;
}
const file = JSON.parse(
  readFileSync(resolve(folder, "notification.json"), "utf-8"),
) as {
  site: string;
  invitation: Case<InvitationToSend>[];
  ask: Case<AskToSend>[];
};

it("knows every file of the family", () => {
  expect(readdirSync(folder).sort()).toEqual([
    "README.md",
    "notification.json",
  ]);
});

describe("web-push/notification.json: invitation", () => {
  it("has 7 cases", () => expect(file.invitation).toHaveLength(7));
  for (const { name, given, then } of file.invitation)
    it(name, () =>
      expect(crewNotificationForWeb(given, file.site)).toStrictEqual(then),
    );
});

describe("web-push/notification.json: ask", () => {
  it("has 3 cases", () => expect(file.ask).toHaveLength(3));
  for (const { name, given, then } of file.ask)
    it(name, () =>
      expect(askNotificationForWeb(given, file.site)).toStrictEqual(then),
    );
});

describe("a browser is no phone", () => {
  const browser = readDevice({
    platform: "web",
    token: "https://web.push.apple.com/x",
    keys: {
      p256dh:
        "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
      auth: "BTBZMqHH6r4Tts7J_aSIgg",
    },
  })!;
  const iphone = readDevice({
    token: "ab".repeat(32),
    environment: "sandbox",
  })!;
  const droid = readDevice({ token: "fJq3:x", platform: "android" })!;

  it("is never taken for an Android phone", () => {
    expect([browser, iphone, droid].map(isAndroid)).toEqual([
      false,
      false,
      true,
    ]);
    expect([browser, iphone, droid].map(isWeb)).toEqual([true, false, false]);
    expect([browser, iphone, droid].map(isPhone)).toEqual([false, true, true]);
  });
});
