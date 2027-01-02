// A JavaScript engine for tests, as an app has one: a script comes in on a line, and its answer, once it is there, goes out
// on a line. The next script runs after that.
import { readFileSync } from "node:fs";
import process from "node:process";
import { createInterface } from "node:readline";
import { runInThisContext } from "node:vm";

runInThisContext(readFileSync(process.argv[2], "utf8"));
for await (const line of createInterface({ input: process.stdin })) {
  let answer;
  try {
    answer = { text: String(await runInThisContext(JSON.parse(line))) };
  } catch (error) {
    answer = { error: String(error) };
  }
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}
