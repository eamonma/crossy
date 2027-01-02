// Live mode (`/game/<id>`): the real GameStore over a real WebSocket to the session service,
// through the same store, grid, and engine navigation the demo uses. This is the path the M1
// Playwright smoke drives (two browsers on one game).
//
// Entry flow (product decisions): a logged-out visitor on an invite link sees a minimal gate;
// after auth, an invite code self-joins as spectator; a spectator sees the same live board a
// solver sees, with one banner to upgrade in a tap. Token/api/ws keep their URL overrides so the
// smoke and dogfood links keep working. INV-6: the board only ever renders from the WS store.
//
// Shell placement: signed in, the game renders inside the sidebar shell's content frame
// (`inShell`), with the rail collapsed by default so the board keeps its room; the toolbar's
// left slot becomes the sidebar trigger on desktop and stays the back chevron on phones,
// where the game is full-bleed and no rail exists. Signed out (an invitee mid-gate), the
// same component owns the viewport as before.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import type { Grid } from "@crossy/engine";
import { tabTarget } from "@crossy/engine";
import { Copy } from "@crossy/copy/web";
import { connectToGame } from "./net/connect";
import type { GameConnection } from "./net/connect";
import { BoardArtProvider } from "./art/BoardArt";
import { drawable } from "./art/pictures";
import {
  EndingProvider,
  useEnding,
  useEndingShow,
} from "./art/ending/EndingProvider";
import { useEndingSound } from "./art/ending/sound/webSound";
import { useFinishSound } from "./finishSound/useFinishSound";
import { authedFetch } from "./net/authedFetch";
import type { Bearer } from "./net/authedFetch";
import { mintShare, mintShareLink } from "./net/shareLink";
import { sameLetters } from "./domain/letters";
import { puzzleOfView } from "./domain/puzzleView";
import { PrintOptions } from "./print/PrintOptions";
import { pageByline } from "./print/PrintedPages";
import type { PageWords } from "./print/PrintedPages";
import { RoomPrint } from "./print/RoomPrint";
import type { ViewPuzzle } from "./domain/puzzleView";
import { peopleSaid, readEnding, standing } from "./domain/ending";
import type { Member } from "./domain/ending";
import {
  buildAppLink,
  buildIosAppUrl,
  buildShareUrl,
  resolveInviteField,
} from "./domain/invite";
import { isSignedOut } from "./domain/authGate";
import { isAppleMobile } from "./lib/platform";
import type { Clue, Puzzle } from "./domain/types";
import {
  cellClick,
  clueClick,
  initialSelection,
  keyEffect,
} from "@crossy/typing";
import { isPlainKey } from "./input/plainKey";
import type { Mutation, Selection } from "@crossy/typing";
import { useRebusEntry } from "./input/useRebusEntry";
import { RebusLens } from "./ui/RebusLens";
import { CrosswordGrid } from "./ui/CrosswordGrid";
import type { FlashEntry } from "./ui/CrosswordGrid";
import { boardColor, boardPresence } from "./ui/boardPresence";
import { cellHold, hudHold, useReactions } from "./reactions/useReactions";
import { usePersonalReactionSet } from "./reactions/useReactionSet";
import { ReactionTray, TRAY_ROW } from "./reactions/ReactionTray";
import { DEFAULT_RESOLVED_REACTION_SET } from "./reactions/reactionSet";
import { ReactionHud } from "./reactions/ReactionHud";
import { ReactionStickers } from "./reactions/ReactionStickers";
import type { StackMember } from "./ui/primitives";
import { Divider } from "./ui/primitives";
import {
  GameToolbar,
  GameToolbarSkeleton,
  RemoveDialog,
  useRemove,
} from "./ui/GameToolbar";
import { isHost } from "./ui/roomAdmin";
import { useStepBack } from "./around/useStepBack";
import { pencilCells, pencilOffered } from "./input/pencil";
import {
  ActiveClueHeader,
  ClueBar,
  ClueColumns,
  ClueColumnsLoading,
  ClueSheet,
  ClueStrip,
  clueOn,
} from "./ui/Clues";
import { SolvingNow, SolvingNowPlaceholder } from "./ui/SolvingNow";
import { useBearer } from "./ui/useResource";
import { useNavPrefs } from "./ui/useNavPrefs";
import { emptyPlayableCount, visibleCheckMarks } from "./ui/roomActions";
import { useCheckVote } from "./ui/checkVote/useCheckVote";
import { CheckVoteSurface } from "./ui/checkVote/CheckVoteSurface";
import { VoteBoardOverlay } from "./ui/checkVote/VoteBoardOverlay";
import { isSoloElector } from "./ui/checkVote/voteView";
import { GROUP_PAST, buildRoster, cluePresence } from "./ui/roster";
import type { SolverEntry } from "./ui/roster";
import { referencedCells, referencedKeys } from "./ui/clueRefs";
import { useBoardSalience } from "./ui/useBoardSalience";
import { HandsProvider } from "./grid/hands";
import { friendsInk, useRoomHands } from "./ui/roomHands";
import { Keyboard } from "./ui/Keyboard";
import { useBoardFollow } from "./ui/boardFollow";
import { SpectateBanner } from "./ui/SpectateBanner";
import { PartyTv } from "./party/tv/PartyTv";
import { CompletedMosaic, useCompletionBloomEdge } from "./ui/CompletedMosaic";
import { MosaicSelectLayer } from "./ui/MosaicSelectLayer";
import { showsWordLoupe } from "./ui/wordLoupe";
import { AnalysisPanel, AnalysisPanelPlaceholder } from "./ui/AnalysisPanel";
import type { IsolationControl } from "./ui/AnalysisPanel";
import { nextIsolation } from "./ui/mosaicIsolation";
import { useGameAnalysis } from "./ui/useGameAnalysis";
import { useReplayClock } from "./ui/useReplayClock";
import { Endgame } from "./endgame/Endgame";
import { PartyRemote } from "./party/remote/PartyRemote";
import { EndgameCommands } from "./endgame/EndgameCommands";
import { endgameOptedOut } from "./endgame/optOut";
import { ENDGAME_LOADING, useEndgameData } from "./endgame/useEndgameData";
import { lettersLeft } from "./endgame/playLog";
import { useTvInRoom } from "./party/remote/useTvInRoom";
import { caughtUpAt } from "./endgame/titles/scene";
import { useRoomPicks } from "./endgame/useRoomPicks";
import {
  useDelayedFlag,
  RECONNECT_OVERLAY_GRACE_MS,
} from "./hooks/useDelayedFlag";
import type { PanelTab } from "./ui/PanelTabs";
import type { AnalysisTab } from "./ui/Clues";
import { SIGN_IN_CTA, SignInButtons, guestPathReady } from "./ui/AuthBar";
import { QUIET_LINK } from "./ui/ContinueAnotherWay";
import { SceneControls, SceneIntro, SceneShell } from "./ui/scene/SceneShell";
import { lostKind } from "./ui/arrivals/arrivals";
import { LostPlinth } from "./ui/arrivals/LostPlinth";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { SolveFrame, blankShape, shapeOf } from "./solveLayout/SolveFrame";
import { useOpensWithKeys, useWideKeys } from "./solveLayout/desk";
import { useRoomClockSeconds, formatDuration } from "./ui/gameTime";
import {
  keyboardRetired,
  sheetEntryTab,
  showsAbandonedNotice,
} from "./ui/terminalRoom";
import { roomName } from "./domain/roomName";
import { connectionLine, roomTitle } from "./ui/roomLines";

import { AbandonedNotice } from "./ui/AbandonedNotice";
import type { AppConfig } from "./config/config";
import type { Identity, IdentitySession } from "./identity";
import type { Navigate } from "./nav";
import {
  createHref,
  crewHref,
  homeHref,
  settingsHref,
  togglePartyHref,
} from "./nav";
import { initialOf, offersPrint } from "@crossy/protocol";
import type { ErrorCode, PuzzleFrom, RoomCrew } from "@crossy/protocol";
import type { Arrival } from "./slop/arrival";
import { useCrewsDesk } from "./crews/desk";
import {
  FinishOffer,
  maskOf,
  useStandAtFinish,
  withLate,
} from "./crews/FinishOffer";
import { useInviteCrew } from "./crews/InviteCrew";
import { useRoomCrew } from "./crews/useRoomCrew";
import { puzzleName } from "./crews/words";
import { MilestoneMount, WakeMount } from "./crosstopher/WakeMount";
import { JOIN_BEAT_MS, JoinWatch, headerBlink } from "./crosstopher/joinBlink";
import { spotlight } from "./crosstopher/spotlight";
import { Commands } from "./commands/CommandMenuProvider";
import { isMacPlatform } from "./commands/hotkey";
import { useLatest } from "./hooks/useLatest";
import { boardCommands, layoutCommands } from "./ui/boardCommands";
import { solveCommands } from "./ui/solveCommands";
import {
  holdOf,
  layoutStore,
  useAsked,
  useLayouts,
} from "./solveLayout/layoutStore";
import { roomLamp } from "./crosstopher/roomLamp";
import { useReducedMotion } from "./ui/settings/useReducedMotion";
import { useTheme } from "./ui/useTheme";
import { useLiveFlare } from "./flare/useLiveFlare";
import { ClueAsksProvider } from "./asks/clueAsks";
import { useLiveAsks } from "./asks/useLiveAsks";
import type { Headed } from "./crews/InvitationsProvider";
import { clueFilled, clueKey } from "./asks/marks";
import { clueName } from "./asks/words";
import { firstEmpty } from "./flare/target";
import { toast } from "./components/ui/sonner";

type Role = "host" | "solver" | "spectator";

interface GameMember extends Member {
  joinedAt: string;
}

interface GameView {
  puzzle: ViewPuzzle;
  members: readonly GameMember[];
  session: { ws: string };
  // Optional, added by the api PR that retired the URL-param stopgaps (ROADMAP Phase 4). The
  // client prefers these and falls back to the URL query params, so old invite links still work.
  name?: string | null;
  inviteCode?: string;
  // The puzzle's display metadata (PROTOCOL.md §12, additive): the share card's masthead.
  // Optional so an older server (absent fields) reads as null, display-only, never a solution.
  puzzleTitle?: string | null;
  puzzleAuthor?: string | null;
  /** When the game ended, or null (domain/ending.ts). Absent from an older server, which has not said. */
  completedAt?: string | null;
  abandonedAt?: string | null;
  /** The crew the room is of, for someone in that crew (PROTOCOL.md section 12d). */
  crew?: RoomCrew | null;
  /** Who asked Slop for the puzzle, for one Slop made (section 12e). */
  slop?: unknown;
  /** Where the puzzle came from, by which Print is offered (section 12). Absent from an older server. */
  puzzleFrom?: PuzzleFrom | null;
}

/** Decode a claim off the token payload without a dependency, for both the identity session and
 * the smoke's `?token=` override. Best-effort: a malformed token yields an empty payload. */
