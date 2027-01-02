// JavaScript engines for tests, as an app has them in Android's sandbox: each is a global of its own, and a line is a script
// for one of them or bytes it can ask for. A script's answer, once it is there, goes out on a line of its own. The next one
// runs after that, and after everything it promised.
import { createInterface } from "node:readline";
import { Buffer } from "node:buffer";
import process from "node:process";
import { setImmediate } from "node:timers";
import { createContext, runInContext } from "node:vm";

const engines = new Map();
function engineOf(id) {
  const known = engines.get(id);
  if (known !== undefined) return known;
  const given = new Map();
  const android = {
    consumeNamedDataAsArrayBuffer: (name) => Promise.resolve(given.get(name)),
  };
  const engine = { given, global: createContext({ android }) };
  engines.set(id, engine);
  return engine;
}

for await (const line of createInterface({ input: process.stdin })) {
  const { engine: id, script, name, bytes } = JSON.parse(line);
  const { given, global } = engineOf(id);
  if (script === undefined) {
    given.set(name, Uint8Array.from(Buffer.from(bytes, "base64")).buffer);
    continue;
  }
  let answer;
  try {
    const value = await runInContext(script, global);
    answer = { text: typeof value === "string" ? value : "" };
  } catch (error) {
    answer = { error: String(error) };
  }
  process.stdout.write(`${JSON.stringify(answer)}\n`);
  // What was promised is done once the machine has nothing else to do, and not before.
  await new Promise((done) => setImmediate(done));
}
