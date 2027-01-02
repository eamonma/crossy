// Every check the help is held to. What each fails on is in checks.test.ts.
import type { Problem } from "../article";
import type { Help } from "../help";
import { checkContents } from "./contents";
import { checkCoverage } from "./coverage";
import { checkEndings } from "./endings";
import { checkGates } from "./gates";
import { checkNames } from "./names";
import { checkOpening } from "./opening";
import { checkReading } from "./reading";

const CHECKS = [
  checkContents,
  checkNames,
  checkGates,
  checkCoverage,
  checkEndings,
  checkReading,
  checkOpening,
];

export const checkHelp = (help: Help): readonly Problem[] =>
  CHECKS.flatMap((check) => check(help));