function jwtPayload(token: string): Record<string, unknown> {
  try {
    const payload = token.split(".")[1];
    if (payload === undefined) return {};
    const padded = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    return JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function jwtSub(token: string): string | null {
  const sub = jwtPayload(token)["sub"];
  return typeof sub === "string" ? sub : null;
}

/** The `is_anonymous` claim (guests). Same claim the server reads (packages/auth), so the client
 * gate matches the server's FULL_ACCOUNT_REQUIRED refusal instead of guessing. */
function jwtIsAnonymous(token: string): boolean {
  return jwtPayload(token)["is_anonymous"] === true;
}

export interface Ready {
  connection: GameConnection;
  puzzle: Puzzle;
  role: Role;
  gameId: string;
  code: string | null;
  name: string | null;
  apiBase: string;
  selfId: string | null;
  /** True for a guest: they can never hold solver or host (DESIGN.md section 8). */
  isAnonymous: boolean;
  /** The REST membership snapshot: the only pre-welcome truth about the room, sizing the
   * SolvingNow placeholder before presence arrives with the first snapshot. */
  members: readonly GameMember[];
  /** The puzzle's display title and author off the view (null on an older server or an
   * untitled document): the share card's masthead, with the room name as fallback. */
  puzzleTitle: string | null;
  puzzleAuthor: string | null;
  /** Where the puzzle came from, or absent where the server does not say. */
  puzzleFrom?: PuzzleFrom | null;
  crew: RoomCrew | null;
  /** The server did not say whether the game is over, so nobody knows before the welcome. */
  unsaid?: boolean;
  /** It was over as it was opened, so the crew and the people are those of the finish. */
  wasOver?: boolean;
}

type LoadState =
  | { phase: "loading" }
  | { phase: "needs-auth"; invited: boolean }
  /** `retry`: the failure may pass (the network, the server), so the page offers to try again. */
  | { phase: "error"; message: string; retry?: boolean }
  | { phase: "ready"; ready: Ready };

/** Why the game view would not load. Only a 404 means no such room; anything else (a 5xx during a
 * deploy, a rate limit) says something went wrong and offers a retry. */
export function viewError(status: number): { message: string; retry: boolean } {
  return status === 404
    ? { message: Copy.join.error.notFound, retry: false }
    : { message: Copy.common.errors.unknown, retry: true };
}

/** Turn a REST join rejection into a plain sentence; never surface a code. */
export function joinError(
  status: number,
  errorCode: string | undefined,
  message: string,
): string {
  if (errorCode === "DENIED") {
    return message.includes("removed")
      ? Copy.common.removedByHost
      : Copy.join.error.linkInvalid;
  }
  if (status === 404) return Copy.join.error.notFound;
  if (status === 429) return Copy.arrival.email.error.rateLimited;
  return Copy.common.errors.unknown;
}

/** Why the room let this person go, after it had opened (PROTOCOL.md section 11). DENIED is a removal
 * alone here: the denylist holds nobody else. */
export function refusedError(code: ErrorCode): {
  message: string;
  retry: boolean;
} {
  if (code === "DENIED")
    return { message: Copy.common.removedByHost, retry: false };
  if (code === "NOT_PARTICIPANT")
    return { message: Copy.join.error.inviteRequired, retry: false };
  if (code === "GAME_NOT_FOUND")
    return { message: Copy.join.error.notFound, retry: false };
  return { message: Copy.common.errors.unknown, retry: true };
}

/** The account a room is opened for. */
const whoIs = (session: IdentitySession | null): string | null =>
  session === null ? null : `${session.userId} ${session.isAnonymous}`;

export function LiveApp({
  gameId,
  params,
  config,
  identity,
  navigate,
  inShell = false,
  onWontOpen,
  party = false,
  arrival,
  headed,
}: {
  gameId: string;
  params: URLSearchParams;
  config: AppConfig;
  identity: Identity;
  navigate: Navigate;
  /** True when the Router mounted this inside the sidebar shell (signed in). */
  inShell?: boolean;
  /** In the shell, a room that won't open is handed up with its reason, before it paints, so the
   * Router can show the Scene in the shell's place (WontOpen): signed in or out, the same page. */
  onWontOpen?: (message: string, retry: boolean) => void;
  /** True for the read-only party TV (`?party=1`): reuse this loader, then render the full-bleed
   * PartyTv (party/tv/) instead of the interactive game once the store is ready. */
  party?: boolean;
  /** The waiting room this room was a moment ago (slop/arrival.ts): it stands until the room is loaded,
   * and the clues arrive over its board. */
  arrival?: Arrival | undefined;
  /** The clue somebody asked about, for a room opened by pressing home's card (design/solve/ASKING.md
   * A18). */
  headed?: Headed | undefined;
}) {
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  // Goes up when the room has to be opened again for who is here. "refreshed" is the same person with more
  // known of them (GET /me answers just after the room opens), and would drop the connection for nothing.
  const [authTick, setAuthTick] = useState(0);
  const who = useRef(whoIs(identity.getSession()));
  const [attempt, setAttempt] = useState(0);
  useEffect(
    () =>
      identity.onChange((session, cause) => {
        const now = whoIs(session);
        if (cause !== "renamed" && now === who.current) return;
        who.current = now;
        setAuthTick((t) => t + 1);
      }),
    [identity],
  );

  useEffect(() => {
    let cancelled = false;
    let connection: GameConnection | null = null;

    void (async () => {
      const game = gameId;
      const api = params.get("api") ?? config.apiBase;
      const code = params.get("code");
      const name = params.get("name");
      const tokenParam = params.get("token");
      // The REST bearer, built exactly as useBearer builds it (ui/useResource): the `?token=`
      // override wins with a fixed token and a no-op refresh (the smoke and dogfood), otherwise the
      // identity port, which refreshes near expiry and can force one rotation after a 401. This one
      // bearer resolves the token for the claims below, rides the authedFetch seam, and feeds the
      // WS hello, so REST and the socket recover a stale access token the same way.
      const bearer: Bearer =
        tokenParam !== null
          ? {
              getToken: () => Promise.resolve(tokenParam),
              refresh: () => Promise.resolve(null),
            }
          : {
              getToken: () => identity.getAccessToken(),
              refresh: () => identity.refreshAccessToken(),
            };

      // Resolve the token once for the claims below (selfId, the guest fallback). getAccessToken
      // returns null iff there is no session (INV-11), and the override always yields its fixed
      // string, so a null here is a true sign-out: show the gate before any server concern, so the
      // invite experience never leaks a deploy detail (audit voice: no error codes).
      const token = await bearer.getToken();
      if (token === null) {
        setState({ phase: "needs-auth", invited: code !== null });
        return;
      }
      if (api === "") {
        setState({ phase: "error", message: Copy.common.errors.noServer });
        return;
      }

      const selfId = jwtSub(token);
      // Guest status: the identity session is authoritative when present (the real product path);
      // the `?token=` dogfood path has no session, so fall back to the token's own claim.
      const isAnonymous =
        identity.getSession()?.isAnonymous ?? jwtIsAnonymous(token);

      // INV-11: a 401 that survives the seam's refresh-and-retry, a thrown null bearer, or a
      // transport failure is a sign-out ONLY when the session is truly gone. Gate then; otherwise
      // it is a recoverable error, never the sign-in surface (audit voice: no codes, no deploy
      // details). The gate rule lives pure in domain/authGate so the invariant stays testable.
      const gateOrError = (): void => {
        setState(
          isSignedOut(tokenParam, identity.getSession() !== null)
            ? { phase: "needs-auth", invited: code !== null }
            : {
                phase: "error",
                message: Copy.common.errors.network,
                retry: true,
              },
        );
      };

      // Fetch the game view through the 401 refresh-and-retry seam (INV-11): a stale access token
      // (a backgrounded tab past its TTL) 401s once, the seam refreshes and replays, and the room
      // opens without ever flashing the sign-in gate. A non-member gets 403; with an invite code we
      // self-join as a spectator (DESIGN section 8), then read the view again.
      let res: Response;
      try {
        res = await authedFetch(bearer, `${api}/games/${game}`);
        if (res.status === 403) {
          if (code === null) {
            setState({
              phase: "error",
              message: Copy.join.error.inviteRequired,
            });
            return;
          }
          const joinRes = await authedFetch(
            bearer,
            `${api}/games/${game}/join`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ code }),
            },
          );
          if (!joinRes.ok) {
            const body = (await joinRes.json().catch(() => ({}))) as {
              error?: string;
              message?: string;
            };
            setState({
              phase: "error",
              message: joinError(
                joinRes.status,
                body.error,
                body.message ?? "",
              ),
            });
            return;
          }
          res = await authedFetch(bearer, `${api}/games/${game}`);
        }
      } catch {
        // authedFetch throws only on a null bearer (a sign-out that raced the token check above);
        // a transport failure rejects here too. Neither is a sign-out unless the session is truly
        // gone (INV-11), so defer the whole decision to gateOrError.
        gateOrError();
        return;
      }
      // A 401 the seam could not refresh away: the rotation failed while the session may still
      // stand (a peer already rotated the token). Not automatically a sign-out (INV-11).
      if (res.status === 401) {
        gateOrError();
        return;
      }
      if (!res.ok) {
        setState({ phase: "error", ...viewError(res.status) });
        return;
      }

      const view = (await res.json()) as GameView;
      const role: Role =
        view.members.find((m) => m.userId === selfId)?.role ?? "spectator";
      const wsUrl = params.get("ws") ?? view.session.ws;
      const puzzle = puzzleOfView(view.puzzle);
      // Prefer the fields the API now returns (member-only invite code, game name), and fall
      // back to the URL query params so old invite links keep working (expand/contract).
      const resolvedCode = resolveInviteField(view.inviteCode, code);
      const resolvedName = roomName(
        resolveInviteField(view.name, name),
        view.puzzleTitle,
      );
      // Resolve a fresh token before every hello (reconnects included) so an expired access token
      // never wedges the reconnect loop. The same bearer resolves it: the ?token= override feeds
      // its fixed string straight back, the identity port refreshes near expiry otherwise.
      const ending = readEnding(view);
      connection = connectToGame({
        // The projector's page is a TV's, which draws a finish of its own (party/tv/).
        ending: party || ending === "ongoing" ? null : ending,
        people: peopleSaid(view.members),
        url: wsUrl,
        getToken: bearer.getToken,
        onRefused: (refusal) => {
          if (!cancelled)
            setState({ phase: "error", ...refusedError(refusal) });
        },
      });
      if (cancelled) {
        connection.close();
        return;
      }
      // Smoke-test hooks: read convergence and drop the socket mid-word from the page.
      (window as unknown as Record<string, unknown>)["__crossy"] = {
        store: connection.store,
        drop: () => connection?.transport.simulateDrop(),
      };
      setState({
        phase: "ready",
        ready: {
          connection,
          puzzle,
          role,
          gameId: game,
          code: resolvedCode,
          name: resolvedName,
          apiBase: api,
          selfId,
          isAnonymous,
          members: view.members,
          puzzleTitle: view.puzzleTitle ?? null,
          puzzleAuthor: view.puzzleAuthor ?? null,
          puzzleFrom: view.puzzleFrom ?? null,
          crew: view.crew ?? null,
          wasOver: ending !== null && ending !== "ongoing",
          unsaid: ending === null,
        },
      });
    })().catch(() => {
      if (!cancelled) {
        setState({
          phase: "error",
          message: Copy.common.errors.unknown,
          retry: true,
        });
      }
    });

    return () => {
      cancelled = true;
      connection?.close();
    };
  }, [gameId, params, config, identity, party, authTick, attempt]);

  const failed = state.phase === "error" ? state.message : null;
  const retryable = state.phase === "error" && state.retry === true;
  const handsUp = inShell && onWontOpen !== undefined;
  useLayoutEffect(() => {
    if (handsUp && failed !== null) onWontOpen(failed, retryable);
  }, [handsUp, failed, retryable, onWontOpen]);
  // Try again reads the room from the top, through the placeholder, as a first open does.
  const retry = useCallback(() => {
    setState({ phase: "loading" });
    setAttempt((n) => n + 1);
  }, []);
  // The party projector's solved corner mints the solve's share link with the member's bearer,
  // as the share popover does. Stable per room, so the corner mints once.
  const bearer = useBearer(identity, params.get("token"));
  const shareApi = state.phase === "ready" ? state.ready.apiBase : null;
  const solvedShareLink = useCallback(
    () =>
      shareApi === null
        ? Promise.reject(new Error("the room is not open"))
        : mintShareLink(shareApi, bearer, gameId),
    [shareApi, bearer, gameId],
  );
  // The party projector plays the titles reveal big, as a paired TV does; it reads the titles, and
  // what everyone was like, with the member's bearer once the room is solved.
  const projector = useRoomPicks(
    party && shareApi !== null ? { apiBase: shareApi, gameId, bearer } : null,
    party && state.phase === "ready" ? state.ready.connection.store : null,
  );

  if (state.phase === "loading") {
    const known = standing(gameId);
    return (
      arrival?.still ?? (
        <LoadingGameShell
          inShell={inShell}
          form={
            // An ask waits only in a room being solved (design/solve/ASKING.md A18).
            known === "ongoing" || (known === null && headed !== undefined)
              ? "solving"
              : known === null
                ? "board"
                : "finished"
          }
        />
      )
    );
  }
  if (state.phase === "needs-auth") {
    // A signed-out invitee on iOS almost never has the app: it is TestFlight-only in the beta era,
    // so install-first is the honest default. Lead with "Get the Crossy app", routing to the /ios
    // install page (which stays in the browser, since /ios is not an app-claimed Universal Link
    // path) and carrying the code so that page can offer a re-entry link once installed. The
    // crossy:// deep link is demoted to the quiet "already have it" escape hatch: Universal Links
    // do not fire for a same-domain Safari tap or an in-app browser (Discord), which is exactly
    // where this page loads, so an existing user needs the custom scheme to reach the app they
    // already installed. Everyone else signs in on the web below. The install button shows for
    // every iOS visitor; the deep link stays null without a code, hiding only the "already have it"
    // link (never a dead one), and off iOS the whole block is absent.
    const isIos = isAppleMobile(navigator.userAgent, navigator.maxTouchPoints);
    const iosUrl = buildIosAppUrl({ code: params.get("code") });
    const appLink = isIos
      ? buildAppLink({
          gameId,
          code: params.get("code"),
        })
      : null;
    // The words under the heading say only what the buttons below offer: watching as a guest is
    // mentioned where the guest path is there.
    const inviteBody = !state.invited
      ? Copy.join.invite.bodyWithoutCode
      : guestPathReady(config, true)
        ? Copy.join.invite.bodyGuest
        : Copy.join.invite.body;
    const invite = (
      <>
        <SceneIntro title={Copy.join.invite.title} body={inviteBody} />
        <SceneControls>
          {isIos && (
            <div className="mb-1.5 flex flex-col gap-2.5">
              {/* Install-first leads, in ink: the only gold on the page is his cell. The
                  sign-in buttons step down a tier below it, so the screen keeps one primary. */}
              <Button
                asChild
                variant="inverse"
                size="lg"
                className={SIGN_IN_CTA}
              >
                <a href={iosUrl}>{Copy.join.invite.getApp}</a>
              </Button>
              {/* Quiet escape hatch for people who already installed it (only when a code is
                  present, so the crossy:// deep link is never dead). */}
              {appLink !== null && (
                <a href={appLink} className={cn(QUIET_LINK, "self-start")}>
                  {Copy.join.invite.openApp}
                </a>
              )}
              {/* The system's dashed rule carries the fork: get the app, or solve here. */}
              <div className="flex items-center gap-3" aria-hidden>
                <Divider className="m-0 flex-1" />
                <span className="text-caption text-text-subtle">
                  {Copy.join.invite.orWeb}
                </span>
                <Divider className="m-0 flex-1" />
              </div>
            </div>
          )}
          <SignInButtons
            identity={identity}
            config={config}
            allowGuest={state.invited}
            align="start"
            providerTone={isIos ? "secondary" : "primary"}
          />
        </SceneControls>
      </>
    );
    return inShell ? (
      <ShellGate>
        <div className="enter flex flex-col gap-6">{invite}</div>
      </ShellGate>
    ) : (
      <SceneShell page="invite" onHome={() => navigate("/")}>
        {invite}
      </SceneShell>
    );
  }
  if (state.phase === "error") {
    // In the shell, the Router takes it from here (onWontOpen, in the layout pass: nothing paints).
    if (handsUp) return null;
    return (
      <WontOpen
        message={state.message}
        params={params}
        navigate={navigate}
        onRetry={state.retry === true ? retry : undefined}
      />
    );
  }
  // The projector screen shares the whole loader above (auth, self-join, the live store), then
  // renders read-only: no LiveGame, so there is no key handler, cursor relay, or upgrade path.
  const { ready } = state;
  const ofRoom = (leaf: string) =>
    authedFetch(bearer, `${ready.apiBase}/games/${ready.gameId}/${leaf}`);
  const picture = (hash: string) => ofRoom(`pictures/${hash}`);
  const pictured = (room: ReactNode) => (
    <BoardArtProvider puzzle={ready.puzzle} read={picture}>
      <EndingProvider
        ask={() => ofRoom("ending")}
        read={picture}
        grid={ready.puzzle}
      >
        {room}
      </EndingProvider>
    </BoardArtProvider>
  );
  if (party) {
    return pictured(
      <PartyTv
        store={state.ready.connection.store}
        puzzle={state.ready.puzzle}
        gameId={state.ready.gameId}
        code={state.ready.code}
        name={state.ready.name}
        solvedShareLink={solvedShareLink}
        titles={projector.titles}
        personalities={projector.personalities}
        // Leaving party mode drops ?party=1 and lands back on the interactive game, the exit
        // side of the same toggle the sidebar menu opens.
        onExit={() =>
          navigate(togglePartyHref(state.ready.gameId, params, false))
        }
      />,
    );
  }
  return pictured(
    <LiveGame
      ready={ready}
      identity={identity}
      turnstileSiteKey={config.turnstileSiteKey}
      navigate={navigate}
      inShell={inShell}
      params={params}
      arrival={arrival}
      headed={headed}
      opens
    />,
  );
}

