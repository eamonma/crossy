// The dialog before an account is deleted, against the table every client reads.
import { readFileSync } from "node:fs";
import type { Feature } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { deleteAccountBody } from "./deleteAccountBody";

const { cases } = JSON.parse(
  readFileSync(
    new URL(
      "../../../../../vectors/settings/deleteAccount.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as {
  cases: {
    features: Feature[] | null;
    says: ("identity" | "studio" | "slop" | "games" | "crews" | "rest")[];
  }[];
};

describe("what deleting an account says", () => {
  it.each(cases)("$features: $says", ({ features, says }) => {
    expect(deleteAccountBody(features ?? undefined)).toBe(
      says.map((part) => Copy.settings.account.deleteConfirm[part]).join(" "),
    );
  });

  it("tells whoever has everything of everything that goes, and what stays", () => {
    const body = deleteAccountBody(["studio", "slop", "crews"]);
    for (const gone of ["name", "photo", "game", "crew", "Studio", "Slop"])
      expect(body).toContain(gone);
    expect(body).toContain("those you published stay");
  });
});
