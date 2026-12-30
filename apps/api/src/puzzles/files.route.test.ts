// POST /puzzles with a puzzle file (PROTOCOL.md section 12, "Puzzle files"), up to the database: what is
// answered, and that no answer has a solution or a word of the file in it (INV-6). What is stored is
// api.test.ts's, on a real database.
import { readFileSync } from "node:fs";
import { createMiddleware } from "hono/factory";
import { describe, expect, it, vi } from "vitest";
import { PUZZLE_BODY_MAX_BYTES } from "@crossy/protocol";
import type { ApiEnv, AppDeps } from "../context";

const stored = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("../auth/middleware", () => ({
  authMiddleware: () =>
    createMiddleware<ApiEnv>(async (c, next) => {
      c.set("identity", {
        userId: "ada",
        isAnonymous: false,
      } as ApiEnv["Variables"]["identity"]);
      await next();
    }),
}));
vi.mock("./library", () => ({
  addToLibrary: (...asked: unknown[]) => {
    stored.rows.push(asked);
    return Promise.resolve({ ok: true, puzzleId: "p1", added: true });
  },
}));
const { puzzleRoutes } = await import("./routes");

const app = puzzleRoutes({} as AppDeps);
const post = (body: string) =>
  app.request("/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });

interface Case {
  readonly name: string;
  readonly file?: string;
  readonly text?: string;
  readonly document?: unknown;
  readonly expect: {
    readonly error?: string;
    readonly puzzle?: unknown;
    readonly leftOut?: readonly string[];
  };
}
const STATUS: Record<string, number> = {
  VALIDATION: 400,
  FILE_DAMAGED: 400,
  FILE_TOO_BIG: 413,
};

for (const format of ["puz", "ipuz"] as const)
  describe(`POST /puzzles with a ${format} file`, () => {
    const all = JSON.parse(
      readFileSync(
        new URL(
          `../../../../vectors/puzzle-files/${format}.json`,
          import.meta.url,
        ),
        "utf8",
      ),
    ) as Case[];
    for (const one of all)
      it(`INV-6: no answers in the answer: ${one.name}`, async () => {
        stored.rows = [];
        const document = one.file ?? one.text ?? JSON.stringify(one.document);
        const answer = await post(JSON.stringify({ format, document }));
        const said = await answer.text();
        const body = JSON.parse(said) as Record<string, unknown>;
        expect(said).not.toContain('"solution"');
        const { error, puzzle, leftOut } = one.expect;
        if (error !== undefined) {
          expect(answer.status).toBe(STATUS[error] ?? 422);
          expect(body["error"]).toBe(error);
          expect(stored.rows).toEqual([]);
          // Nothing of the file, its title and its clues included.
          expect(said).not.toMatch(/Small Hours|Feline|Canine|CAT|DOG/);
          return;
        }
        expect(answer.status).toBe(201);
        expect(body).toEqual({
          puzzleId: "p1",
          puzzle,
          ...(leftOut!.length > 0 && { leftOut }),
        });
        expect(stored.rows).toMatchObject([
          [undefined, "ada", { format }, { kind: "upload", format }],
        ]);
      });
  });

describe("POST /puzzles with a body over its limit", () => {
  it("is refused before it is read, for every format", async () => {
    const answer = await post(" ".repeat(PUZZLE_BODY_MAX_BYTES + 1));
    expect(answer.status).toBe(413);
    expect(await answer.json()).toMatchObject({ error: "FILE_TOO_BIG" });
  });
});
