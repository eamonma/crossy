import { describe, expect, it } from "vitest";
import { NotSet, readConfig } from "./config";

const ENV = {
  DATABASE_URL: "postgresql://maker:pw@db/postgres",
  ANTHROPIC_API_KEY: "key-one",
  SLOP_MODEL: "writer",
  SLOP_MODEL_PRICE: "in=4 out=20 read=0.2 write=5",
  SLOP_SMALL_MODEL: "solver",
  SLOP_SMALL_MODEL_PRICE: "in=1 out=5 read=0.1 write=1.25",
  SLOP_PUZZLE_USD: "1.5",
};
const refusal = (env: Record<string, string | undefined>): string => {
  try {
    readConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(NotSet);
    return (error as Error).message;
  }
  throw new Error("it was taken");
};

describe("the settings", () => {
  it("are read whole, the price of each model with its name", () => {
    expect(readConfig(ENV)).toEqual({
      databaseUrl: ENV.DATABASE_URL,
      port: 8080,
      apiKey: "key-one",
      models: {
        main: {
          name: "writer",
          price: { in: 4, out: 20, read: 0.2, write: 5 },
        },
        small: {
          name: "solver",
          price: { in: 1, out: 5, read: 0.1, write: 1.25 },
        },
      },
      puzzleUsd: 1.5,
    });
    expect(readConfig({ ...ENV, PORT: "9000" }).port).toBe(9000);
  });

  it("have no default: every one that is missing is named at once, and no value is said", () => {
    const said = refusal({ PORT: "8080" });
    for (const name of Object.keys(ENV)) expect(said).toContain(name);
    for (const name of Object.keys(ENV)) {
      const one = refusal({ ...ENV, [name]: " " });
      expect(one).toContain(name);
      expect(one).not.toContain("key-one");
      expect(one).not.toContain("pw");
    }
  });

  it("a price or a limit that is no number is refused by name, and what was typed is not repeated", () => {
    for (const price of [
      "4/20",
      "in=4 out=20 read=0.2",
      "in=4 out=x read=1 write=1",
      "in=-1 out=1 read=1 write=1",
      "in=4 out=20 read=0.2 write=5 more=1",
    ])
      expect(refusal({ ...ENV, SLOP_MODEL_PRICE: price })).toMatch(
        /SLOP_MODEL_PRICE.*in=/,
      );
    for (const usd of ["0", "-1", "lots", "Infinity"])
      expect(refusal({ ...ENV, SLOP_PUZZLE_USD: usd })).toContain(
        "SLOP_PUZZLE_USD",
      );
    expect(refusal({ ...ENV, PORT: "http" })).toContain("PORT");
    expect(refusal({ ...ENV, SLOP_MODEL_PRICE: "s3cret" })).not.toContain(
      "s3cret",
    );
  });
});
