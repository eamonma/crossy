// What the stage could not do, said to whoever wrote the show so that they can put it right. It can quote the show,
// so it goes back to its writer and into no log.
import { readShow } from "./reading";
import { openStage } from "./scene";

export function faultsOf(
  value: unknown,
  rows: readonly string[],
): readonly string[] {
  const faults = new Set<string>();
  const show = readShow(value, (fault) => faults.add(fault));
  for (const who of show === null ? [] : openStage(show, rows).nobody) {
    const [, how, answer] = who.split(" ");
    faults.add(
      how === "of" ? `there is no answer ${answer!}` : `nobody is "${who}"`,
    );
  }
  return [...faults];
}
