import { describe, expect, it } from "vitest";
import { createDefinitionsProgram } from "./definitionsProgram";

const FILES: Readonly<Record<string, unknown>> = {
  "index.json": {
    complete: true,
    words: 1,
    cuts: {},
    shards: { o: { len: 2, files: ["TE"] } },
  },
  "o/TE.json": { TEMPO: { g: [["tempo", "n", "", [["speed"]]]] } },
};
const settled = () => new Promise((done) => setTimeout(done, 0));

function setUp(has: (path: string) => boolean = () => true) {
  const wanted: string[] = [];
  const answers: { letters: string; definition?: unknown }[] = [];
  const program = createDefinitionsProgram({
    want(path) {
      wanted.push(path);
      const text = has(path) ? JSON.stringify(FILES[path]) : null;
      program.file(path, text);
    },
    answer: (text) => answers.push(JSON.parse(text)),
  });
  return { program, wanted, answers };
}

describe("what words mean, for an app", () => {
  it("asks for each file once, and answers with the letters it was asked about", async () => {
    const { program, wanted, answers } = setUp();
    program.look("TEMPO");
    program.look("TESTY");
    await settled();
    expect(wanted).toEqual(["index.json", "o/TE.json"]);
    expect(answers).toMatchObject([
      { letters: "TEMPO", definition: { found: true } },
      { letters: "TESTY", definition: null },
    ]);
  });
  it("says that a file cannot be read, and tries again the next time", async () => {
    let there = false;
    const { program, answers } = setUp(() => there);
    program.look("TEMPO");
    await settled();
    there = true;
    program.look("TEMPO");
    await settled();
    expect(answers[0]).toEqual({ letters: "TEMPO" });
    expect(answers[1]).toMatchObject({ definition: { found: true } });
  });
});
