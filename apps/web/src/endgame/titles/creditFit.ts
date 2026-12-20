// How the Marquee sets one credit, from measured widths, in px. A name is never cut short or shrunk
// (as on iOS and Android): who stands beside the title while the credit fits its line, else beneath
// it, together on one line while that fits, else one to a line. The same row-or-stack test as the
// reveal's name tag (tagFit.ts).
import { tagStacks } from "./tagFit";

export type CreditForm = "beside" | "beneath" | "stacked";

/** For a credit `line` wide set on one line (title, gap and who), who `together` wide on a line of
 * their own, in a line `within` wide. An unmeasured line (0) keeps who beside the title. */
export function creditForm(
  line: number,
  together: number,
  within: number,
): CreditForm {
  if (!tagStacks(line, within)) return "beside";
  if (!tagStacks(together, within)) return "beneath";
  return "stacked";
}
