// The help's commands, from the root of the repo:
//
//   pnpm help:check            what is wrong with the help, and how to get it green
//   pnpm help:read <article>   what has changed since the article was read, beside its sentences
//   pnpm help:stamp <article>  says that somebody has read the article as all of that now stands
//   pnpm help:planned          the articles that are to be written
//
// and one for the hook that runs after an edit to a copy file (.claude/hooks/help-quotes.sh):
//
//   edited <surface>           which articles quote or watch it, in the form the agent is shown
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileOf } from "./article";
import type { Article } from "./article";
import { checkHelp } from "./checks/index";
import { READ } from "./help";
import { REPO_ROOT, loadHelp } from "./load";
import { warningsOf } from "./warnings";
import {
  cannotStamp,
  editReport,
  plannedReport,
  readingReport,
  stampsWith,
} from "./reports";

const { help, problems } = loadHelp();
const [command, subject] = process.argv.slice(2);

function fail(...lines: readonly string[]): never {
  for (const line of lines) console.error(line);
  process.exit(1);
}

function articleNamed(slug: string | undefined): Article {
  return (
    help.articles.find((one) => one.slug === slug) ??
    fail(
      ...problems.map(({ where, message }) => `${where}: ${message}`),
      `Name an article that can be read: ${help.articles.map((one) => one.slug).join(", ")}.`,
    )
  );
}

switch (command) {
  case "check": {
    for (const one of warningsOf(help)) console.warn(`worth a look: ${one}`);
    // A file that cannot be read fails whatever rests on it, so those come first and alone.
    const found = problems.length > 0 ? problems : checkHelp(help);
    if (found.length > 0)
      fail(
        ...found.map(
          ({ rule, where, message }) => `${where} ${rule}: ${message}`,
        ),
        `help: ${found.length} to put right. The format and the checks are in packages/help/README.md.`,
      );
    console.log(
      `help: ${help.articles.length} articles, ${Object.keys(help.planned).length} planned, ${help.open ? "open" : "closed"}`,
    );
    break;
  }
  case "read":
    console.log(readingReport(articleNamed(subject), help));
    break;
  case "stamp": {
    const article = articleNamed(subject);
    const why = cannotStamp(article, help);
    if (why !== null) fail(why);
    writeFileSync(join(REPO_ROOT, READ), stampsWith(article, help));
    console.log(`${fileOf(article.slug)} is stamped as read. Commit ${READ}.`);
    break;
  }
  case "planned":
    console.log(plannedReport(help));
    break;
  case "edited": {
    const additionalContext = editReport(subject ?? "", help);
    if (additionalContext !== null)
      console.log(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "PostToolUse",
            additionalContext,
          },
        }),
      );
    break;
  }
  default:
    fail(
      "usage: help:check | help:read <article> | help:stamp <article> | help:planned",
    );
}
