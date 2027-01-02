//
//  RealRoom.swift
//  Crossy
//
//  The room against a live stack (roadmap I2 exit): the same composition DemoRoom
//  builds, with the loopback transport swapped for the real REST fetch plus WebSocket
//  (ARCHITECTURE.md §7: the store is pure over an injected transport, so only the
//  transport changes between the demo and here). The app target is the composition
//  root (AD-2), so the wiring lives HERE: the REST puzzle fetch through CrossyAPI, the
//  solution-stripped ClientPuzzle-to-GridPuzzle mapping (RoomMapping, per the pinned
//  ruling that keeps CrossyUI importing only CrossyStore + CrossyDesign), and the real
//  GameStore + SessionDriver + WebSocketTransport (AD-1, AD-6).
//
//  I2 wired this against the LOCAL stack with an injected token (the CROSSY_IT_*
//  pattern the I1e harness already speaks). I3 swapped exactly the token source: the
//  room takes any BearerTokenProviding (the Keychain-backed AuthSession in production,
//  FixedBearerToken for the harness facts), resolved fresh on every REST call and
//  every socket dial; the composition and the mapping did not move.
//

import CrossyAPI
import CrossyProtocol
import CrossySession
import CrossyStore
import CrossyUI
import Foundation
import UIKit

@available(iOS 18.0, *)
@MainActor
final class RealRoom {
    let store = GameStore()
    /// The room's playback for the endgame's remote (PROTOCOL.md §9a): each connection's
    /// transport is routed through it, so its frames reach the party and never the store.
    let party = PartyLine()
    /// The room's TVs for the share menu's Show on a TV (PROTOCOL.md §12b), over the REST client.
    let screens: ScreensModel
    let chrome = RoomChromeModel()
    /// The room's notice (RoomNotice): what a host action that failed after its sheet or menu
    /// closed says, in the clue bar, and the Copy link confirmation. The places are the app's, so that what
    /// this room said is there when the person comes back to it within its time.
    let notice: RoomNoticeModel
    /// The maker's pictures on the board, read as this member and kept on the device (PROTOCOL.md section 12, "A
    /// picture on the board").
    let pictures: BoardPictures
    /// What the puzzle ends with, asked for once it is solved (PROTOCOL.md section 12, "An ending").
    let ending: PuzzleEnding
    /// This device's own switches, for the one that is in the room itself, Plain grid.
    let prefs: NavigationSettingsStore
    /// Asking one person about one clue, and being asked (PROTOCOL.md section 12h).
    let asks: AskRoomModel

    /// The render shapes. `puzzle` starts as a 1x1 stand-in that exists only to give
    /// this non-optional property a value before the REST fetch returns; ContentView's
    /// `RealRoomView` never renders a board against it (I3f: a board painted from the
    /// stand-in would show the wrong dimensions for one frame and then reflow the
    /// instant `ready` flips), so the stand-in is never playable truth on screen. Once
    /// `run()`'s `GET /games/{id}` lands, `puzzle` becomes the real `rows`/`cols`/mask
    /// geometry (RoomMapping) and `onReady` fires; the store itself stays `connecting`
    /// until the WebSocket `welcome`, so the first board paint is the correct empty
    /// shape and cell contents hydrate in afterward with no dimensional change.
    private(set) var puzzle: GridPuzzle
    private(set) var clues: ClueBook
    /// What the room is called (RoomFactsContent.roomLabel), on the facts sheet and the island.
    /// Empty until the fetch lands.
    private(set) var roomName: String
    /// ONE instance for the room's whole life (the one-host arrival, DESIGN.md
    /// §4): SolveScreen mounts with the push and pins this in `@State`, so the
    /// REST geometry re-targets the model in place (SelectionModel.retarget)
    /// instead of replacing it — a fresh instance would never reach the pinned
    /// view.
    let selection: SelectionModel
    /// The room's invite code, held from the game view (PROTOCOL.md §12: `GET
    /// /games/{id}` returns it to any member). The facts card's copy row
    /// reads it; nil until the fetch lands.
    private(set) var inviteCode: String?
    /// The crew the room is of, for a member who is in it, and when everybody took their seat (PROTOCOL.md
    /// section 12d). Held from the game view; empty until the fetch lands.
    var crewRoom: CrewRoom { crewInvite.room }
    /// Inviting a crew to the puzzle while it is being solved, which holds the room's crew as it is known now.
    let crewInvite: CrewInviteModel

