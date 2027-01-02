// A newer browser answers a scroll with a promise, and React calls whatever an effect or a ref callback returns, so
// one that hands a scroll back takes the page down. The repo's ESLint config refuses it, in every web file. Linted
// through the real eslint.config.js.
import { ESLint } from "eslint";
import { fileURLToPath } from "node:url";
import { beforeAll, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const eslint = new ESLint({ cwd: ROOT });
/** One with the copy rules, which are set in a block of their own, and one without. */
const FILES = ["party/Probe.tsx", "studio/Probe.tsx"].map(
  (name) => `${ROOT}apps/web/src/${name}`,
);

async function refused(code: string, filePath: string): Promise<boolean> {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages.some(({ message }) => message.includes("scroll"));
}
// Loading the config and the TypeScript parser is the slow part; pay it once, off the clock.
beforeAll(async () => {
  for (const filePath of FILES) await eslint.lintText("", { filePath });
}, 60_000);

it.each([
  "useEffect(() => el.scrollTo(0, 0), []);",
  "useEffect(() => el?.scrollTo?.(0, 0), []);",
  "useLayoutEffect(() => { return el.scrollBy(0, 1); }, []);",
  "useInsertionEffect(function () { if (el) return el?.scroll(0, 1); });",
  "export const a = <p ref={(p) => p?.scrollIntoView()} />;",
])("refuses %s", async (code) => {
  for (const file of FILES) expect(await refused(code, file), file).toBe(true);
});
it.each([
  "useEffect(() => { el.scrollTo(0, 0); }, []);",
  "useEffect(() => { const go = () => el.scrollTo(0, 0); return () => void go(); }, []);",
  "requestAnimationFrame(() => el.scrollIntoView());",
  "export const a = <p onClick={() => el.scrollIntoView()} />;",
])("lets by %s", async (code) => {
  for (const file of FILES) expect(await refused(code, file), file).toBe(false);
});
