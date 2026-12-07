// The completed panel's tab header reads the catalog: the two tabs are the clue list's title and
// the analysis's, and the group's spoken name is completion.panelView, in both forms (the desktop
// rail and the phone sheet's segment).
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PanelTabs } from "./PanelTabs";

describe("PanelTabs (Clues and Analysis once a room is solved)", () => {
  for (const variant of ["rail", "segment"] as const)
    it(`names the ${variant} group completion.panelView and its tabs from the catalog`, () => {
      const html = renderToStaticMarkup(
        <PanelTabs
          value="analysis"
          onChange={() => {}}
          variant={variant}
          idBase="t"
        />,
      );
      expect(html).toContain(
        `role="tablist" aria-label="${Copy.completion.panelView}"`,
      );
      const tabs = [...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map(
        (m) => m[1],
      );
      expect(tabs).toEqual([Copy.solve.clueList.title, Copy.analysis.title]);
    });
});
