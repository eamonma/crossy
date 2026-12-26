// Something to type, in the empty field: one to a visit (visit.ts), so it stands still while the page is open.
import { Copy } from "@crossy/copy/web";
import { card } from "../looks/kit/deal";

const { example, examples } = Copy.slop.ask;
export const EXAMPLES: readonly string[] = [
  example,
  ...Object.values(examples),
];
export const exampleOf = (deal: number): string => card(EXAMPLES, deal, 0);
