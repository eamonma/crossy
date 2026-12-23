// What the maker is told by its environment. Nothing here has a default but the port: a puzzle's level is
// measured against how one model writes (design/slop/ARCHITECTURE.md section 1), so a model nobody chose is
// a fault and not a convenience.

/** US dollars for a million tokens: read in, written out, read from the cache and written to it. */
export interface Price {
  readonly in: number;
  readonly out: number;
  readonly read: number;
  readonly write: number;
}
export interface ModelSetting {
  readonly name: string;
  readonly price: Price;
}
export interface Config {
  readonly databaseUrl: string;
  readonly port: number;
  readonly apiKey: string;
  readonly models: Readonly<Record<"main" | "small", ModelSetting>>;
  /** The most one puzzle may use of the model. */
  readonly puzzleUsd: number;
}

/** The maker cannot start. The message names settings and never repeats a value. */
export class NotSet extends Error {
  override readonly name = "NotSet";
}

const PARTS = ["in", "out", "read", "write"] as const;
const PRICE_FORM = PARTS.map((part) => `${part}=<number>`).join(" ");

function priceIn(text: string): Price | null {
  const said = text.split(/\s+/).map((part) => part.split("="));
  const price = Object.fromEntries(
    said.map(([name, n]) => [name, n === undefined || n === "" ? NaN : +n]),
  ) as unknown as Price;
  const isWhole =
    said.length === PARTS.length &&
    PARTS.every((part) => Number.isFinite(price[part]) && price[part] >= 0);
  return isWhole ? price : null;
}

export function readConfig(
  env: Readonly<Record<string, string | undefined>>,
): Config {
  const wrong: string[] = [];
  /** `read` gives null for a value that will not do, and `form` says what would. */
  const setting = <T>(
    name: string,
    form: string,
    read: (text: string) => T | null,
  ): T => {
    const text = env[name]?.trim() ?? "";
    const value = text === "" ? null : read(text);
    if (value === null)
      wrong.push(
        `${name} ${text === "" ? "is not set" : "will not do"}: ${form}`,
      );
    // Never used when it is null: there is something wrong, and nothing is returned.
    return value as T;
  };
  const text = (value: string): string => value;
  const model = (name: string, what: string): ModelSetting => ({
    name: setting(name, `the exact name of ${what}`, text),
    price: setting(
      `${name}_PRICE`,
      `${PRICE_FORM}, in US dollars for a million tokens`,
      priceIn,
    ),
  });

  const config: Config = {
    databaseUrl: setting("DATABASE_URL", "the crossy_slop role's", text),
    port:
      env["PORT"] === undefined
        ? 8080
        : setting("PORT", "a port", (value) =>
            /^\d{1,5}$/.test(value) ? Number(value) : null,
          ),
    apiKey: setting("ANTHROPIC_API_KEY", "the model's key", text),
    models: {
      main: model("SLOP_MODEL", "the model that writes and checks"),
      small: model("SLOP_SMALL_MODEL", "the model that measures"),
    },
    puzzleUsd: setting(
      "SLOP_PUZZLE_USD",
      "the most one puzzle may use of the model, in US dollars",
      (value) => (Number.isFinite(+value) && +value > 0 ? +value : null),
    ),
  };
  if (wrong.length > 0)
    throw new NotSet(`the maker cannot start\n  ${wrong.join("\n  ")}`);
  return config;
}
