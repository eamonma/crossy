// The result an outlet extractor returns: the located document verbatim, or a code for why it
// could not be found. Shared by every adapter (guardian, nyt, amuselabs, cells-words) so each stays a pure
// locate-only function (D21: extraction-only). The messaging boundary tags a success with its
// format; the extractor itself never names one. The popup reads one catalog line per code
// (popup-lines.ts); no extractor writes words.

/**
 * Why there is no document. `notPuzzlePage`: the page is on a crossword site but is not a
 * puzzle. `noPuzzle`: a puzzle page with no crossword where the adapter looks. `unreadable`: the
 * crossword is there but not in the shape the adapter knows (the site changed). `unavailable`:
 * the site would not send the crossword, or could not be reached.
 */
export type ExtractFailure =
  "notPuzzlePage" | "noPuzzle" | "unreadable" | "unavailable";

/**
 * A failure carries its code for the popup, plus `detail`, a lower-camel name for the exact
 * check that failed, and the HTTP status where one exists: both for the console only
 * (messaging.ts logs them through diagnostic.ts and replies with the code alone).
 */
export type ExtractResult =
  | { readonly ok: true; readonly document: unknown }
  | {
      readonly ok: false;
      readonly reason: ExtractFailure;
      readonly detail: string;
      readonly status?: number;
    };
