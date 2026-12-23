// What the signed-in app knows about crews, once: whether the account has them, and the crews
// themselves, read together for home, the sidebar and a crew's page. With the feature off nothing here
// asks the server anything (PROTOCOL.md section 12d, "When to ask").
import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import type { Crew } from "@crossy/protocol";
import type { Bearer } from "../net/authedFetch";
import type { Identity } from "../identity";
import { useFeature } from "../hooks/useFeature";
import { useResource } from "../ui/useResource";
import type { Resource } from "../ui/useResource";
import { crewsApi } from "./api";
import type { CrewsApi } from "./api";

/** The crews home and the sidebar name before "All crews". */
export const CREWS_SHOWN = 6;

export interface CrewsDesk {
  readonly api: CrewsApi;
  /** The reader's user id. */
  readonly you: string;
  /** Most recently played first, as the server sends them. */
  readonly crews: Resource<readonly Crew[]>;
  readonly reload: () => void;
}

const DeskContext = createContext<CrewsDesk | null>(null);

/** Null for an account without crews, where nothing of them is drawn. */
export const useCrewsDesk = (): CrewsDesk | null => useContext(DeskContext);

export function CrewsDeskProvider({
  identity,
  apiBase,
  bearer,
  epoch,
  children,
}: {
  identity: Identity;
  apiBase: string;
  bearer: Bearer;
  /** Changes with the screen, when the crews are read again. */
  epoch: string;
  children: ReactNode;
}) {
  const on = useFeature(identity, "crews");
  const you = identity.getSession()?.userId ?? null;
  const api = useMemo(() => crewsApi(apiBase, bearer), [apiBase, bearer]);
  const asks = on && you !== null;
  const [crews, reload] = useResource<readonly Crew[]>(
    asks
      ? async () => {
          const answer = await api.list();
          if (!answer.ok) throw new Error(`GET /crews: ${answer.why}`);
          return answer.value;
        }
      : null,
    [api, asks, you, epoch],
  );
  return (
    <DeskContext.Provider value={asks ? { api, you, crews, reload } : null}>
      {children}
    </DeskContext.Provider>
  );
}