/** A room that won't open: the Lost Plinth page, him with no cell beside him, for everyone. Signed
 * in, the Router shows it in the sidebar shell's place: with no board, there is nothing to keep the
 * shell for. `onRetry` is present when the failure may pass (the network, the server, never a
 * 404): Try again leads, and Back to start steps down beside it. */
export function WontOpen({
  message,
  params,
  navigate,
  onRetry,
}: {
  message: string;
  params: URLSearchParams;
  navigate: Navigate;
  onRetry?: (() => void) | undefined;
}) {
  const offline =
    message === Copy.common.errors.network || navigator.onLine === false;
  return (
    <LostPlinth
      kind={lostKind({ retryable: onRetry !== undefined, offline })}
      title={Copy.join.failed.title}
      body={message}
      retry={
        onRetry !== undefined
          ? { label: Copy.join.failed.retry, onClick: onRetry }
          : undefined
      }
      back={{
        label: Copy.join.failed.back,
        onClick: () => navigate(homeHref(params)),
      }}
      page={{ onHome: () => navigate("/") }}
    />
  );
}

/** The gate frame in the signed-in shell: the sidebar is the chrome, so the gate centers in the
 * content frame. Standalone (signed out, the projector screen) the gates wear the Scene. */
function ShellGate({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative h-full flex items-center justify-center px-4 py-6 overflow-y-auto">
      {/* The sidebar toggle, anchored top-left like the other in-shell surfaces. */}
      <div className="absolute left-3 top-3 hidden md:block">
        <SidebarTrigger />
      </div>
      <div className="w-full max-w-[28rem] pb-9">{children}</div>
    </main>
  );
}

/**
 * The pre-REST loading treatment (item 4): the same framed game shell the live game
 * uses (panel chrome, and the solve page's frame, which places everything by the window and the
 * grid's size alone), filled with
 * quiet placeholder blocks instead of a centered card. No geometry is known yet, so the
 * board area is a square shimmer; when REST lands, LiveGame renders the real grid at its
 * true geometry, and the chrome rows here match the live rows height for height, so only
 * the placeholders change, not the frame. No spinner. In the shell it fills the same
 * content frame the live game will, so nothing jumps when it settles.
 *
 * The clue's band, the clues and the reactions are a solve's, so they are drawn only for a room known to
 * be being solved. A finished one has its column's place, and one nobody has spoken for its board alone.
 */
function LoadingGameShell({
  inShell,
  form,
}: {
  inShell: boolean;
  form: "solving" | "finished" | "board";
}) {
  const wideKeys = useOpensWithKeys() && form !== "finished";
  return (
    <div
      className={`${inShell ? "h-full md:p-3 md:pl-0" : "h-dvh md:p-4"} flex flex-col overflow-hidden bg-background`}
    >
      <div
        className="relative flex-1 min-h-0 flex flex-col bg-panel overflow-hidden md:border md:border-border md:rounded-3 md:shadow-sm"
        aria-busy="true"
        aria-label={Copy.join.opening}
      >
        {/* GameToolbar's resting geometry: the same row and the same fixed holds, so the swap
            to the live room holds the chrome row and everything in it still. */}
        <GameToolbarSkeleton />

        <SolveFrame
          shape={LOADING_SHAPE}
          keys={wideKeys ? "standing" : undefined}
          data-bare={form === "solving" ? undefined : ""}
        >
          {/* The live band itself in its loading form: the strip on a desk, the bar on a phone. */}
          <div data-place="band">
            <ClueStrip clue={undefined} loading />
            <ClueBar
              clue={undefined}
              loading
              onOpen={() => {}}
              onPrev={() => {}}
              onNext={() => {}}
            />
          </div>
          {/* The board's square at the default 15 by 15 (its cap and its scroll floor), the
              geometry most rooms have; then the tray's row, so the board stands where the
              live room's will. */}
          <div
            data-place="stage"
            className="board-stage h-full min-h-0 overflow-hidden p-3 flex flex-col"
          >
            <div
              data-place="board"
              className="board-fit board-scroll"
              style={{ aspectRatio: "1 / 1" }}
            >
              <Skeleton className="w-full h-full rounded-2" />
            </div>
            <div data-place="tray" className={TRAY_ROW} aria-hidden>
              <Skeleton className="rounded-3">
                <ReactionTray
                  options={DEFAULT_RESOLVED_REACTION_SET.options}
                  onReact={() => {}}
                  disabled
                  className="invisible"
                />
              </Skeleton>
            </div>
          </div>
          <ClueColumnsLoading />
          {form === "finished" && (
            <div className="er-column max-md:hidden" data-place="story" />
          )}
        </SolveFrame>
        {/* On a wide touchscreen the keys take their room from the board, so they stand here from the
            first frame. A phone's board reads their height from the sheet (styles.css). */}
        {wideKeys && (
          <Keyboard
            onKey={() => {}}
            disabled
            rebus={{ open: false, onPress: () => {} }}
            wide
          />
        )}
      </div>
    </div>
  );
}
const LOADING_SHAPE = blankShape();

/** Where the clues go, in the command menu: the second path to the pictures in your own panel. */
function LayoutCommands({ heading }: { heading: string }) {
  const asked = useAsked();
  const layouts = useLayouts();
  const hold = asked === null ? null : holdOf(asked);
  return (
    <Commands
      commands={layoutCommands({
        heading,
        mac: isMacPlatform(navigator.userAgent),
        kept: hold === null ? null : layouts[hold],
        keys: (asked?.keys ?? 0) > 0,
        set: (part) => hold !== null && layoutStore.set(hold, part),
      })}
    />
  );
}

const NOBODY: readonly StackMember[] = [];

/** The interactive room, once its store is ready. Exported for the flare lab (demo/FlareLab.tsx),
 * which mounts it on a synthetic store. */