    /// The puzzle's title and byline, held from the game view (PROTOCOL.md §12, §13.1:
    /// `GET /games/{id}` returns the additive `puzzleTitle` and `puzzleAuthor`). The facts
    /// sheet shows them under the room name; `.none` until the fetch lands. No date rides
    /// the wire, so the sheet carries none.
    private(set) var puzzleFacts = RoomPuzzleFacts.none

    /// The puzzle's display title. The completion share card's share sheet uses it as the
    /// subject line; nil until the fetch lands, or when the document carried no title.
    var puzzleTitle: String? { puzzleFacts.title }

    /// A fatal wiring failure (no room, the view fetch refused, an unusable endpoint),
    /// or a refusal of the socket that is final, surfaced plainly rather than papered over: the
    /// heading and the lobby's code-keyed sentence, never the raw code. Nil on the happy path.
    private(set) var fatal: RoomOpenFailureMessage?

    /// The room's id (PROTOCOL.md §12). Exposed so the composition root can
    /// build the shareable invite URL (ShareInvite.url) for the share menu,
    /// the pasteboard, and the system sheet, all from one derivation.
    let gameId: String
    private let sessionBaseURL: URL
    private let tokenProvider: any BearerTokenProviding
    private let api: CrossyAPIClient
    /// The person's typing settings, read fresh on every keystroke (personal-settings
    /// slice 1), so a change in Settings reaches this open room live. The default keeps
    /// the pre-slice behavior for the harness composition, which sets none.
    private let navigationPrefs: () -> BoardNavigation.NavigationPrefs
    /// The person's swipe-sensitivity preference, read fresh each time the room's view
    /// rebuilds (personal-settings), so a change in Settings reaches this open room's
    /// next swipe. The default keeps the standard thresholds for the harness
    /// composition, which sets none.
    private let swipeTuningProvider: () -> SwipeTuning

    /// The live swipe thresholds this room's board reads (RealRoomView threads them
    /// into SolveScreen); reading it in the view body tracks the @Observable store.
    var swipeTuning: SwipeTuning { swipeTuningProvider() }
    /// The person's Outline cursors and words switch, read fresh each time the room's
    /// view rebuilds, so flipping it in Settings repaints this open board on its next
    /// render. The default keeps the tint marks for the harness composition.
    private let outlinedMarksProvider: () -> Bool
    var prefersOutlinedMarks: Bool { outlinedMarksProvider() }

    /// The Make room for cross-references switch, read fresh likewise. On without a settings
    /// surface, as on an unset device.
    private let makesRoomProvider: () -> Bool
    var makesRoom: Bool { makesRoomProvider() }

    /// The harness composition: every fact including the token is injected
    /// (RoomConfig, the CROSSY_IT_* pattern). No settings surface, so the pre-slice
    /// default prefs stand.
    convenience init(config: RoomConfig) {
        self.init(
            apiBaseURL: config.apiBaseURL,
            sessionBaseURL: config.sessionBaseURL,
            gameId: config.gameId,
            tokenProvider: FixedBearerToken(token: config.token))
    }

