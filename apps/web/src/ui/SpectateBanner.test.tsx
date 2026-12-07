// The spectator's bar reads copy/room.yaml. The guest's line is one message split at its two args,
// with a provider button in each gap (richText.ts): the buttons follow the message's order, and the
// rendered text reads as the whole sentence.
import { Copy } from "@crossy/copy/web";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SpectateBanner } from "./SpectateBanner";

function bar(guest: boolean, busy: boolean): string {
  return renderToStaticMarkup(
    <SpectateBanner
      guest={guest}
      onUpgrade={() => {}}
      onSignIn={() => {}}
      onAppleSignIn={() => {}}
      upgrading={!guest && busy}
      signingIn={guest && busy}
    />,
  );
}

/** The text a reader meets, element edges read as spaces. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("the spectator bar (copy/room.yaml)", () => {
  it("a guest reads room.spectator.signIn whole, with both providers as buttons in its gaps", () => {
    const html = bar(true, false);
    expect(text(html)).toBe(
      Copy.room.spectator.signIn({ first: "Discord", second: "Apple" }),
    );
    const buttons = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(
      (m) => m[1],
    );
    expect(buttons).toEqual(["Discord", "Apple"]);
    // The words around the buttons are spans of their own, as before the split.
    expect(html).not.toMatch(/<\/button>[^<\s]/);
  });

  it("a guest on the way to sign in reads room.spectator.signingIn, and the buttons go", () => {
    const html = bar(true, true);
    expect(text(html)).toBe(Copy.room.spectator.signingIn);
    expect(html).not.toContain("<button");
  });

  it("a signed-in spectator reads room.spectator.status and room.spectator.joinIn", () => {
    expect(text(bar(false, false))).toBe(
      `${Copy.room.spectator.status} ${Copy.room.spectator.joinIn}`,
    );
  });

  it("joining reads room.spectator.joining, and the call to join goes", () => {
    expect(text(bar(false, true))).toBe(Copy.room.spectator.joining);
  });
});
