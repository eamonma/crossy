// The groups the articles stand in, and each article's word in the crossword on the first page.
import { fileOf } from "../article";
import type { Problem } from "../article";
import { CONTENTS } from "../help";
import type { Help } from "../help";

export function checkContents(help: Help): readonly Problem[] {
  const ids = help.groups.map((group) => group.id);
  const lost = help.articles
    .filter((one) => !ids.includes(one.group))
    .map((one) => ({
      rule: "group-missing",
      where: `${fileOf(one.slug)}:1`,
      message: `There is no group ${one.group}. The groups are ${ids.join(", ")} (${CONTENTS}).`,
    }));
  const leads = help.groups
    .filter(({ id, lead }) => {
      const led = help.articles.find((one) => one.slug === lead);
      return led === undefined ? !(lead in help.planned) : led.group !== id;
    })
    .map(({ id, lead }) => ({
      rule: "group-lead",
      where: CONTENTS,
      message: `${lead} leads the group ${id} and belongs to another.`,
    }));
  const twice = help.articles
    .filter((one, i) =>
      help.articles.slice(0, i).some((other) => other.entry === one.entry),
    )
    .map((one) => ({
      rule: "entry-twice",
      where: `${fileOf(one.slug)}:1`,
      message: `${one.entry} is another article's word in the crossword. Give this one its own.`,
    }));
  return [...lost, ...leads, ...twice];
}