    /// The arrival composition (I3): the token rides a provider so REST and every
    /// socket redial resolve it fresh (a silent refresh mid-solve just works). A
    /// `seed` (the seeded-birth rule, DESIGN.md §4, §12) is the TAPPED CARD's true
    /// facts, recorded at tap time: its member stack seeds the store's roster and its
    /// invite code seeds the share payload, both BEFORE the REST fetch, so the players
    /// and share pills stand identity-true from the push's first frame and the goo
    /// plays on live data. This supersedes the retired count-seed (a card's memberCount
    /// counted everyone but the pill cluster is solvers-only, so the placeholder count
    /// was wrong by construction, and the hollow pucks read as an empty capsule): the
    /// seed is now the real member stack, roles included, so the solvers-only filter
    /// applies to it identically. Deep links and code-joins have no card, so they pass
    /// nil and keep the one-beat arrival (the whole trailing cluster on the welcome's
    /// beat). REST remains the authority and overwrites both when it lands (seedRoster
    /// gates to `connecting`; `inviteCode` is reassigned in run() below).
    /// `opening` is how the push opened the room (RoomOpening): Watch replay sets the chrome to
    /// play the endgame's replay from the top as it first stands; every other push opens it as is.
    /// `askedAbout` is the clue a pressed notification or home's card opened the room on.
    /// `navigationPrefs` is the person's live typing settings (slice 1); the default
    /// keeps the pre-slice behavior for callers that pass none.
    init(
        apiBaseURL: URL,
        sessionBaseURL: URL,
        gameId: String,
        tokenProvider: any BearerTokenProviding,
        me: String? = nil,
        seed: RoomArrivalSeed? = nil,
        ending: GameEnding = .unsaid,
        opening: RoomOpening = .room,
        askedAbout: ClueName? = nil,
        navigationPrefs: @escaping () -> BoardNavigation.NavigationPrefs = { .default },
        swipeTuning: @escaping () -> SwipeTuning = { .standard },
        outlinedMarks: @escaping () -> Bool = { false },
        makesRoom: @escaping () -> Bool = { true },
        prefs: NavigationSettingsStore? = nil,
        shelf: PictureShelf = PictureShelf(),
        places: Places? = nil
    ) {
        self.gameId = gameId
        notice = RoomNoticeModel(places: places ?? Places(), gameId: gameId)
        self.sessionBaseURL = sessionBaseURL
        self.tokenProvider = tokenProvider
        self.navigationPrefs = navigationPrefs
        self.swipeTuningProvider = swipeTuning
        self.outlinedMarksProvider = outlinedMarks
        self.makesRoomProvider = makesRoom
        let placeholder = GridPuzzle(rows: 1, cols: 1, blocks: [])
        puzzle = placeholder
        clues = .empty
        roomName = ""
        api = CrossyAPIClient(baseURL: apiBaseURL, tokenProvider: tokenProvider)
        self.prefs = prefs ?? NavigationSettingsStore()
        let read: BoardPictures.Read = { [api] hash in
            await shelf.picture(hash) { try await api.gamePicture(gameId: gameId, hash: hash) }
        }
        pictures = BoardPictures(read: read)
        self.ending = PuzzleEnding(source: .init(ask: { [api] in try await api.gameEnding(gameId) }, read: read))
        asks = AskRoomModel(port: RealRoomAsks(api: api, gameId: gameId))
        asks.stand(in: notice)
        crewInvite = CrewInviteModel(gameId: gameId)
        crewInvite.stand(in: notice)
        if let askedAbout { asks.land(on: askedAbout) }
        screens = .live(
            store: store, port: LiveScreensPort(api: api, gameId: gameId),
            // Show on a TV closes itself once its code is accepted; the room says the rest.
            onConnected: { [notice] in notice.post(.tvConnected) })
        selection = SelectionModel(
            store: store, puzzle: placeholder, navigationPrefs: navigationPrefs)

        // The seeded birth (DESIGN.md §4, §12). The store's roster takes the card's
        // true members (name/avatarUrl/role carried from the wire, each not-yet-heard-
        // from at `connected: false`), gated to `connecting` so the welcome always
        // wins; the share payload takes the card's invite code (REST reassigns it in
        // run()); and the chrome learns it was seeded, so ClusterPresence stands the
        // players and share pills pre-welcome (the timer stays welcome-gated). An
        // unseeded room leaves all three at their defaults (empty roster, nil code,
        // seeded false), the one-beat fallback.
        if let seed {
            store.seedRoster(RoomMapping.roster(cardMembers: seed.members))
            inviteCode = seed.inviteCode
            chrome.seeded = true
        }
        chrome.me = me
        // Whatever was pressed to come here may know that the game is over: the card on Rooms, a crew's row,
        // a puzzle on its table. Then the finished page's reads go out before the first answer, and no key is
        // ever drawn (gated to connecting; the welcome overrides).
        store.seed(ending)

        // Watch replay's push: the endgame plays the replay from the top as it first stands.
        chrome.opening = opening

        // The kicked terminal is the composition root's flag (I2d): the store hands the
        // notice off here (it carries no seq, PROTOCOL.md §6), and the root raises the
        // exit. Wired at construction so a kick that lands before any redial still
        // reaches the chrome.
        let chrome = chrome
        store.onKicked = { _ in chrome.kicked = true }
    }

