// Where somebody who opened a crew's link stands: what the link is, then what pressing Join came to.
import { useCallback, useEffect, useState } from "react";
import type { CrewLinkView } from "@crossy/protocol";
import type { Bearer } from "../net/authedFetch";
import { crewsApi, readCrewByLink } from "./api";
import type { WhyNot } from "./api";

export type CrewLinkState =
  | { readonly at: "loading" }
  /** A chair, or a full table that may have a chair of the reader's own. */
  | {
      readonly at: "open";
      readonly crew: CrewLinkView;
      readonly joining: boolean;
      /** The last press came to nothing, for a reason that may pass. */
      readonly refused: WhyNot | null;
    }
  | { readonly at: "replaced" }
  | { readonly at: "notFound" }
  /** Removed from this crew. Known only once they press Join. */
  | { readonly at: "denied" }
  | { readonly at: "failed"; readonly why: WhyNot };

/** An answer that settles what the page is, whichever call gave it. */
function settled(why: WhyNot["why"]): CrewLinkState | null {
  switch (why) {
    case "CREW_LINK_REPLACED":
      return { at: "replaced" };
    case "CREW_LINK_NOT_FOUND":
      return { at: "notFound" };
    case "DENIED":
      return { at: "denied" };
    default:
      return null;
  }
}

export function useCrewLink(
  apiBase: string,
  bearer: Bearer,
  token: string,
): {
  readonly state: CrewLinkState;
  readonly retry: () => void;
  /** Resolves to the crew's id once in it, or null. */
  readonly join: () => Promise<string | null>;
} {
  const [state, setState] = useState<CrewLinkState>({ at: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ at: "loading" });
    void readCrewByLink(apiBase, token).then((answer) => {
      if (!live) return;
      setState(
        answer.ok
          ? { at: "open", crew: answer.value, joining: false, refused: null }
          : (settled(answer.why) ?? { at: "failed", why: answer }),
      );
    });
    return () => {
      live = false;
    };
  }, [apiBase, token, attempt]);

  const join = useCallback(async () => {
    setState((was) =>
      was.at === "open" ? { ...was, joining: true, refused: null } : was,
    );
    const answer = await crewsApi(apiBase, bearer).joinByLink(token);
    if (answer.ok) return answer.value.crewId;
    setState((was) => {
      const end = settled(answer.why);
      if (end !== null || was.at !== "open") return end ?? was;
      return {
        ...was,
        joining: false,
        refused: answer,
        // Somebody took the last chair while this page was open.
        crew:
          answer.why === "CREW_FULL" ? { ...was.crew, full: true } : was.crew,
      };
    });
    return null;
  }, [apiBase, bearer, token]);

  return { state, retry: () => setAttempt((n) => n + 1), join };
}