export function LiveGame({
  ready,
  identity,
  navigate,
  inShell,
  params,
  arrival,
  turnstileSiteKey,
  headed,
  opens = false,
}: {
  ready: Ready;
  identity: Identity;
  /** The captcha's key, for a guest who signs in with an email code. */
  turnstileSiteKey?: string | undefined;
  navigate: Navigate;
  inShell: boolean;
  params: URLSearchParams;
  arrival?: Arrival | undefined;
  /** The clue to open on, which somebody asked the reader about. */
  headed?: Headed | undefined;
  /** The room opens stepped back, with everyone round the board (around/), while it is being solved. Off in the labs, and over a
   * waiting room's board, where everybody has been looking at each other. */
  opens?: boolean;
}) {
  const { connection, puzzle, apiBase, gameId, code, name } = ready;
  const store = connection.store;
  // The same REST bearer the loader built: the role upgrade rides the authedFetch seam so a stale
  // access token gets one refresh-and-retry (INV-11) instead of silently failing the upgrade. The
  // `?token=` override keeps its fixed token and no-op refresh (useBearer, ui/useResource).
  const bearer = useBearer(identity, params.get("token"));
  const grid: Grid = useMemo(
    () => ({ cols: puzzle.cols, rows: puzzle.rows, blocks: puzzle.blocks }),
    [puzzle],
  );

  const asked = useMemo(
    () =>
      headed === undefined
        ? undefined
        : [...puzzle.acrossClues, ...puzzle.downClues].find(
            (clue) => clueKey(clue) === clueKey(headed),
          ),
    [headed, puzzle],
  );
  const [selection, setSelection] = useState<Selection>(() =>
    asked === undefined
      ? initialSelection(grid, arrival?.start)
      : clueClick(asked),
  );
  const [flashes, setFlashes] = useState<ReadonlyMap<number, FlashEntry>>(
    new Map(),
  );
  const [role, setRole] = useState<Role>(ready.role);
  const [upgrading, setUpgrading] = useState(false);
  const [upgradeFailed, setUpgradeFailed] = useState<string | null>(null);
  // Guests can never hold solver (server FULL_ACCOUNT_REQUIRED). blockedByAccount also flips on
  // for a stale client the server refuses, so the sign-in gate replaces a raw error in that race.
  const [blockedByAccount, setBlockedByAccount] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Pencil mode (D33): local to this room, off every time it opens (LiveApp is keyed by the game),
  // and never persisted, so a forgotten toggle can never grey a later solve.
  const [pencilMode, setPencilMode] = useState(false);
  // The clue panel's tab, live only once the room is completed. Null while solving (no tab); on the
  // completion edge it defaults to "analysis" (the solve is the reading that matters now), and the
  // player can flip to the unchanged Clues in one tap. Held here so the rail, the sheet, and the dock
  // share one selection across breakpoints.
  const [panelTab, setPanelTab] = useState<PanelTab>("analysis");
  // Personal navigation prefs (settings slice 1): read the shared client-local choice so a
  // change in Settings steers the cursor live, no reload. Defaults reproduce today's behavior.
  const { prefs: navPrefs } = useNavPrefs();
  const flashNonce = useRef(0);
  const gridRef = useRef<HTMLDivElement>(null);
  // The room's own frame: everyone stands round the board in it (around/).
  const frameRef = useRef<HTMLDivElement>(null);
  // The completed mosaic's own focus target: the interactive grid and the mosaic can both be
  // mounted at once (the Clues tab keeps the grid alive while the mosaic hides), so the mosaic
  // cannot share gridRef and needs its own to take keyboard focus on a cell click.
  const mosaicRef = useRef<HTMLDivElement>(null);
  // The board's stage: on a phone it scrolls, and follows the square you are on (boardFollow.ts).
  const stageRef = useRef<HTMLDivElement>(null);
  useBoardFollow(stageRef, grid, selection.cell, selection.direction);
  // Cursor relay throttle (PROTOCOL.md §9): a leading send plus one coalesced trailing send,
  // capped at 10/s. `selectionRef` carries the latest selection to a pending trailing send.
  const cursorLastSentRef = useRef(0);
  const cursorTrailRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectionRef = useRef(selection);

  const version = useSyncExternalStore(store.subscribe, store.getVersion);
  // Ephemeral reactions (Wave 7.3): a transient sprite model kept entirely outside the sequenced
  // store, plus the tray/HUD/key wiring. Reactions are role `any` (spectators cheer too, §9), so
  // this is not gated on role; the store refuses a react while `connecting`, and the tray below
  // stands disabled until synced (it is drawn from the first frame so its arrival moves nothing).
  // Legal in any status, so a completed board still reacts.
  // The five the tray, ring, and keys offer are the personal set (Wave 8.4, §12), resolved live
  // from the session: a Settings save applies here with no reload.
  const reactionSet = usePersonalReactionSet(identity);
  // A completed board takes the finish spam: a held reaction streams more and more (§9).
  const reactions = useReactions(
    store,
    reactionSet,
    store.status === "completed",
  );
  const frozen = store.status !== "ongoing";
  // Post-REST, pre-welcome: the store is `connecting`, so the real grid renders at its
  // true geometry with empty cells but de-emphasized, and input is locked until the first
  // snapshot makes it live (item 3/4). `connecting` is only ever the pre-first-welcome
  // state, so this reads as "have we synced once"; a later drop goes `reconnecting`.
  const awaitingFirstSync = store.sync === "connecting";
  // Opened on a room nobody has said is being solved: the board alone, until the welcome says. So does a
  // browser that opted out of the endgame, whose finished board is drawn from what the welcome brings.
  const endgameOn = useMemo(() => !endgameOptedOut(params), [params]);
  const bare =
    awaitingFirstSync &&
    arrival === undefined &&
    ((ready.unsaid === true && headed === undefined) ||
      (store.status === "completed" && !endgameOn));
  // Who is who: from the welcome, or from the first answer for a room that is over.
  const whoIsKnown = !awaitingFirstSync || store.participants.length > 0;
  // The time of a room that is over, or may be, comes with the welcome.
  const timeUnknown = bare || (awaitingFirstSync && frozen);
  // The status pill renders only after a non-live sync state has held past the grace window, so a
  // routine edge proxy cycle (recovery ~200ms) never flashes it; it hides the instant we recover.
  // The two non-live states collapse to one boolean here, so a resyncing <-> reconnecting bounce
  // shares a single grace timer.
  const showReconnectPill = useDelayedFlag(
    store.sync === "resyncing" || store.sync === "reconnecting",
    RECONNECT_OVERLAY_GRACE_MS,
  );
  const isSpectator = role === "spectator";
  const wideKeys = useWideKeys();
  /** The on-screen keys of a wide screen are this person's here, while there is something to type. */
  const typesHere = wideKeys.shown && !isSpectator;
  const pencilShown = pencilOffered({
    status: store.status,
    spectator: isSpectator,
  });
  // The mode only means something where someone can type; a finished room or a spectator reads off.
  const pencilOn = pencilShown && pencilMode;
  const pencilToggle = useMemo(
    () => ({ on: pencilOn, onToggle: () => setPencilMode((on) => !on) }),
    [pencilOn],
  );
  // A guest (or a client the server refused) cannot upgrade: show the sign-in deal, not the tap.
  const needsFullAccount = ready.isAnonymous || blockedByAccount;

  useEffect(() => {
    gridRef.current?.focus();
  }, []);

  const isDark = useTheme().theme === "dark";

  useEffect(
    () =>
      store.subscribeFlash(({ cell, by }) => {
        const color = boardColor(store.participants, by, isDark);
        flashNonce.current += 1;
        const nonce = flashNonce.current;
        setFlashes((prev) => new Map(prev).set(cell, { color, nonce }));
      }),
    [store, isDark],
  );

  // Opened by pressing home's card (design/solve/ASKING.md A18, A19): once the letters are here, the
  // cursor is on the clue's first empty square, or its first, with a word that the clue is filled in where it
  // was not when it was asked about.
  const arrived = useRef(asked === undefined);
  useLayoutEffect(() => {
    if (awaitingFirstSync || arrived.current || asked === undefined) return;
    arrived.current = true;
    if (store.status !== "ongoing") return;
    const letters = new Set(
      asked.cells.filter((cell) => store.renderValue(cell) !== null),
    );
    setSelection({
      cell: firstEmpty(asked, letters),
      direction: asked.direction,
    });
    if (headed?.wasFilled !== true && clueFilled(asked, letters))
      toast({
        id: "ask",
        tone: "neutral",
        message: Copy.asking.arrived.filledIn({ label: clueName(asked) }),
      });
  }, [awaitingFirstSync, asked, headed, store]);

  // Broadcast the local cursor to the room whenever the selection (cell or direction) changes in
  // the live game (PROTOCOL.md §9). Leading send plus a coalesced trailing send caps it at 10/s;
  // the store refuses it while `connecting`, holds it while `reconnecting` and re-sends the newest
  // after every reconnect welcome, and this is the live path only, so the demo boards
  // never send. Spectators have no cursor and never send one (PROTOCOL.md §5: spectator cursors
  // suppressed client-side by default); on an upgrade to solver the effect re-runs and the fresh
  // selection flushes at once. Cursors are ephemeral, so this never touches store or render state.
  useEffect(() => {
    selectionRef.current = selection;
    if (awaitingFirstSync || isSpectator) return;
    const CAP_MS = 100; // at most 10 moveCursor per second
    const flush = (): void => {
      cursorLastSentRef.current = Date.now();
      store.moveCursor(
        selectionRef.current.cell,
        selectionRef.current.direction,
      );
    };
    const since = Date.now() - cursorLastSentRef.current;
    if (since >= CAP_MS) {
      flush();
    } else if (cursorTrailRef.current === null) {
      cursorTrailRef.current = setTimeout(() => {
        cursorTrailRef.current = null;
        flush();
      }, CAP_MS - since);
    }
  }, [selection, awaitingFirstSync, isSpectator, store]);

  // Drop a pending trailing cursor send on unmount.
  useEffect(
    () => () => {
      if (cursorTrailRef.current !== null) clearTimeout(cursorTrailRef.current);
    },
    [],
  );

  const onFlashEnd = useCallback((cell: number, nonce: number) => {
    setFlashes((prev) => {
      if (prev.get(cell)?.nonce !== nonce) return prev;
      const next = new Map(prev);
      next.delete(cell);
      return next;
    });
  }, []);

  const fills = useMemo(() => {
    void version;
    const map = new Map<number, string>();
    for (let cell = 0; cell < puzzle.cols * puzzle.rows; cell += 1) {
      const value = store.renderValue(cell);
      if (value !== null) map.set(cell, value);
    }
    return map;
  }, [store, version, puzzle]);

  // The ones written by hand (D54), for every board of this room: a friend's in their colour, this person's in ink.
  const handColor = useCallback(
    (userId: string) =>
      userId === store.selfUserId
        ? null
        : friendsInk(boardColor(store.participants, userId, isDark)),
    [store, store.participants, store.selfUserId, isDark],
  );
  const hands = useRoomHands(
    store,
    version,
    puzzle.cols * puzzle.rows,
    handColor,
  );

  // A pencil letter is a letter: it counts as filled for navigation like ink (D33).
  const filled = useMemo(() => new Set(fills.keys()), [fills]);

  const pencil = useMemo(() => {
    void version;
    return pencilCells(store, puzzle.cols * puzzle.rows, store.status);
  }, [store, version, puzzle]);

  // The standing room-check marks, overlay-suppressed (PROTOCOL.md §10, R6): a cell with a
  // pending optimistic entry renders the overlay, not the mark. Suppression is display only;
  // the store's set is untouched and heals back if the pending command dies.
  const checkMarks = useMemo(() => {
    void version;
    return visibleCheckMarks(store.checkedWrongCells, store.overlay);
  }, [store, version]);
  // The marked puzzle is built AFTER voteView below, so a passed reveal can hold each standing red
  // mark back until its own gold wash lands (the spoil fix); see markedPuzzle.

  // The check row's gate, derived from SEQUENCED state only (R9), matching the server's own
  // grid-full gate: a just-typed optimistic letter leaves the row disabled for a beat.
  const emptyCount = useMemo(() => {
    void version;
    return emptyPlayableCount(
      puzzle.cols * puzzle.rows,
      puzzle.blocks,
      (cell) => store.sequencedValue(cell),
    );
  }, [store, version, puzzle]);

  // The confirmed check (R2): re-derive fullness from the store at the confirm tap — not from
  // the render-time prop — so a teammate emptying a cell between render and confirm falls back
  // quietly (the dialog closes, the row is already disabled again). If the server still
  // rejects, the store's rejection path is a silent no-op by design.
  const requestCheck = useCallback((): boolean => {
    const empty = emptyPlayableCount(
      puzzle.cols * puzzle.rows,
      puzzle.blocks,
      (cell) => store.sequencedValue(cell),
    );
    if (empty > 0) return false;
    store.checkPuzzle();
    return true;
  }, [store, puzzle]);

  // The check-vote surface (PROTOCOL.md §6, §10; D32). The store owns the vote; this view owns the
  // ceremony (the Proscenium, the chips, the reveal). Solo detection keeps the confirm dialog and
  // suppresses all vote chrome for the auto-pass; a real vote drives the whole surface.
  const voteView = useCheckVote({
    store,
    selfUserId: store.selfUserId,
  });
  const solo = useMemo(() => {
    void version;
    return isSoloElector(store.participants, store.selfUserId);
  }, [store, version]);
  // A real (non-solo) vote is open: gate the propose control (a fresh proposal needs a fresh hold).
  const voteOpen = voteView.active && voteView.phase === "open";

  // The grid's marks. During a passed reveal (non-reduced) the hook hands back the wrong cells that
  // have washed in so far; the rest of the standing red is held so the gold wash never plays over
  // already-red cells (the spoil fix). Otherwise the standing marks paint as usual. Only the grid
  // takes the marked puzzle: other consumers key memos off `puzzle`, whose identity must not churn.
  const displayMarks = useMemo(() => {
    const revealed = voteView.revealedWrongCells;
    if (revealed === null) return checkMarks;
    const gated = new Set<number>();
    for (const cell of checkMarks) if (revealed.has(cell)) gated.add(cell);
    return gated;
  }, [checkMarks, voteView.revealedWrongCells]);
  const markedPuzzle = useMemo(
    () => ({ ...puzzle, wrong: displayMarks }),
    [puzzle, displayMarks],
  );

  const presence = useMemo(() => {
    void version;
    return boardPresence(
      store.cursors.values(),
      store.participants,
      store.selfUserId,
      isDark,
    );
  }, [store, version, isDark]);

  const members: StackMember[] = useMemo(() => {
    void version;
    return store.participants.map((p) => ({
      userId: p.userId,
      name: p.displayName,
      initial: initialOf(p.displayName),
      avatarUrl: p.avatarUrl,
      color: p.color,
      connected: p.connected,
      role: p.role,
    }));
  }, [store, version]);

  // The solving-now roster: teammates read from the store's best-effort cursors, self
  // from the local selection (fresher than the store's echo). Spectating self has no
  // cursor, so it contributes no row.
  const roster = useMemo(() => {
    void version;
    return buildRoster({
      participants: store.participants,
      cursors: store.cursors,
      selfUserId: store.selfUserId,
      selfSelection: isSpectator ? null : selection,
      across: puzzle.acrossClues,
      down: puzzle.downClues,
    });
  }, [store, version, isSpectator, selection, puzzle]);

  // Presence in the lists: the same roster, re-keyed by clue so each clue row can mark itself
  // with the teammates on it. Self is dropped (your row is already amber), so a solo game and a
  // room where only you have a resolvable cursor both yield an empty map and unchanged rows.
  const presenceByClue = useMemo(() => cluePresence(roster), [roster]);

  // The solving-now slot for the rail and the dock. Pre-welcome the roster is always empty
  // (participants ride the first snapshot), so mounting the real block then would shove the
  // clue lists down the moment people load. Instead the placeholder stands at the block's
  // exact geometry, sized from the REST membership snapshot: rows for the host and solver
  // members (the roster's single-row regime, GROUP_PAST), the watching line when other
  // members spectate, nothing at all for a solo room.
  const otherMembers = ready.members.filter(
    (m) => m.userId !== ready.selfId,
  ).length;
  const solvingNow =
    awaitingFirstSync && otherMembers > 0 ? (
      <SolvingNowPlaceholder
        solverRows={Math.min(
          ready.members.filter((m) => m.role !== "spectator").length,
          GROUP_PAST,
        )}
        watching={ready.members.some(
          (m) => m.role === "spectator" && m.userId !== ready.selfId,
        )}
      />
    ) : awaitingFirstSync ? null : (
      <SolvingNow roster={roster} onGoTo={goToTeammate} />
    );

  const applyMutations = useCallback(
    (mutations: readonly Mutation[]) => {
      for (const mutation of mutations) {
        if (mutation.type === "placeLetter") {
          store.placeLetter(
            mutation.cell,
            mutation.value,
            undefined,
            mutation.pencil === true,
          );
        } else {
          store.clearCell(mutation.cell);
        }
      }
    },
    [store],
  );

  // The rebus entry (design/solve/REBUS.md): several letters composed for one square in a lens
  // beside it. Only where this person can type: a solver or host, synced, in an ongoing room (R4);
  // anything else closes an open entry without writing (R17).
  const rebus = useRebusEntry({
    env: () => ({
      grid,
      filled,
      selection,
      frozen,
      prefs: navPrefs,
      pencil: pencilOn,
    }),
    values: fills,
    enabled: !isSpectator && !awaitingFirstSync && !frozen,
    apply: applyMutations,
    select: setSelection,
    togglePencil: () => setPencilMode((on) => !on),
  });

  // Back at the board, from everyone round it. Whatever moves on the board does this.
  const atBoard = useRef(() => {});
  const handleKey = useCallback(
    (key: string, shift: boolean, repeat = false): boolean => {
      // Lock input until the first welcome: the store also refuses mutations while
      // `connecting` (defense in depth), but swallowing the key here keeps the selection
      // from advancing over a board that has no authoritative state yet.
      if (isSpectator || awaitingFirstSync) return false;
      // An open rebus entry, or a key that opens one, comes first (REBUS.md R3, R11 to R13).
      if (rebus.key(key, shift, repeat)) {
        atBoard.current();
        return true;
      }
      const effect = keyEffect(
        { grid, filled, selection, frozen, prefs: navPrefs, pencil: pencilOn },
        key,
        shift,
      );
      if (effect === null) return false;
      if (effect.togglePencil === true) setPencilMode((on) => !on);
      applyMutations(effect.mutations);
      setSelection(effect.selection);
      atBoard.current();
      return true;
    },
    [
      isSpectator,
      awaitingFirstSync,
      grid,
      filled,
      selection,
      frozen,
      navPrefs,
      pencilOn,
      rebus,
      applyMutations,
    ],
  );

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>): void {
    wideKeys.tell({
      kind: "key",
      key: e.key,
      plain: isPlainKey(e),
      trusted: e.nativeEvent.isTrusted,
    });
    asks.touched(e.key);
    // The menu of the clue the cursor is on (design/solve/ASKING.md A5). Before the gate below, since some
    // keyboards make the character with Option or AltGr.
    if (asks.keyDown(e)) {
      e.preventDefault();
      return;
    }
    if (!isPlainKey(e)) return;
    // The call key (design/solve/FLARE.md F6): held, it calls the room to your word. It takes Enter
    // and nothing else, so every other key types as if no call were showing (F13). Pressed with a rebus
    // entry open it writes the entry (REBUS.md R12); its repeats stay here, where they do nothing, so
    // one press never writes twice, nor calls once the entry has closed.
    if ((rebus.entry === null || e.repeat) && flare.keyDown(e.key, e.repeat)) {
      e.preventDefault();
      return;
    }
    // Reaction keys run first (the `/` leader, mapped fire, `?`/`!` direct keys, and a captured
    // key's held repeats), once synced and off the mosaic. An unmapped key inside the HUD returns
    // false, so it falls through to the letter handler below and never gets swallowed (Wave 7.3).
    if (
      !awaitingFirstSync &&
      reactions.handleKeyDown(e.key, selection.cell, e.repeat)
    ) {
      atBoard.current();
      e.preventDefault();
      return;
    }
    if (handleKey(e.key, e.shiftKey, e.repeat)) e.preventDefault();
  }

  function onKeyUp(e: React.KeyboardEvent<HTMLDivElement>): void {
    // Releases a mapped key captured by a HUD fire back to normal typing (owner ruling
    // 2026-07-14). Unconditional: a release must land even if sync state changed mid-hold.
    if (flare.keyUp(e.key)) return;
    reactions.handleKeyUp(e.key);
  }

  function onCellClick(cell: number): void {
    if (around.pinching()) return;
    gridRef.current?.focus();
    // A click on the square being composed keeps its value to add to (REBUS.md R18); a click
    // anywhere else writes the entry first (R13).
    if (rebus.entry !== null && cell === rebus.entry.cell) {
      rebus.keep();
      return;
    }
    rebus.leave();
    const next = cellClick(grid, selection, cell);
    if (next !== null) setSelection(next);
  }

  // The completed mosaic's click path: identical selection logic to onCellClick (blocks return null,
  // the same cell toggles axis, INV-4 keeps it mutation-free), but focus goes to the mosaic wrapper
  // so the keyboard aim keeps working after a click. The selection change relays moveCursor through
  // the effect above, exactly as the live grid does (PROTOCOL.md §9), so the tray and HUD anchor
  // their reaction to wherever you last aimed on the finished board.
  function onMosaicCellClick(cell: number): void {
    mosaicRef.current?.focus();
    const next = cellClick(grid, selection, cell);
    if (next !== null) setSelection(next);
  }

  function stepClue(direction: "forward" | "backward"): void {
    const target = tabTarget(
      grid,
      selection.direction,
      selection.cell,
      direction,
      filled,
      navPrefs,
    );
    rebus.leave();
    atBoard.current();
    setSelection({ cell: target.cell, direction: target.direction });
    gridRef.current?.focus();
  }

  function jumpToClue(clue: Clue): void {
    rebus.leave();
    atBoard.current();
    setSelection(clueClick(clue));
    gridRef.current?.focus();
  }

  // The roster's "Go to" action (jump-to-friend-cell): move the camera to a teammate's live
  // cursor, the same `setSelection` a clue-browser jump already drives (PROTOCOL.md §4, §9).
  // SolvingNow only calls this when `canJump` held at render time, but `entry.at` is re-checked
  // here too so a stale closure can never jump to a cursor that has since cleared.
  function goToTeammate(entry: SolverEntry): void {
    if (entry.at === null) return;
    rebus.leave();
    atBoard.current();
    setSelection({ cell: entry.at.cell, direction: entry.at.direction });
    gridRef.current?.focus();
  }

  async function upgrade(): Promise<void> {
    setUpgrading(true);
    setUpgradeFailed(null);
    try {
      // Ride the seam: a stale token 401s once, refreshes, and replays (INV-11), so an upgrade
      // near token expiry lands instead of failing silently.
      const res = await authedFetch(bearer, `${apiBase}/games/${gameId}/role`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role: "solver" }),
      });
      if (res.ok) {
        setRole("solver");
        gridRef.current?.focus();
        return;
      }
      // Defense for stale clients and races: the server refuses a guest with
      // FULL_ACCOUNT_REQUIRED (403). Swap the banner to the sign-in deal, never a raw error.
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 403 && body.error === "FULL_ACCOUNT_REQUIRED") {
        setBlockedByAccount(true);
        return;
      }
      setUpgradeFailed(Copy.common.errors.unknown);
    } catch {
      // Nobody heard. A signed-out bearer throws here too, and its room gives way to the sign-in page.
      setUpgradeFailed(Copy.common.errors.network);
    } finally {
      setUpgrading(false);
    }
  }

  function startSignIn(): void {
    setSigningIn(true);
    void identity
      .signInWithProvider("discord")
      .catch(() => setSigningIn(false));
  }

  function startAppleSignIn(): void {
    setSigningIn(true);
    void identity.signInWithProvider("apple").catch(() => setSigningIn(false));
  }

  const activeClue = clueOn(
    [...puzzle.acrossClues, ...puzzle.downClues],
    selection.direction,
    selection.cell,
  );
  const activeAcross =
    clueOn(puzzle.acrossClues, "across", selection.cell)?.number ?? null;
  const activeDown =
    clueOn(puzzle.downClues, "down", selection.cell)?.number ?? null;

  // Clues the active clue names ("See 42-Down", "17, 20, and 49 across", or the starred set),
  // keyed `${direction}-${number}` like the presence map so a list row looks itself up in O(1).
  // Resolution, existence filtering, and self-exclusion all live in clueRefs (D26); this memo
  // only caches the result per selection.
  const referenced = useMemo(
    () => referencedKeys(activeClue, puzzle.acrossClues, puzzle.downClues),
    [activeClue, puzzle],
  );

  // The board half of the reference cue: the same existence-filtered keys, resolved to the cells
  // those clues cover so CrosswordGrid can paint them faintly (DESIGN.md section 10).
  const referencedCellSet = useMemo(
    () => referencedCells(referenced, puzzle.acrossClues, puzzle.downClues),
    [referenced, puzzle],
  );

  // The people door's Go to: anyone with a live cursor, while the game is on (SolvingNow's rule). Going
  // is done as the room is when it is pressed, which may have an entry open that the roster knows nothing of.
  const go = useLatest(goToTeammate);
  const goTo = useMemo(() => {
    const targets = new Set<string>();
    if (store.status === "ongoing") {
      for (const s of roster.solvers) {
        if (!s.self && s.at !== null) targets.add(s.userId);
      }
    }
    return {
      targets,
      run: (userId: string) => {
        const entry = roster.solvers.find((s) => s.userId === userId);
        if (entry !== undefined) go.current(entry);
      },
    };
  }, [roster, store.status, go]);

  const elapsed = useRoomClockSeconds({
    firstFillAt: store.firstFillAt,
    completedAt: store.completedAt,
    abandonedAt: store.abandonedAt,
    stats: store.stats,
  });
  // `name` and `code` are API-preferred with a URL-param fallback (resolved in the loader), so
  // the title and the share popover work without the current URL carrying `?name=`/`?code=`.
  const title = roomTitle(name, puzzle.cols, puzzle.rows);
  const shareUrl = buildShareUrl({ code });

  const [printOpen, setPrintOpen] = useState(false);
  const printed = useMemo(
    (): PageWords => ({
      title: ready.puzzleTitle ?? title,
      byline: pageByline(ready.puzzleAuthor, ready.puzzleFrom ?? null),
      copyright: puzzle.copyright ?? null,
      // Only a puzzle made here is passed on with its page, and only while the room can be joined to solve.
      link:
        ready.puzzleFrom?.kind === "crossy" && store.status === "ongoing"
          ? shareUrl
          : null,
    }),
    [ready, title, puzzle, store.status, shareUrl],
  );

  const boardCompleted = store.status === "completed";
  // The mosaic is the Analysis tab's board treatment; the Clues tab shows the plain solved board so
  // reviewing a clue highlights its answer on the grid. The mosaic stays mounted whenever completed
  // (hidden on the Clues tab), so its bloom plays once on the finish and a tab flip never re-fires it.
  const showMosaic = boardCompleted && panelTab === "analysis";
  // The bloom plays on a finish seen live in THIS session: the board live and ongoing, then
  // completed (iOS's CelebrationGate). Latched on the persistent LiveGame (not the mosaic, which
  // mounts only once completed). A reload or revisit opens ongoing and connecting until the first
  // welcome says completed, so it lands on the settled wash with no re-bloom (INV-3). The same
  // bit gives the endgame its handover: a room opened finished opens at rest.
  const bloomOnCompletion = useCompletionBloomEdge(
    store.status,
    store.sync === "live",
  );
  // The header mark's lamp (crosstopher/roomLamp.ts): in a signed-in room its gold cell goes grey
  // while the room is reconnecting and relights when it is back, never on the page's first connect.
  // Leaving the room relights it.
  const sync = store.sync;
  useEffect(() => {
    if (inShell) roomLamp.feed(sync);
  }, [inShell, sync]);
  useEffect(() => () => roomLamp.leave(), []);
  // The header mark's join blink (crosstopher/joinBlink.ts): another person joining the room opens
  // his eyes for a second. Only presence notices count, never the roster a snapshot brings. He is
  // one character: a blink while he is up on the board is dropped, and a finish cuts a blink short
  // (crosstopher/spotlight.ts).
  const reduceMotion = useReducedMotion();
  // Calling the room (design/solve/FLARE.md): the button and key, the line over the reaction row,
  // the marks and the duck on the board. Only going or coming back moves your cursor (F12, F13).
  const selfParticipant = store.participants.find(
    (p) => p.userId === store.selfUserId,
  );
  const flare = useLiveFlare({
    store,
    puzzle,
    role,
    cursor: selection,
    ownWord: activeClue?.cells ?? [],
    // Going to a call writes an open rebus entry first, as every move does (REBUS.md R13).
    moveTo: (next) => {
      rebus.leave();
      setSelection(next);
    },
    boardRef: gridRef,
    boardShown: !sheetOpen,
    isDark,
    reduced: reduceMotion,
    self: {
      initial: initialOf(selfParticipant?.displayName ?? ""),
      color: selfParticipant?.color ?? null,
    },
    onSent: (word) => asks.called(word),
  });
  // The board makes room for a clue that names another (design/solve/SALIENCE.md): friends and
  // stickers step back by half and the named entry comes forward, while you are on the clue.
  const own = useMemo(
    () => ({ cell: selection.cell, cells: activeClue?.cells ?? [] }),
    [selection.cell, activeClue],
  );
  const salience = useBoardSalience(
    {
      on: navPrefs.makeRoom,
      live: store.status === "ongoing",
      own,
      linked: referencedCellSet,
      friends: presence.size,
      called: flare.called,
    },
    reduceMotion,
  );
  const quiet = useRef(reduceMotion);
  quiet.current = reduceMotion;
  useEffect(() => {
    if (!inShell) return;
    const watch = new JoinWatch();
    return store.subscribePresence((p) => {
      const at = performance.now();
      const hush = quiet.current || document.hidden;
      if (
        watch.see(p, { self: store.selfUserId, at, quiet: hush }) &&
        spotlight.take(at, JOIN_BEAT_MS, "join", () => headerBlink.cut())
      )
        headerBlink.fire();
    });
  }, [inShell, store]);
  const goHome = (): void => navigate(homeHref(params));
  const admin = useMemo(
    () => ({ apiBase, gameId, bearer }),
    [apiBase, gameId, bearer],
  );
  // Asking one person about a clue, and being asked (design/solve/ASKING.md).
  const asks = useLiveAsks({
    store,
    puzzle,
    role,
    gameId,
    api: admin,
    guest: ready.isAnonymous,
    members,
    selfId: ready.selfId,
    filled,
    cursor: selection,
    word: activeClue,
    flare,
    boardShown: !sheetOpen,
    reduced: reduceMotion,
    moveTo: (next) => {
      rebus.leave();
      atBoard.current();
      setSelection(next);
    },
    focusBoard: () => gridRef.current?.focus({ preventScroll: true }),
    squareBox: (cell) =>
      gridRef.current
        ?.querySelector(`[data-square="${cell}"]`)
        ?.getBoundingClientRect() ?? null,
  });

  // The Analysis tab's data: fetch GET /games/{id}/analysis once the room is completed. The mosaic
  // already fetches the same (cached) endpoint for its owner map, so this is a cheap cache hit. Gated
  // on `boardCompleted` (an ongoing game has no analysis, and its trace would leak progress).
  const analysisSource = useMemo(
    () => ({ apiBase, gameId, bearer }),
    [apiBase, gameId, bearer],
  );
  // The endgame (design/post-game/ENDGAME.md) takes every finished room's body. A browser that
  // opted out (`?endgame=0`, endgame/optOut.ts; `?endgame=1` clears it) keeps today's Analysis
  // panel, its sheet, its titles and its share action, untouched below, until 18.7 retires them.
  const showEndgame = endgameOn && boardCompleted;
  // The finish, as crews see it: an invitation that follows this puzzle comes last in the log once
  // the titles are over, and the count never gives it away before (crews/FinishOffer.tsx).
  const [titlesPlaying, setTitlesPlaying] = useState(true);
  const completedAt = store.completedAt;
  const crewsDesk = useCrewsDesk();
  const roomCrew = useRoomCrew({
    apiBase,
    bearer,
    gameId,
    first: ready,
    firstIsOver: ready.wasOver === true,
    over: showEndgame && inShell && crewsDesk !== null,
  });
  const inviteCrew = useInviteCrew({
    room: {
      gameId,
      puzzle: puzzleName({
        title: ready.puzzleTitle,
        rows: puzzle.rows,
        cols: puzzle.cols,
      }),
      people: awaitingFirstSync ? NOBODY : members,
      crew: roomCrew.crew,
      over: store.status !== "ongoing",
    },
    you: ready.selfId,
    apiBase,
    bearer,
    onCrewIs: roomCrew.crewIs,
    readRoom: roomCrew.readAgain,
  });
  const finished = useMemo(
    () =>
      showEndgame && inShell && completedAt !== null && whoIsKnown
        ? {
            gameId,
            title: ready.puzzleTitle,
            completedAt,
            mask: maskOf(puzzle),
            people: withLate(members, roomCrew.members, completedAt),
            crew: roomCrew.crew,
          }
        : null,
    [
      showEndgame,
      inShell,
      completedAt,
      whoIsKnown,
      gameId,
      puzzle,
      members,
      ready.puzzleTitle,
      roomCrew.members,
      roomCrew.crew,
    ],
  );
  useStandAtFinish(finished, titlesPlaying);
  const shape = useMemo(() => shapeOf(puzzle), [puzzle]);
  const endgame = useEndgameData({
    source: analysisSource,
    enabled: showEndgame,
  });
  // The board the play log ends on, which is the one the welcome brings. One map for both, so nothing drawn
  // from it is drawn again when the welcome comes.
  const lastLetters = useMemo(
    () =>
      endgame.kind === "play" ? lettersLeft(endgame.keystrokes.events) : null,
    [endgame],
  );
  const endgameLetters =
    lastLetters !== null &&
    (awaitingFirstSync || sameLetters(lastLetters, fills))
      ? lastLetters
      : fills;
  // A TV showing the room stages the titles; this page stays quiet (endgame/titles/scene.ts).
  const tvInRoom = useTvInRoom(store);
  // What the puzzle ends with (art/ending/): asked for once the room is solved, and the finish of a page
  // that saw the last letter land waits for it, Crosstopher too.
  const ending = useEnding();
  const endingShow = useEndingShow();
  useEndingSound(tvInRoom);
  const landed = bloomOnCompletion && store.finalCell !== null;
  useEffect(() => {
    if (showEndgame) endingShow?.begin(landed ? Date.now() : null, tvInRoom);
  }, [endingShow, showEndgame, landed, tvInRoom]);
  const finishWaits =
    endingShow !== null && showEndgame && landed && ending.over === null;
  // The short piece a finish is heard with (finishSound/). It starts with the drawing, whenever that is; a
  // browser with no endgame draws at once.
  const finishStarts = useFinishSound({
    puzzle,
    solving: store.status === "ongoing" && store.sync === "live",
    landed: landed && boardCompleted,
    tvInRoom,
    endingHeard: ending.heard,
  });
  const drawsAtOnce = landed && boardCompleted && !showEndgame;
  useEffect(() => {
    if (drawsAtOnce) finishStarts();
  }, [drawsAtOnce, finishStarts]);
  // The endgame's clock in the toolbar's time pill: the solve time of the moment its board
  // shows, or null for the room's own final time. Read only while the endgame is drawn.
  const [endgameClock, setEndgameClock] = useState<number | null>(null);

  // Everyone round the board (around/): the people in the room, and your colour.
  const remove = useRemove(admin);
  const hostHere = isHost(members, ready.selfId);
  const analysis = useGameAnalysis({
    source: analysisSource,
    // A room drawing the endgame reads nothing from the bundle, but for someone without the
    // keystrokes: who placed each square, to light one person's (endgame/personalities).
    enabled: boardCompleted && (!showEndgame || endgame.kind === "list"),
  });
  const owners = useMemo(
    () =>
      analysis.status === "ready"
        ? new Map(
            Object.entries(analysis.bundle.owners).map(([cell, id]) => [
              Number(cell),
              id,
            ]),
          )
        : null,
    [analysis],
  );
  // Whose squares are whose: on a finished board whoever was first right in each, as it is painted.
  const placedBy = useMemo(
    () =>
      endgame.kind === "play"
        ? new Map(
            endgame.keystrokes.events.flatMap((e) =>
              e.first ? [[e.cell, e.userId] as const] : [],
            ),
          )
        : owners,
    [endgame, owners],
  );
  const around = useStepBack({
    frame: frameRef,
    members,
    selfId: ready.selfId,
    live: !awaitingFirstSync,
    // Not over the titles, nor over anything the panel of a room with no endgame draws on the board.
    clear: boardCompleted
      ? showEndgame && !titlesPlaying
      : !sheetOpen && !voteView.active,
    over: frozen,
    painted: boardCompleted,
    opens:
      !opens || arrival !== undefined || asked !== undefined || frozen
        ? null
        : role === "host" && store.firstFillAt === null
          ? "wait"
          : "look",
    squaresOf: (userId) => {
      const cells = new Set<number>();
      for (const cell of fills.keys())
        if ((placedBy?.get(cell) ?? store.writerOf(cell)) === userId)
          cells.add(cell);
      return cells;
    },
    lineTaken: flare.line !== null || asks.line !== null,
    typed: handleKey,
    focusBoard: () => gridRef.current?.focus({ preventScroll: true }),
    leave: rebus.leave,
    api: admin,
    crew: ready.crew,
    recolour: (userId, wire) => store.recolour(userId, wire),
    rest: {
      cols: puzzle.cols,
      goTo,
      remove: hostHere ? remove.start : null,
      join:
        isSpectator && !needsFullAccount
          ? { run: () => void upgrade(), busy: upgrading }
          : null,
    },
  });
  atBoard.current = around.close;
  // The command menu runs a command a moment after it was picked, so these read the room as it is then.
  const menuRuns = useLatest({ rebus, asks });
  const enterRebus = (): void => {
    if (!menuRuns.current.rebus.canOpen) return;
    // The menu gives the keyboard back to whatever opened it, and the letters are the board's.
    atBoard.current();
    gridRef.current?.focus({ preventScroll: true });
    menuRuns.current.rebus.press();
  };
  const litBoard = useMemo(() => {
    if (around.lit === null || boardCompleted) return null;
    return {
      cells: around.lit.cells,
      color: boardColor(store.participants, around.lit.userId, isDark),
    };
  }, [around.lit, boardCompleted, store.participants, isDark]);

  // The solve replay's one clock (REPLAY.md: "one clock, two views"), lifted here so the momentum
  // ribbon (the playhead, via AnalysisPanel) and the mosaic (the time-gated reveal) move together.
  // `replay.time` is null when not replaying, so the board rests on the full settled mosaic.
  const durationSeconds =
    analysis.status === "ready" ? analysis.bundle.momentum.durationSeconds : 0;
  const replay = useReplayClock(durationSeconds);
  const sequence =
    analysis.status === "ready" ? analysis.bundle.sequence : undefined;
  // Leaving the mosaic (a flip to Clues, or a new game) clears any replay state, so returning to the
  // Analysis tab shows the settled wash, never a frozen head and never a re-bloom. The reset is
  // idempotent, so this is safe to run on every showMosaic change.
  useEffect(() => {
    if (!showMosaic) replay.reset();
  }, [showMosaic, replay]);

  // The legend's solver isolation (owner ruling): tapping a legend row spotlights that solver's
  // squares on the mosaic; the same row clears, another row switches, your own row is self-
  // isolation. One piece of state beside the replay clock, so every copy of the panel (rail,
  // dock, sheet) drives the one mosaic. Inside the mosaic it is a fill-opacity multiplier, so it
  // composes with the replay (dimming whatever cells are revealed at time T) and never re-arms
  // the bloom (it stays out of the reveal effect's dependency key, the #204 discipline).
  const [isolatedSolver, setIsolatedSolver] = useState<string | null>(null);

  // Whether the completed board rests on the settled record (CompletedMosaic reports the arc's
  // phase through plain React state, so this can never re-arm the bloom). Gates the word loupe:
  // web joins iOS/Android in showing the glass only over the settled board, never over the
  // reveal arc or a running replay (showsWordLoupe). The pointer targets stay live throughout.
  const [mosaicSettled, setMosaicSettled] = useState(false);

  const isolation: IsolationControl = useMemo(
    () => ({
      isolatedId: isolatedSolver,
      onToggle: (userId: string) =>
        setIsolatedSolver((cur) => nextIsolation(cur, userId)),
    }),
    [isolatedSolver],
  );

  // The share card's input. The server draws the picture, so this is only how to come by its address. Not before the
  // bundle is ready, which is when there is a solve to look at beside the button.
  const analyzed = analysis.status === "ready";
  const shareCard = useMemo(
    () =>
      analyzed
        ? {
            gameId,
            cardUrl: async () =>
              (await mintShare(apiBase, bearer, gameId)).cardUrl,
          }
        : undefined,
    [analyzed, apiBase, bearer, gameId],
  );

  // The "Copy share link" action's resolver: mint (or return) the game's public share link over REST
  // and hand back its URL to copy (SHARE.md wave S2). Built here where the api base, bearer, and
  // gameId are in scope; the panel only renders it once completed, and the server gates it too.
  const onCopyShareLink = useCallback(
    () => mintShareLink(apiBase, bearer, gameId),
    [apiBase, bearer, gameId],
  );

  // The Analysis panel body. Two forms of the same panel: the rail and the dock keep the board and
  // the ribbon co-visible, so they carry the replay transport; the phone bottom sheet covers the
  // board (a playhead there would drive a board you cannot see, REPLAY.md), so its copy omits the
  // transport. Both fall back to the same quiet placeholder while the bundle loads or is absent.
  const analysisContent =
    analysis.status === "ready" ? (
      <AnalysisPanel
        bundle={analysis.bundle}
        members={members}
        selfId={ready.selfId}
        idBase="panel"
        share={shareCard}
        onCopyShareLink={onCopyShareLink}
        replay={{
          time: replay.time,
          playing: replay.playing,
          durationSeconds,
          onToggle: replay.toggle,
          onSeek: replay.seek,
        }}
        isolation={isolation}
      />
    ) : (
      <AnalysisPanelPlaceholder
        state={analysis.status}
        participantCount={store.stats?.participantCount ?? null}
      />
    );
  const analysisContentSheet =
    analysis.status === "ready" ? (
      <AnalysisPanel
        bundle={analysis.bundle}
        members={members}
        selfId={ready.selfId}
        idBase="sheet"
        share={shareCard}
        onCopyShareLink={onCopyShareLink}
        isolation={isolation}
      />
    ) : (
      <AnalysisPanelPlaceholder
        state={analysis.status}
        participantCount={store.stats?.participantCount ?? null}
      />
    );

  // The tab wiring handed to every clue surface, present only once completed. The clue surfaces are
  // byte-identical to today while this is undefined. The rail and dock get the transport-bearing
  // body; the sheet gets the transport-free one.
  const analysisTab: AnalysisTab | undefined = boardCompleted
    ? { value: panelTab, onChange: setPanelTab, content: analysisContent }
    : undefined;
  const analysisTabSheet: AnalysisTab | undefined = boardCompleted
    ? { value: panelTab, onChange: setPanelTab, content: analysisContentSheet }
    : undefined;

  const closeSheet = useCallback(() => setSheetOpen(false), []);
  const openSheetTo = (tab: PanelTab): void => {
    setPanelTab(tab);
    setSheetOpen(true);
  };

  // The solve screen is one framed panel, v2's game screen: standalone it floats on the sand
  // background inside a 16px gutter; in the shell it sits flush at the rail edge with a 12px
  // gutter elsewhere, matching the sidebar's own padding so left and right read even and the
  // collapsed rail icon centers. On mobile it goes full bleed and the on-screen keyboard docks
  // at the bottom. Inside: chrome row, clue strip (or the mobile clue bar), then the board in
  // calm space with the clue rail to its right. The board always fits the viewport on desktop
  // (.board-fit resolves against both axes of its stage).
  const room = (
    <div
      className={`${inShell ? "h-full md:p-3 md:pl-0" : "h-dvh md:p-4"} flex flex-col overflow-hidden bg-background`}
      // A spectator has no keys, so a phone's board may take their room too (styles.css,
      // .board-fit). Set on the room's frame, so the endgame's board reads it as well.
      style={isSpectator ? { ["--keys-block" as string]: "0px" } : undefined}
      // The clues come in and the keys come up over a waiting room's board (slop/slop.css).
      data-arrival={
        arrival === undefined ? undefined : arrival.plain ? "plain" : "wall"
      }
    >
      <div
        ref={frameRef}
        className="relative flex-1 min-h-0 flex flex-col bg-panel overflow-hidden md:border md:border-border md:rounded-3 md:shadow-sm"
      >
        {/* The finish wake: once per game, on a finish seen live, the black square beside the
            last square opens its eyes (crosstopher/). A layer over the board, never in it. */}
        <WakeMount
          bloom={bloomOnCompletion && !finishWaits}
          finalCell={store.finalCell}
          board={puzzle}
        />
        {/* The board's command menu rows, mounted ahead of the toolbar's so they list first. */}
        <Commands
          commands={boardCommands({
            heading: title,
            across: puzzle.acrossClues,
            down: puzzle.downClues,
            solvers: roster.solvers,
            boardShown: !showEndgame && !showMosaic,
            onClue: jumpToClue,
            onPerson: goToTeammate,
          })}
        />
        <Commands
          commands={solveCommands({
            heading: title,
            mac: isMacPlatform(navigator.userAgent),
            pencil: pencilShown ? pencilToggle : null,
            onRebus: rebus.canOpen ? enterRebus : null,
            call:
              flare.now === null
                ? null
                : { resting: flare.resting, onCall: flare.now },
            onAsk:
              asks.openHere === null
                ? null
                : () => menuRuns.current.asks.openHere?.(),
          })}
        />
        <LayoutCommands heading={title} />
        {/* The milestone glance: at half and three quarters of the live fill, the black square
            nearest the word just finished glances at it, about a second (crosstopher/). */}
        <MilestoneMount fills={store} board={puzzle} gameId={gameId} />
        <GameToolbar
          title={title}
          timer={
            timeUnknown && endgameClock === null
              ? null
              : formatDuration(
                  showEndgame && endgameClock !== null ? endgameClock : elapsed,
                )
          }
          done={store.status === "completed"}
          // Who is here now is the welcome's to say.
          members={awaitingFirstSync ? NOBODY : members}
          selfId={ready.selfId}
          shareUrl={shareUrl}
          inviteCode={code}
          // The same bearer as every other REST call here (useBearer), so the `?token=` override
          // reaches the room's admin calls too.
          admin={admin}
          round={around.round}
          mute={asks.mute}
          crews={inviteCrew.share}
          roomActions={{
            status: store.status,
            spectator: isSpectator,
            sync: store.sync,
            emptyCount,
            checkCount: store.checkCount,
            onCheckPuzzle: requestCheck,
            solo,
            voteOpen,
          }}
          pencil={pencilShown ? pencilToggle : null}
          keys={
            pencilShown && wideKeys.offered
              ? {
                  on: wideKeys.shown,
                  onToggle: () => wideKeys.tell({ kind: "button" }),
                }
              : null
          }
          // The room's TV switches (PROTOCOL.md §9b): any member's, while the room is being solved.
          tvOptions={{
            value: store.screenOptions,
            set: (patch) => store.setScreenOptions(patch),
          }}
          onEnterParty={() => navigate(togglePartyHref(gameId, params, true))}
          onPrint={
            offersPrint(ready.puzzleFrom) ? () => setPrintOpen(true) : undefined
          }
          // A solved room's Share… sends the solve's share link, the same mint the analysis
          // panel's "Copy share link" rides; the invite link's preview would read "You're invited".
          solvedShareLink={boardCompleted ? onCopyShareLink : undefined}
          onBack={goHome}
          author={ready.puzzleAuthor}
          pictured={
            store.status === "completed"
              ? ending.known
              : drawable(puzzle.art).length > 0
          }
          onReplayEnding={
            showEndgame && ending.replays && !titlesPlaying
              ? () => endingShow?.replay()
              : undefined
          }
          note={puzzle.note}
          copyright={puzzle.copyright}
          elapsedSeconds={elapsed}
          goTo={goTo}
          onSettings={() => navigate(settingsHref(params))}
        />

        {isSpectator && (
          <SpectateBanner
            guest={needsFullAccount}
            onUpgrade={() => void upgrade()}
            onSignIn={startSignIn}
            onAppleSignIn={startAppleSignIn}
            upgrading={upgrading}
            signingIn={signingIn}
            failed={upgradeFailed}
            anotherWay={{ identity, turnstileSiteKey }}
          />
        )}

        {/* The vote surface sits where the chrome strip does, above the grid: on desktop the
            Proscenium replaces the clue strip (hidden while active); on mobile a slim strip docks
            above the active-clue bar, which stays. It returns the chrome on close. */}
        {showEndgame ? (
          // The endgame takes the finished room's body from the first completed frame, in the
          // solving room's own frame, so nothing the solve placed moves (endgame/EndgameRoom.tsx).
          // On a finish seen live the solve as it stood hands over to it, and today's completion
          // drawing plays on its board. A room opened finished opens at rest.
          <Endgame
            // Without the play log the letters come with the welcome, and without everyone's names and
            // colours from the first answer, so do those: until then there is nothing to draw with.
            data={
              whoIsKnown && (endgame.kind === "play" || !awaitingFirstSync)
                ? endgame
                : ENDGAME_LOADING
            }
            puzzle={puzzle}
            members={members}
            letters={endgameLetters}
            reactions={reactions}
            reactionSet={reactionSet}
            clue={activeClue}
            cursor={selection.cell}
            onClock={setEndgameClock}
            head={
              <>
                <EndgameCommands
                  heading={title}
                  titlesPlaying={titlesPlaying}
                />
                <PartyRemote store={store} selfId={ready.selfId} />
              </>
            }
            finishAt={caughtUpAt(store.finalCell !== null, store.completedAt)}
            selfId={ready.selfId}
            tvInRoom={tvInRoom}
            onTitles={setTitlesPlaying}
            finishedAt={completedAt}
            owners={owners}
            picked={around.lit}
            onTaken={around.unpick}
            next={
              finished !== null &&
              ready.selfId !== null && (
                <FinishOffer
                  room={finished}
                  you={ready.selfId}
                  onCrewIs={roomCrew.crewIs}
                  onNext={(withWhom) => navigate(createHref(params, withWhom))}
                  onCrew={(crewId) => navigate(crewHref(crewId, params))}
                />
              )
            }
            handover={
              bloomOnCompletion
                ? {
                    grid: (
                      <CrosswordGrid
                        puzzle={markedPuzzle}
                        fills={fills}
                        selection={bare ? null : selection}
                        presence={presence}
                        flashes={flashes}
                        xref={referencedCellSet}
                        onCellClick={() => {}}
                        onFlashEnd={onFlashEnd}
                      />
                    ),
                    clues: (
                      <ClueColumns
                        across={puzzle.acrossClues}
                        down={puzzle.downClues}
                        activeAcross={activeAcross}
                        activeDown={activeDown}
                        currentDirection={selection.direction}
                        filled={filled}
                        presence={presenceByClue}
                        referenced={referenced}
                        solvingNow={solvingNow}
                        onJump={() => {}}
                      />
                    ),
                    keyboard: isSpectator ? null : (
                      <Keyboard
                        onKey={() => {}}
                        disabled={false}
                        rebus={{ open: false, onPress: () => {} }}
                        wide={typesHere}
                      />
                    ),
                    keysStood: typesHere,
                    onStart: finishStarts,
                    bloom: (onSettled, plain) => (
                      <CompletedMosaic
                        store={store}
                        puzzle={puzzle}
                        letters={fills}
                        members={members}
                        bloom={bloomOnCompletion}
                        source={analysisSource}
                        onSettledChange={onSettled}
                        plain={plain}
                      />
                    ),
                  }
                : undefined
            }
          />
        ) : (
          <ClueAsksProvider value={asks.clues}>
            <SolveFrame
              shape={shape}
              solving={!frozen && !bare}
              keys={
                typesHere && !keyboardRetired(store.status)
                  ? "standing"
                  : undefined
              }
              data-bare={bare ? "" : undefined}
            >
              <div data-place="band">
                <CheckVoteSurface view={voteView} />
                <ActiveClueHeader
                  clue={activeClue}
                  note={puzzle.note}
                  completed={boardCompleted}
                  // Hide the ClueStrip for the surface's WHOLE life, not just the open phase, so the bar swap
                  // is one-for-one across open -> resolution -> withdrawal and the board never lurches.
                  hideStripOnDesktop={voteView.active}
                  // A finished room's entry lands on Analysis, the post-game default; Clues is one tap away.
                  onOpen={() => openSheetTo(sheetEntryTab(store.status))}
                  onPrev={() => stepClue("backward")}
                  onNext={() => stepClue("forward")}
                />
              </div>
              <div
                ref={stageRef}
                data-place="stage"
                className="board-stage flex-1 min-h-0 overflow-auto p-3 flex flex-col"
                style={{
                  ["--board-cols" as string]: puzzle.cols,
                  ["--board-aspect" as string]: `${puzzle.cols} / ${puzzle.rows}`,
                }}
              >
                <div
                  data-place="board"
                  className="board-fit board-scroll"
                  style={{ aspectRatio: `${puzzle.cols} / ${puzzle.rows}` }}
                >
                  {/* The completed board's Analysis treatment: the contribution mosaic in place of the
                  interactive grid (the mosaic renders the solved board itself). It blooms once on
                  the live finish (ink -> field -> wash), painted by first-correct attribution over a
                  last-writer fallback, then settles. It stays MOUNTED whenever the board is completed
                  and is only hidden on the Clues tab, so switching tabs never re-fires the bloom. */}
                  {boardCompleted && (
                    <div
                      className="board-wrap relative outline-none"
                      aria-label={Copy.completion.grid.focus}
                      hidden={!showMosaic}
                      ref={mosaicRef}
                      tabIndex={0}
                      onKeyDown={onKeyDown}
                      onKeyUp={onKeyUp}
                    >
                      <CompletedMosaic
                        store={store}
                        puzzle={puzzle}
                        letters={fills}
                        members={members}
                        bloom={bloomOnCompletion}
                        replayTime={replay.time}
                        sequence={sequence}
                        isolatedId={isolatedSolver}
                        source={{ apiBase, gameId, bearer }}
                        onSettledChange={setMosaicSettled}
                      />
                      {/* The selection and aim layer: pointer targets and the liquid-glass word loupe
                      over the mosaic art, so direction is visible and a reaction anchors anywhere
                      on the finished board (PROTOCOL.md §9). Above the mosaic (its clicks land) and
                      below the stickers (which are pointer-transparent, so order never steals a
                      click). It never repaints the mosaic, so the bloom is untouched. The loupe
                      visual waits for the settled record and hides during a replay (showsWordLoupe,
                      the iOS/Android parity); the targets stay live so reactions keep an anchor. */}
                      <MosaicSelectLayer
                        grid={grid}
                        selectedCell={selection.cell}
                        direction={selection.direction}
                        onSelect={onMosaicCellClick}
                        showsLoupe={showsWordLoupe(
                          mosaicSettled,
                          replay.time !== null,
                        )}
                      />
                      {/* Reactions stay legal in any game status (PROTOCOL.md §9): the completed
                      board celebrates, so stickers paint over the mosaic exactly as they paint
                      over the live grid (iOS renders them over its mosaic the same way). */}
                      <ReactionStickers
                        cols={puzzle.cols}
                        rows={puzzle.rows}
                        blocks={puzzle.blocks}
                        reactions={reactions.entries}
                        bursts={reactions.bursts}
                      />
                      {/* The `/` leader ring on the mosaic, same props as the live-grid mount so the aim
                      HUD works post-completion. Anchored to the selection the overlay now moves. */}
                      {reactions.hudOpen && reactions.hudCell !== null && (
                        <ReactionHud
                          cols={puzzle.cols}
                          rows={puzzle.rows}
                          cell={reactions.hudCell}
                          options={reactionSet.options}
                          onReact={reactions.sendFromHud}
                          hold={hudHold(reactions)}
                        />
                      )}
                    </div>
                  )}
                  {/* The interactive grid: the live board while solving, and the Clues-tab treatment once
                  completed (frozen, so a clue jump highlights its answer on the plain solved board). */}
                  {!showMosaic && (
                    <div
                      className={`board-wrap relative outline-none transition-opacity duration-300 motion-reduce:transition-none${
                        // A board that was there already does not dim while it connects.
                        awaitingFirstSync && arrival === undefined
                          ? " opacity-45"
                          : ""
                      }`}
                      data-duck={flare.duckPhase}
                      data-salience={salience?.stage}
                      data-testid="grid"
                      ref={gridRef}
                      tabIndex={0}
                      onKeyDown={onKeyDown}
                      onKeyUp={onKeyUp}
                      onPointerDownCapture={(e) => {
                        wideKeys.tell({
                          kind: "press",
                          pointer: e.pointerType,
                        });
                        asks.touched();
                      }}
                      aria-label={Copy.solve.grid.focus}
                      aria-busy={awaitingFirstSync}
                    >
                      <CrosswordGrid
                        puzzle={markedPuzzle}
                        fills={fills}
                        pencil={pencil}
                        pencilMode={pencilOn}
                        selection={selection}
                        presence={presence}
                        flashes={flashes}
                        xref={referencedCellSet}
                        flare={flare.gridFlare}
                        duck={flare.gridDuck}
                        salience={salience}
                        rebus={rebus.entry}
                        lit={litBoard}
                        onCellClick={onCellClick}
                        onCellMenu={
                          asks.onSquare === undefined
                            ? undefined
                            : (...pressed) => {
                                if (!around.pinching())
                                  asks.onSquare?.(...pressed);
                              }
                        }
                        onFlashEnd={onFlashEnd}
                      />
                      {/* The rebus entry, beside its square, off the word (REBUS.md R6). */}
                      {rebus.entry !== null && (
                        <RebusLens
                          cols={puzzle.cols}
                          rows={puzzle.rows}
                          direction={selection.direction}
                          entry={rebus.entry}
                          pencil={pencilOn}
                          hint={rebus.hint}
                          full={rebus.full}
                          onKeep={rebus.keep}
                          onDone={rebus.press}
                        />
                      )}
                      {/* The reveal wash across the wrong cells on a passed vote. Decorative and
                      pointer-transparent; the vote's state lives in the Proscenium text and the
                      polite live region (PROTOCOL.md §6; D32; the UX spec). */}
                      <VoteBoardOverlay
                        view={voteView}
                        cols={puzzle.cols}
                        rows={puzzle.rows}
                      />
                      {/* The sticker layer, an HTML overlay above the SVG (the settle-pop fix;
                      reactions/ReactionStickers.tsx). Inside the board wrapper so its cell
                      percentages land at any board scale. */}
                      <ReactionStickers
                        cols={puzzle.cols}
                        rows={puzzle.rows}
                        blocks={puzzle.blocks}
                        reactions={reactions.entries}
                        bursts={reactions.bursts}
                      />
                      {/* The `/` leader ring, positioned over the anchor cell. Rendered inside the
                      board wrapper so its cell-percentage math lands at any board scale. */}
                      {reactions.hudOpen && reactions.hudCell !== null && (
                        <ReactionHud
                          cols={puzzle.cols}
                          rows={puzzle.rows}
                          cell={reactions.hudCell}
                          options={reactionSet.options}
                          onReact={reactions.sendFromHud}
                          hold={hudHold(reactions)}
                        />
                      )}
                    </div>
                  )}
                </div>
                {/* A host-ended room says so in one plain line under the frozen board, at every width
                (R10; the iOS and Android abandoned notice, verbatim). */}
                {showsAbandonedNotice(store.status) && <AbandonedNotice />}
                {/* The persistent mini-tray, set quietly below the board, in every game status
                (post-completion celebration is intended, §9), mosaic included; reactions anchor
                to the current cursor cell, which survives completion. Drawn from the first frame
                and held like the grid until the first welcome, so its arrival never moves the
                board: on a desk the stage centres the board and this row together. */}
                <div data-place="tray" className={cn(TRAY_ROW, "relative")}>
                  {/* A call to the room lies over this row while it lasts (FlareLine), never in
                  the flow, so nothing moves; the tray steps out under it and back after. */}
                  <div className="relative">
                    <div
                      className="flare-tray"
                      data-covered={flare.covered || asks.covered || undefined}
                      inert={flare.covered || asks.covered}
                    >
                      <ReactionTray
                        options={reactionSet.options}
                        disabled={awaitingFirstSync}
                        onReact={(emoji) =>
                          reactions.send(emoji, selection.cell)
                        }
                        hold={cellHold(reactions, selection.cell)}
                        trailing={flare.button}
                      />
                    </div>
                    {asks.small}
                  </div>
                  {(flare.line ?? asks.line) !== null && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      {flare.line ?? asks.line}
                    </div>
                  )}
                </div>
                {/* What a screen reader hears of a call, quietly and after the person's own
                typing (F18). */}
                <p className="sr-only" aria-live="polite">
                  {flare.announce}
                </p>
                <p className="sr-only" aria-live="polite">
                  {asks.announce}
                </p>
              </div>

              <ClueColumns
                across={puzzle.acrossClues}
                down={puzzle.downClues}
                activeAcross={activeAcross}
                activeDown={activeDown}
                currentDirection={selection.direction}
                filled={filled}
                presence={presenceByClue}
                referenced={referenced}
                solvingNow={solvingNow}
                analysisTab={analysisTab}
                onJump={jumpToClue}
                note={puzzle.note}
                copyright={puzzle.copyright}
              />
              <ClueSheet
                open={sheetOpen}
                onClose={closeSheet}
                across={puzzle.acrossClues}
                down={puzzle.downClues}
                activeAcross={activeAcross}
                activeDown={activeDown}
                currentDirection={selection.direction}
                filled={filled}
                presence={presenceByClue}
                referenced={referenced}
                analysisTab={analysisTabSheet}
                onJump={jumpToClue}
                note={puzzle.note}
                copyright={puzzle.copyright}
              />
            </SolveFrame>
            {/* The on-screen keys stand under the frame, which has what they leave, so a wide screen's
                board is as large as it may be over them (design/solve/FRAME.md W8). They go on a terminal
                status, where every key would be dead under a frozen board. */}
            {!isSpectator && !keyboardRetired(store.status) && (
              <Keyboard
                onKey={(key) => {
                  asks.touched();
                  handleKey(key, false);
                }}
                disabled={frozen || awaitingFirstSync}
                pencil={pencilToggle}
                rebus={{ open: rebus.entry !== null, onPress: rebus.press }}
                wide={wideKeys.shown}
              />
            )}
          </ClueAsksProvider>
        )}

        {/* Everyone round the board while it is stepped back; nothing at all while it is not. */}
        {around.layer}
        <RemoveDialog remove={remove} />
        {inviteCrew.dialog}

        {/* The status pill speaks only to a lost-then-recovering connection: `resyncing`
            (a gap) and `reconnecting` (a post-drop backoff). The honest first connect is
            `connecting`, covered by the pre-welcome de-emphasis above, so it never shows
            the pill (item 3). It waits out the grace window (showReconnectPill) so a routine
            proxy cycle stays silent; the text still switches with the live sync state once shown. */}
        {showReconnectPill && (
          <div
            className="absolute top-12 inset-x-0 flex justify-center z-[var(--z-toast)] pointer-events-none"
            aria-live="polite"
          >
            <span className="inline-block px-3 py-0.5 rounded-full border border-border bg-panel shadow-md text-text-muted text-caption font-semibold">
              {connectionLine(store.sync)}
            </span>
          </div>
        )}
      </div>

      <RoomPrint puzzle={puzzle} words={printed} />
      <PrintOptions
        puzzle={puzzle}
        words={printed}
        open={printOpen}
        onOpenChange={setPrintOpen}
        returnTo={() =>
          frameRef.current?.querySelector<HTMLElement>(
            "[data-part=room-name]",
          ) ?? null
        }
      />
      {/* The menu of a held clue, over the lists, the band or the phone's sheet. */}
      {asks.menu}
    </div>
  );
  return <HandsProvider value={hands}>{room}</HandsProvider>;
}