    /// Fetch the game view over REST (solution-stripped, INV-6), map it to the render
    /// shapes, then run the store's mailbox over the real socket through the driver's
    /// dial-run-sleep-redial loop (AD-6). `onReady` fires once the puzzle is mapped so
    /// the view rebuilds against the real geometry; the store's `connecting` state
    /// governs the board until the welcome lands.
    /// Run again to try a room that would not open.
    func run(onReady: @MainActor @escaping () -> Void) async {
        fatal = nil
        let view: GameView
        do {
            view = try await api.game(gameId)
        } catch {
            logRESTGap("open", error)
            fatal = RoomOpenFailureMessage(ArrivalFailure(digesting: error))
            onReady()
            return
        }

        let mapped = RoomMapping.map(view)
        puzzle = mapped.puzzle
        clues = mapped.clues
        pictures.lay(view.puzzle.art, on: mapped.puzzle)
        roomName = RoomFactsContent.roomLabel(
            name: view.name, puzzleTitle: view.puzzleTitle,
            cols: mapped.puzzle.cols, rows: mapped.puzzle.rows)
        inviteCode = view.inviteCode
        crewInvite.read(CrewRoom(view))
        puzzleFacts = RoomPuzzleFacts(view)
        // Re-target the ONE model in place (the one-host arrival, DESIGN.md §4):
        // the view's @State pin holds this instance, and its navigationPrefs
        // closure reads live prefs, so nothing needs rebuilding.
        selection.retarget(puzzle: mapped.puzzle)
        // Seed the players pill with the REST roster before the first frame renders,
        // so the pill stands at its true width instead of a lone placeholder puck that
        // snaps wide when the `welcome` lands (owner device finding 2026-07-11). The
        // members are the roster, not presence: each seeds not-yet-heard-from
        // (`connected: false`), and the store gates the seed to `connecting` so a later
        // snapshot's real presence always wins (RoomMapping.roster, GameStore.seedRoster).
        // A card seed's names survive this blank seed (GameStore.seedRoster).
        store.seedRoster(RoomMapping.roster(view))
        // Before the board is drawn for the first time: a room that is over opens finished, whatever led here,
        // and one whose server does not say is its board alone until the welcome (FinishedOpening).
        chrome.endingUnsaid = view.ending == .unsaid
        store.seed(view.ending)
        onReady()

        guard let wsURL = RoomMapping.socketURL(from: view, sessionBaseURL: sessionBaseURL)
        else {
            #if DEBUG
                print("[RealRoom] open failed: the session endpoint is unusable")
            #endif
            fatal = .unusableEndpoint
            return
        }

        let store = store
        let chrome = chrome
        let tokenProvider = tokenProvider
        let party = party
        let driver = SessionDriver(
            store: store,
            // The reconnect countdown deadline (DESIGN.md §8): the driver owns the clock
            // and hands the root the instant the next dial is due. The room bar shows it
            // as the quiet countdown only while the weather is reconnecting (gated on
            // store.sync), so a deadline left stale after the socket returns live is
            // never rendered; no clear step is needed.
            onReconnectScheduled: { deadline in chrome.reconnectRetryAt = deadline },
            makeTransport: {
                // One transport per attempt (Ports.swift), token resolved fresh
                // inside connect() through the same seam REST rides: the Keychain
                // session refreshes silently in production, the harness answers its
                // injected fact.
                party.route(
                    WebSocketTransport(
                        url: wsURL,
                        tokenProvider: { try await tokenProvider.tokenIfSignedIn() },
                        resumeFromSeq: store.seq == 0 ? nil : store.seq))
            })
        // Run the driver's loop inline, exactly as DemoRoom awaits its mailbox. The
        // ContentView `.task` owns this task's lifetime: when the room leaves the
        // screen the task is cancelled, driver.run() returns, and the live socket
        // closes with 1000 (SessionDriver teardown; PROTOCOL.md §2).
        switch await driver.run() {
        case .stopped: break
        // Told by the first dial after a sleep, or as it happened (onKicked): one screen for both.
        case .removed: chrome.kicked = true
        case .refused(let code):
            fatal = RoomOpenFailureMessage(ArrivalFailure(code: code.rawValue))
        }
    }

    /// End the game (host abandon, `POST /games/{id}/abandon`; PROTOCOL.md §12).
    /// The server settles the terminal state via the session service and the
    /// `gameAbandoned` event reaches the store over the live socket, so the room
    /// freezes through the same path a peer's abandon would. Host-only is the
    /// server's to enforce; the facts card only offers this to the host. The
    /// facts sheet has closed by the time a failure lands, so the room's notice
    /// says it (RoomNotice.endGameFailed); the board state is unchanged.
    func endGame() {
        Task { @MainActor in
            do {
                _ = try await api.abandonGame(gameId: gameId)
            } catch {
                logRESTGap("abandon", error)
                notice.post(.endGameFailed)
            }
        }
    }

