// The help opens to people only when it is whole: nothing in it planned, and no words holding a place.
import type { Problem } from "../article";
import { CONTENTS } from "../help";
import type { Help } from "../help";

export function checkOpening(help: Help): readonly Problem[] {
  if (!help.open) return [];
  const planned = Object.keys(help.planned);
  const standIns = help.articles.filter((one) => one.standIn);
  const blocked = (rule: string, slugs: readonly string[], why: string) =>
    slugs.length === 0
      ? []
      : [
          {
            rule,
            where: CONTENTS,
            message: `The help cannot be open: ${slugs.join(", ")} ${why}. Put open: false back until they are written.`,
          },
        ];
  return [
    ...blocked("open-planned", planned, "only planned (help/coverage.yaml)"),
    ...blocked(
      "open-stand-in",
      standIns.map((one) => one.slug),
      "still a stand-in",
    ),
  ];
}
