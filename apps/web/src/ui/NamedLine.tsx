// A sentence about somebody, split at the name wherever a translation puts it (richText.ts). Only the name may ever be
// cut, and only where its line says so: the words that say what the person did are always whole.
import { richParts } from "./richText";

export function NamedLine({
  format,
  name,
  cut = false,
  className,
  quiet,
}: {
  /** The catalog's message. */
  format: (args: { name: string }) => string;
  name: string;
  /** The name gives way where there is no room for all of it. */
  cut?: boolean;
  className: string;
  /** Classes for the words, where they are quieter than the name. */
  quiet?: string;
}) {
  return (
    <span
      className={`flex items-baseline whitespace-pre ${cut ? "min-w-0" : "shrink-0"} ${className}`}
    >
      {richParts(format, ["name"]).map((part, i) =>
        "arg" in part ? (
          <span key="name" className={cut ? "min-w-0 truncate" : "shrink-0"}>
            {name}
          </span>
        ) : (
          <span key={i} className={`shrink-0 ${quiet ?? ""}`}>
            {part.text}
          </span>
        ),
      )}
    </span>
  );
}