    /// Kick a member (host, `DELETE /games/{id}/members/{userId}`; PROTOCOL.md
    /// §12). The server removes membership, writes the denylist, and disconnects
    /// the kicked user's live sockets; host-only and self-target refusal are the
    /// server's (the roster menu offers this only on other people's rows for a
    /// host). The roster menu has closed by the time a failure lands, so the
    /// room's notice says it (RoomNotice.removeFailed).
    func kick(userId: String) {
        Task { @MainActor in
            do {
                _ = try await api.kickMember(gameId: gameId, userId: userId)
                // The kick removed the membership server-side, but no frame tells this
                // host's socket (the `kicked` frame is the kicked user's; their socket
                // dropping would only grey the row). Reflect the confirmed removal so
                // the roster drops them at once instead of at the next snapshot
                // (PROTOCOL.md §12).
                store.removeParticipant(userId: userId)
            } catch {
                logRESTGap("kick", error)
                notice.post(.removeFailed)
            }
        }
    }

    /// A spectator's Join in (`POST /games/{id}/role`, PROTOCOL.md §12; the web's upgrade()):
    /// the server seats this member as a solver, and the store reflects the confirmed seat at
    /// once (GameStore.joinIn), so the spectator edge gives way to the deck. A refusal (a guest's
    /// FULL_ACCOUNT_REQUIRED; iOS signs in with full accounts only) or a dropped request leaves
    /// the seat as it was, and the room's notice says so (RoomNotice.joinInFailed).
    func joinIn() {
        Task { @MainActor in
            do {
                try await store.joinIn {
                    _ = try await api.changeRole(gameId: gameId, to: .solver)
                }
            } catch {
                logRESTGap("role", error)
                notice.post(.joinInFailed(ArrivalFailure(digesting: error)))
            }
        }
    }

    /// The person's colour in the room (PROTOCOL.md section 12g). A refusal of any kind but a colour
    /// taken is a change that did not happen; a server from before this answers 404, and offers nothing.
    var colours: RoomColours {
        let api = api
        let gameId = gameId
        return RoomColours(
            crew: crewRoom.crew?.brief, ask: { try? await api.roomColour(gameId: gameId) },
            change: { slot in
                do {
                    return .changed(try await api.changeRoomColour(gameId: gameId, to: slot))
                } catch CrossyAPIError.api(_, let envelope) where envelope.colour != nil {
                    return .taken(envelope.colour!)
                } catch {
                    return .failed
                }
            })
    }

    /// The push-token registration the island binds to (§12a): this room's game id and
    /// itself as the REST sink. The island threads it through `.solveActivity`, so the
    /// controller reaches the two token endpoints without a singleton or an ambient URL.
    var liveActivityRegistration: LiveActivityRegistration {
        LiveActivityRegistration(gameId: gameId, sink: self)
    }

    /// The endgame's two reads (design/post-game/ENDGAME.md section 7; ROADMAP 18.5), each one
    /// attempt mapped to the answer CrossyUI waits on: a body, a 403 (a later joiner on the
    /// keystrokes, an ordinary answer), one that may pass (asked again), or a failure.
    /// The surface owns the retry and the state the two answers add up to (EndgameRoute).
    var endgameSource: EndgameSource {
        let api = api
        let gameId = gameId
        return EndgameSource(
            keystrokes: { await Self.answer { try await api.gameKeystrokes(gameId) } },
            picks: { await Self.answer { try await api.gamePicks(gameId) } }, gameId: gameId)
    }

    private static func answer(_ read: () async throws -> Data) async -> EndgameAnswer {
        do {
            return .ok(try await read())
        } catch CrossyAPIError.api(let status, _) {
            return .refusal(status: status)
        } catch CrossyAPIError.invalidResponse(let status?) {
            return .refusal(status: status)
        } catch CrossyAPIError.invalidResponse, CrossyAPIError.transport {
            return .notYet
        } catch {
            return .failed
        }
    }

    /// The post-game analysis fetch (owner ruling 2026-07-13): GET
    /// /games/{id}/analysis mapped to the render shape, or nil on any failure (a 404
    /// during the completion race, transport weather, a decode fault). One attempt;
    /// the solve screen retries a few times before it calls the game absent
    /// (AnalysisModel). Member-gated and completed-only server-side (PROTOCOL.md §12),
    /// INV-6-safe (userIds and numbers only).
    func fetchAnalysis() async -> RoomAnalysis? {
        do {
            return RoomMapping.analysis(try await api.gameAnalysis(gameId))
        } catch {
            return nil
        }
    }

