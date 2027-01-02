// Every surface of the catalogue has an article, a plan for one, or a reason for none.
import { fileOf } from "../article";
import type { Article, Problem } from "../article";
import { COVERAGE } from "../help";
import type { Help } from "../help";

/** A reason is a sentence about the surface, and a promise is not one. */
const PROMISE = /\b(later|yet|soon|todo|tbd|for now)\b/i;
const isReason = (reason: unknown): boolean =>
  typeof reason === "string" &&
  reason.trim().split(/\s+/).length >= 4 &&
  reason.trim().endsWith(".") &&
  !PROMISE.test(reason);

export function checkCoverage(help: Help): readonly Problem[] {
  const problems: Problem[] = [];
  const report = (rule: string, message: string) =>
    problems.push({ rule, where: COVERAGE, message });
  const written = new Map(help.articles.map((one) => [one.slug, one]));

  for (const surface of help.surfaces)
    if (!(surface.name in help.coverage))
      report(
        "surface-uncovered",
        `${surface.file} has no line here. Name the article that covers what it says, as ${surface.name}: [an-article], add a planned one, or give a reason as ${surface.name}: { none: … }.`,
      );

  for (const slug of Object.keys(help.planned))
    if (written.has(slug))
      report(
        "planned-written",
        `${slug} is written (${fileOf(slug)}), so take it out of planned.`,
      );

  for (const [name, covered] of Object.entries(help.coverage)) {
    const surface = help.surfaces.find((one) => one.name === name);
    if (surface === undefined) {
      report(
        "surface-unknown",
        `There is no copy/${name}.yaml. Take the line away, or write the surface's new name.`,
      );
      continue;
    }
    if ("none" in covered) {
      if (!isReason(covered.none))
        report(
          "no-reason",
          `${name} needs a reason for no article, in a sentence: what makes one unnecessary. Something to be written goes under planned.`,
        );
      continue;
    }
    for (const slug of covered.articles)
      if (!written.has(slug) && !(slug in help.planned))
        report(
          "article-unknown",
          `${name} is covered by ${slug}, and there is no ${fileOf(slug)}. Write it, or add ${slug} and its title under planned.`,
        );
    const articles = covered.articles.flatMap(
      (slug) => written.get(slug) ?? [],
    );
    const planned = covered.articles.some((slug) => slug in help.planned);
    if (
      surface.feature !== null &&
      !planned &&
      !articles.some((article) => carries(article, surface.feature!))
    )
      report(
        "surface-gated",
        `${surface.file} belongs to the feature ${surface.feature}, and no article named for it carries flag: ${surface.feature}, in its head or on a part.`,
      );
  }
  return problems;
}

const carries = (article: Article, feature: string): boolean =>
  [article, ...article.parts].some((one) => one.flag === feature);
