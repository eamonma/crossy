// What the signed-in app knows about crews, once: whether the account has them, and the crews
// themselves, read together for home, the sidebar and a crew's page. With the feature off nothing here
// asks the server anything (PROTOCOL.md section 12d, "When to ask").
import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import type { Crew, CrewPage } from "@crossy/protocol";
import type { Bearer } from "../net/authedFetch";
import type { Identity } from "../identity";
import { deletingAccounts } from "../identity/deletingAccount";
import { useFeature } from "../hooks/useFeature";
import { useResource } from "../ui/useResource";
import type { Resource } from "../ui/useResource";
import { crewsApi } from "./api";
import type { CrewsApi } from "./api";
import { leavings } from "./leaving";
import { forgetNewCrew, keptCrew, unkeptCrew } from "./newCrew";
import { crewName } from "./words";

/** The crews home and the sidebar name before "All crews". */
export const CREWS_SHOWN = 6;

export interface CrewsDesk {
  readonly api: CrewsApi;
  /** The reader's user id. */
  readonly you: string;
  /** Most recently played first, as the server sends them, without any the reader has just left. */
  readonly crews: Resource<readonly Crew[]>;
  readonly reload: () => void;
  /** What New crew opens. */
  readonly newCrew: Crew;
  /** Leave a crew, with a while to undo it (leaving.ts). */
  readonly leave: (page: Pick<CrewPage, "crew" | "link">) => void;
  /** The crews the reader has just left, for what does not come from `crews`. */
  readonly left: ReadonlySet<string>;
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
  const session = identity.getSession();
  const you = session?.userId ?? null;
  const api = useMemo(() => crewsApi(apiBase, bearer), [apiBase, bearer]);
  const asks = on && you !== null;
  const left = useSyncExternalStore(leavings.subscribe, leavings.hidden);
  const [all, reload] = useResource<readonly Crew[]>(
    asks
      ? async () => {
          const gone = leavings.gone();
          const answer = await api.list();
          if (!answer.ok) throw new Error(`GET /crews: ${answer.why}`);
          leavings.readSince(gone);
          return answer.value;
        }
      : null,
    [api, asks, you, epoch],
  );
  const crews = useMemo(
    (): Resource<readonly Crew[]> =>
      all.phase === "ready" && left.size > 0
        ? {
            phase: "ready",
            data: all.data.filter((crew) => !left.has(crew.crewId)),
          }
        : all,
    [all, left],
  );
  const readAgain = useRef(reload);
  readAgain.current = reload;
  const leave = ({ crew, link }: Pick<CrewPage, "crew" | "link">): void => {
    if (you === null) return;
    if (keptCrew(you)?.crewId === crew.crewId) forgetNewCrew();
    // Taken now: a page that is closing cannot wait for a token, and one signed out of has none.
    let token: string | null = null;
    void bearer.getToken().then(
      (it) => (token = it),
      () => undefined,
    );
    const held = crewsApi(apiBase, {
      getToken: async () => token ?? (await bearer.getToken()),
      refresh: bearer.refresh,
    });
    leavings.leave({
      crewId: crew.crewId,
      called: crewName(crew, you),
      link,
      identity,
      // Deleting an account leaves its crews. A request after it would bring some of the account back.
      send: () =>
        deletingAccounts.has(you)
          ? Promise.resolve({ ok: false })
          : held.leave(crew.crewId),
      onFailed: () => readAgain.current(),
    });
  };
  return (
    <DeskContext.Provider
      value={
        asks && session !== null
          ? {
              api,
              you,
              crews,
              reload,
              newCrew: unkeptCrew(session),
              leave,
              left,
            }
          : null
      }
    >
      {children}
    </DeskContext.Provider>
  );
}
