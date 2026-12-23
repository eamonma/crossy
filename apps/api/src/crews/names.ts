// A crew's name (PROTOCOL.md section 12d, "Names"): the display name's rules, but an empty one means
// nobody has named it.
import { canonicalize, validate } from "../identity/display-name";
import type { Refusal } from "./errors";

export function readName(
  raw: string | null | undefined,
): { readonly name: string | null } | Refusal {
  const name = canonicalize(raw ?? "");
  if (name === "") return { name: null };
  const result = validate(name);
  if (result.ok) return { name: result.value };
  // An empty name was answered above.
  return {
    error: result.code === "NAME_TOO_LONG" ? "NAME_TOO_LONG" : "NAME_INVALID",
  };
}