    /// The completion share card's whole server-side act (Wave 14.5; PROTOCOL.md §12,
    /// design/post-game/SHARE.md). Mint (or return) the public share link
    /// (`POST /games/{id}/share`, member + completed gated, idempotent), build the card
    /// PNG URL for the current ground (ShareCardLink, the single pure construction the
    /// UI also pins), and fetch the SERVER-rendered card. The card endpoint is public
    /// (no bearer) and immutable-cached, so a plain `URLSession` fetch is right; the
    /// server card is the one visual source of truth (the same `@crossy/share-card`
    /// builder the web uses), so nothing is drawn natively here. INV-6 holds: no board
    /// letter enters this path, only the PNG the server renders from the letter-free
    /// bundle. Returns the image, the minted share URL, and the puzzle title (the sheet's
    /// subject), or nil on any failure (mint 4xx, PNG fetch, offline) so the affordance
    /// resolves to its quiet non-scolding failure, never a scolding alert.
    func mintShareCard(ground: GridGround) async -> (image: UIImage, url: URL, title: String?)? {
        let link: ShareLinkResponse
        do {
            link = try await api.createShareLink(gameId: gameId)
        } catch {
            logRESTGap("share", error)
            return nil
        }
        guard let shareUrl = URL(string: link.shareUrl),
            let cardURL = ShareCardLink.cardURL(shareUrl: shareUrl, ground: ground)
        else { return nil }
        do {
            let (data, response) = try await URLSession.shared.data(from: cardURL)
            guard let http = response as? HTTPURLResponse,
                (200..<300).contains(http.statusCode),
                let image = UIImage(data: data)
            else { return nil }
            return (image, shareUrl, puzzleTitle)
        } catch {
            return nil
        }
    }

    /// The share menu's mint (SolvedShareLink, read through ShareMenuLink by Copy link, Share…
    /// and the QR): once the room is solved, the solve's public share link, minted once through
    /// the same idempotent `POST /games/{id}/share` the share card rides, or the invite again if
    /// the mint fails (logged, and asked again on the next tap).
    lazy var solvedShareLink = SolvedShareLink { [weak self] in
        guard let self else { return nil }
        do {
            return URL(string: try await self.api.createShareLink(gameId: self.gameId).shareUrl)
        } catch {
            self.logRESTGap("share link", error)
            return nil
        }
    }

    /// A failed operation logs in debug builds; release builds stay silent here.
    /// What the person sees is the caller's: ending the game, removing someone
    /// and the share card post the room's notice (RoomNotice).
    private func logRESTGap(_ operation: String, _ error: any Error) {
        #if DEBUG
            print("[RealRoom] \(operation) failed: \(describe(error))")
        #endif
    }

    private func describe(_ error: any Error) -> String {
        if let apiError = error as? CrossyAPIError, let code = apiError.apiCodeString {
            return code
        }
        return "\(error)"
    }
}

/// The live push-token sink (§12a): RealRoom forwards the island's register and
/// unregister to the same bearer-authed REST client kick and abandon ride. The registrar
/// (CrossyProtocol) owns the paths and body; this is the thin binding to the real client.
@available(iOS 18.0, *)
extension RealRoom: LiveActivityTokenSink {
    func registerLiveActivityToken(
        path: [String], _ body: LiveActivityTokenRegistration
    ) async throws {
        try await api.registerLiveActivityToken(path: path, body)
    }

    func unregisterLiveActivityToken(path: [String]) async throws {
        try await api.unregisterLiveActivityToken(path: path)
    }
}

/// The injected-token side of the I3 auth seam: a fixed bearer (the CROSSY_IT_*
/// pattern the harness and the fixture walk speak). Production rooms ride the
/// Keychain-backed AuthSession through the same BearerTokenProviding port.
struct FixedBearerToken: BearerTokenProviding {
    let token: String
    func currentToken() async throws -> String { token }
}

/// The tapped card's true facts, recorded beside the navigation path at tap time (the
/// seeded-birth rule, DESIGN.md §4, §12), so the room is born identity-true before the
/// #132 zoom push and the goo plays on live data. The card's full member stack (roles
/// included, so the solvers-only pill filter applies identically) and its member-only
/// invite code (so the share payload exists pre-REST). Deep links and code-joins have
/// no card and record nothing; REST is the authority and overwrites both when it lands.
/// The arrival layer keys these by gameId beside `roomZoomSourceID` and clears them on
/// sign-out, the same lifecycle.
struct RoomArrivalSeed {
    let members: [RoomCardMember]
    let inviteCode: String?
}
