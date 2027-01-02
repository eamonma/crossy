//
//  ContentView.swift
//  Crossy
//
//  The app's root, routed by launch configuration (roadmap I3):
//
//    CROSSY_IT_* with a game id  straight into RealRoom against that stack (the I1e
//                                harness pattern; unchanged from I2)
//    any -i2* script or -demoRoom  DemoRoom, the loopback fixture (the fresh-clone
//                                demo path, exactly as before)
//    otherwise                   the arrival journey (EXPERIENCE.md §2): Welcome →
//                                sign in → Rooms → tap a room → the live solve.
//                                -i3Fixture walks it with no network and no key.
//
//  Ground follows system appearance inside every screen (ID-3).
//

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import CrossyStore
import CrossyUI
import SwiftUI
import UIKit

struct ContentView: View {
    #if DEBUG
    /// The Live Activity lab's switch (LiveActivityLab.swift), set by a Debug link so a phone
    /// with no launch arguments can reach it.
    @AppStorage(LiveActivityLab.key) private var liveActivityLabOn = false
    /// The party remote lab's switch (PartyRemoteLab.swift), set the same way.
    @AppStorage(RoomStandInLab.key) private var partyRemoteLabOn = false
    /// The floor lab's switch (CrossyUI's FloorLab.swift), set the same way.
    @AppStorage(FloorLab.key) private var floorLabOn = false
    /// The pictures lab's switch (PictureLabScreen.swift), set the same way.
    @AppStorage(PictureLab.key) private var pictureLabOn = false
    #endif

    var body: some View {
        #if DEBUG
        if LiveActivityLab.launched || liveActivityLabOn {
            // The Quarters Live Activity stepped by hand: evidence only.
            LiveActivityLab()
        } else if partyRemoteLabOn {
            // The endgame's remote over a stand-in room with a TV: evidence only.
            PartyRemoteLab().preferredColorScheme(CrosstopherLab.pinnedAppearance)
        } else if floorLabOn {
            // A crew's floor with no crew, at every count.
            FloorLabScreen()
        } else if pictureLabOn {
            // A board with a maker's picture on it, over the offline room.
            PictureLabScreen().preferredColorScheme(CrosstopherLab.pinnedAppearance)
        } else {
            routed.preferredColorScheme(CrosstopherLab.pinnedAppearance)
        }
        #else
        // -appearance dark|light pins the scheme for evidence runs: the simulator's own
        // appearance switch does not always reach the app (the EndgameLab finding).
        routed.preferredColorScheme(CrosstopherLab.pinnedAppearance)
        #endif
    }

    @ViewBuilder
    private var routed: some View {
        if let mode = CrosstopherLab.mode {
            // Crosstopher held still for review (CrosstopherLab.swift): evidence only.
            CrosstopherLab(mode: mode)
        } else if ProcessInfo.processInfo.arguments.contains("-morphLab") {
            // The glassEffectID recheck rig (MorphLab.swift): evidence only.
            MorphLab()
        } else if ProcessInfo.processInfo.arguments.contains("-reactionLab") {
            // The reaction sticker/fan rig (ReactionLab.swift, Wave 7.5): the
            // motion review surface for stickers, piles, the coalesce pulse, the
            // settle-boundary proof, and the fan. Evidence only.
            ReactionLab()
        } else if ProcessInfo.processInfo.arguments.contains("-meltLab") {
            // The scrubbed melt's recheck rig (MeltLab.swift): evidence only.
            MeltLab()
        } else if ProcessInfo.processInfo.arguments.contains("-islandLab") {
            // The island rendering rig (IslandLab.swift): a real Live Activity stepped
            // from the foreground, no APNs. Evidence only.
            IslandLab()
        } else if ProcessInfo.processInfo.arguments.contains("-pillArrivalLab") {
            // The constant-built board inset's live-timing rig (PillArrivalLab.swift,
            // DESIGN.md §2, SLICE C): delays the board and the welcome, pins the grid's
            // first-frame top against the live top so a capture proves the board never
            // moved when the pill arrived. Evidence only.
            PillArrivalLab()
        } else if ProcessInfo.processInfo.arguments.contains("-seededBirthLab") {
            // The seeded-birth rig (SeededBirthLab.swift, DESIGN.md §4, §12): stands the
            // withholding room's seeded bar (back + identity-true players + share, the
            // guest-spectator filtered, the timer welcome-gated), so the seeded frame
            // the live goo grows from is capturable offline. Evidence only.
            SeededBirthLab()
        } else if ProcessInfo.processInfo.arguments.contains("-endgameLab") {
            // The endgame on its synthetic rooms with no backend (EndgameLab.swift, 18.5):
            // every state of the surface, scriptable. Evidence only.
            EndgameLab()
        } else if let config = RoomConfig.resolve() {
            // The room's top chrome is the system nav bar's items now (the
            // toolbar-adoption ruling, DESIGN.md §4), and toolbar items render
            // only inside a navigation container: the standalone compositions
            // wrap in a stack wearing the same bar chrome as the pushed room,
            // so the harness and the evidence rigs keep the whole chrome.
            // Nothing pushes here; back keeps its standalone no-op.
            NavigationStack {
                RealRoomView(room: RealRoom(config: config))
                    .modifier(RoomNavBarChrome())
            }
        } else if wantsDemoRoom {
            NavigationStack {
                DemoRoomView()
                    .modifier(RoomNavBarChrome())
            }
            .modifier(DemoWindow())
        } else {
            ArrivalRootView()
                #if DEBUG
                    .modifier(FixtureWindow())
                #endif
        }
    }

    /// The demo fixture's triggers: its own flag, or any of the -i2* scripts that
    /// have always implied it (a scheme invocation from the I2 waves keeps landing
    /// exactly where it used to).
    private var wantsDemoRoom: Bool {
        let arguments = ProcessInfo.processInfo.arguments
        return arguments.contains("-demoRoom")
            || arguments.contains { $0.hasPrefix("-i2") }
    }
}

/// The offline fixture room (DemoRoom): a typeable board with no network.
/// `onBack` pops home when the arrival flow composes this room (-i3Fixture);
/// the standalone -i2* launches have nowhere to go and keep the no-op.
struct DemoRoomView: View {
    @State private var room: DemoRoom
    /// The share menu's TVs, offline (-demoScreens); nil keeps the menu without Show on a TV.
    @State private var screens: ScreensModel?
    /// The endgame's escape hatch (EndgameOptOut): `-endgame.optOut YES` on the launch line
    /// shows the opted-out finished board, as a link carrying endgame=0 would.
    @AppStorage(EndgameOptOut.key) private var endgameOptedOut = false
    /// One avatar cache shared by the room's live pucks and the island snapshot, so the
    /// island writes the very images the room already resolved (no second fetch).
    @State private var avatarCache = AvatarImageCache()
    @State private var shareInvite: ShareInvitePayload?
    /// What the room has to say (RoomNotice): offline, Copy link, and Show on a TV once its sheet has closed.
    @State private var notice: RoomNoticeModel
    /// Asking, offline: whoever is asked is asked, and nobody asks back.
    @State private var asks: AskRoomModel
    /// Inviting a crew, of the made-up ones (-i3Crews).
    @State private var crewInvite: CrewInviteModel
    @Environment(\.gridGround) private var ground
    /// The personal reaction set the fan wears (D25): the arrival flow passes the
    /// model's shared store so a Settings edit reaches this room live; the standalone
    /// -i2*/-demoRoom rigs pass none and the fallback below still reads the cached
    /// five off the shared UserDefaults, so every composition wears the person's set.
    var reactionSets: ReactionSetStore?
    @State private var fallbackReactionSets = ReactionSetStore()
    /// The per-device Solving store, for the board's Outline cursors and words switch:
    /// the arrival flow passes its shared store so a Settings flip repaints this board
    /// live; the standalone rigs pass none and the fallback reads the same standard
    /// defaults (so `-board.outlinedMarks YES` on the launch line flips it too).
    var typingPrefs: NavigationSettingsStore?
    @State private var fallbackTypingPrefs = NavigationSettingsStore()
    var onBack: () -> Void = {}

    /// `arguments` opens the room a launch line would (a debug lab's, PartyRemoteLab); nil reads
    /// the process's own.
    init(
        arguments: [String]? = nil, reactionSets: ReactionSetStore? = nil,
        typingPrefs: NavigationSettingsStore? = nil,
        onBack: @escaping () -> Void = {}
    ) {
        let room = arguments.map { DemoRoom(arguments: $0) } ?? DemoRoom()
        _room = State(initialValue: room)
        let notice = RoomNoticeModel()
        _notice = State(initialValue: notice)
        let asks = AskRoomModel(port: FixtureAsks())
        asks.stand(in: notice)
        _asks = State(initialValue: asks)
        // The id the walk's finish has.
        let crewInvite = CrewInviteModel(gameId: "fixture")
        crewInvite.stand(in: notice)
        _crewInvite = State(initialValue: crewInvite)
        _screens = State(
            initialValue: Self.screens(
                arguments ?? ProcessInfo.processInfo.arguments, store: room.store,
                onConnected: { notice.post(.tvConnected) }))
        self.reactionSets = reactionSets
        self.typingPrefs = typingPrefs
        self.onBack = onBack
    }
    /// -demoOpening <ms> (evidence only): withhold the board and the deck for that
    /// long, then release them with no animation in the transaction, exactly as
    /// RealRoomView's `ready` lands, so the live room's settle beat is recordable
    /// offline.
    @State private var opening = DemoRoomView.openingHold != nil

    private static var openingHold: Int? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: "-demoOpening"),
            arguments.indices.contains(index + 1)
        else { return nil }
        return Int(arguments[index + 1])
    }

    var body: some View {
        SolveScreen(
            store: room.store,
            puzzle: room.puzzle,
            clues: room.clues,
            roomName: room.roomName,
            puzzleTitle: room.puzzleTitle,
            puzzleAuthor: room.puzzleAuthor,
            puzzleDate: room.puzzleDate,
            inviteCode: room.inviteCode,
            // The fixture's shareable link: the share pill, its menu, and its
            // QR sheet all render offline over the same URL a live room would
            // build (ShareInvite.url), so the whole surface is judgeable with
            // no network.
            shareUrl: ShareInvite.url(
                gameId: room.gameId, code: room.inviteCode),
            model: room.selection,
            chrome: room.chrome,
            avatarCache: avatarCache,
            opening: opening,
            onBack: onBack,
            // Copy link is real even offline (it writes only to the local
            // pasteboard; no network, no REST): the share menu's primary row
            // is device-judgeable over the fixture URL.
            onCopyShareLink: { url in
                UIPasteboard.general.string = url.absoluteString
                notice.post(.linkCopied)
            },
            // The share sheet itself is real (it writes nothing; PROTOCOL.md
            // has no bearing on it), so the demo presents it exactly as a
            // live room would, over the fixture URL: the tertiary channel is
            // device-judgeable offline. No mint offline, so the link stays the
            // invite even once the demo is solved.
            onShareInvite: { url, message in
                shareInvite = ShareInvitePayload(url: url, message: message)
            },
            onEndGame: {},
            onKick: { _ in },
            // The endgame's two reads, answered from the fixture (EndgameDemo.swift), unless
            // the device opted out, exactly as the live room gates them.
            endgame: endgameOptedOut
                ? nil
                : room.endgameFixture.map {
                    DemoFixture.endgameSource(
                        $0, answer: EndgameLab.argument("-demoEndgameAnswer"))
                },
            // The personal five (D25): the shared store when the arrival flow
            // composes this room, else the cache-backed fallback.
            reactionSets: reactionSets ?? fallbackReactionSets,
            prefersOutlinedMarks: (typingPrefs ?? fallbackTypingPrefs).outlinedBoardMarks,
            makesRoom: (typingPrefs ?? fallbackTypingPrefs).makesRoom,
            // What the room has to say, in its clue bar.
            notice: notice
        )
        // -demoPicture (PictureLab, debug only): a made-up picture on the board.
        .environment(
            \.roomPictures,
            room.pictures.map { RoomPictures(pictures: $0, prefs: typingPrefs ?? fallbackTypingPrefs) })
        // -demoDressed (DressedSample, debug only): what the puzzle ends with.
        .environment(\.roomEnding, room.ending)
        // Everyone round the board, and the colours nobody here has, with no server to ask.
        .environment(\.aroundRoom, room.around)
        // -demoParty (RoomStandIn, debug only): a stand-in room with a TV for the remote.
        .environment(\.roomParty, room.party?.with(me: room.store.selfUserId))
        // -demoScreens (ScreensStandIn, debug only): the share menu's TVs, offline.
        .environment(\.screens, screens)
        .environment(\.askRoom, asks)
        .environment(\.crewInvite, crewInvite)
        .roomNotice(notice)
        // The island (I5a): starts on backgrounding an ongoing room, per the
        // policy the composition root feeds (SolveActivityController). `total` is
        // the puzzle's playable-cell count, so the born-live first frame carries the
        // room's real progress (§12a).
        .solveActivity(
            store: room.store, chrome: room.chrome, roomName: room.roomName,
            total: room.puzzle.playableCellCount, avatarCache: avatarCache)
        .shareInviteSheet(invite: $shareInvite)
        .task { await room.run() }
        .task {
            guard let hold = DemoRoomView.openingHold else { return }
            try? await Task.sleep(for: .milliseconds(hold))
            opening = false
        }
    }
}

extension DemoRoomView {
    /// The share menu's TVs over the offline stand-in (-demoScreens, debug only), named from the
    /// demo room's roster: the stand-in's other member is the room's first other person.
    @MainActor
    static func screens(
        _ arguments: [String], store: GameStore, onConnected: @escaping @MainActor () -> Void
    ) -> ScreensModel? {
        #if DEBUG
            guard let start = ScreensStandIn.requested(arguments) else { return nil }
            return ScreensModel(
                port: ScreensStandIn(start: start, delay: ScreensStandIn.delay(arguments)),
                me: { ScreensStandIn.meId },
                nameOf: { id in
                    let other = store.participants.first { $0.userId != store.selfUserId }
                    return id == ScreensStandIn.otherId
                        ? other?.displayName
                        : store.participants.first { $0.userId == id }?.displayName
                },
                options: { store.status == .ongoing ? store.screenOptions : nil },
                setOptions: { openClues, joinCode in
                    store.setScreenOptions(openClues: openClues, joinCode: joinCode)
                },
                myColor: { ScreensModel.color(of: store.selfUserId, in: store) },
                camera: .launch,
                onConnected: onConnected)
        #else
            return nil
        #endif
    }
}

/// The live-stack room (RealRoom): REST fetch then the real socket. Before the REST
/// view lands, `room.puzzle` is a 1x1 stand-in that carries no true geometry (RealRoom
/// initializer), so SolveScreen mounts with its board WITHHELD (`opening`): a board
/// built from the stand-in would show the wrong dimensions for one frame and then
/// reflow, the bug I3f closes (mirrors the web loading shell, apps/web/src/LiveApp.tsx's
/// `LoadingGameShell`: nothing renders at the wrong size, ever). The screen itself is
/// never swapped: ONE SolveScreen, one toolbar host, from the push's first frame to the
/// room's last (the mid-transition paint finding, DESIGN.md §4). A fatal wiring failure
/// reads plainly instead of a blank room. `onBack` is the bar's back button and `onExit`
/// the kicked terminal's way home (both pop to Rooms); the harness composition has
/// nowhere to pop to and keeps the default no-ops.
@available(iOS 18.0, *)
struct RealRoomView: View {
    @State private var room: RealRoom
    private let onBack: () -> Void
    private let onExit: () -> Void
    @State private var ready = false
    /// Why the room is not on the screen (RealRoom.fatal, which nothing observes).
    @State private var fatal: RoomOpenFailureMessage?
    /// How many times a room that would not open has been tried again.
    @State private var retries = 0
    /// The push's settle beat (the mid-transition paint finding, DESIGN.md §4): bar
    /// item content hosted or re-hosted while the zoom push is in flight is measured
    /// but never composited — the capsules stand hollow until the next whole-bar
    /// rebuild (the blank capsules the owner saw, both eras) — and even a settled host SWAP
    /// blanks every item for a beat (the owner's flash). The room therefore mounts
    /// ONE SolveScreen with the push (one toolbar host for the room's whole life)
    /// and freezes the bar's ITEM SET (SolveScreen.barSettled) until the transition
    /// is over, so the timer only ever inserts into a settled, standing bar. The
    /// BOARD does not wait for this beat: our own hierarchy paints fine mid-flight
    /// (only bar content goes hollow), so the room's content arrives at `ready`.
    @State private var pushSettled = false
    @State private var shareInvite: ShareInvitePayload?
    /// The minted completion share card, presented on success (Wave 14.5). Set by the
    /// injected prepare closure once the mint + PNG fetch land; `.sheet(item:)` clears it
    /// on dismissal.
    @State private var shareCardPayload: ShareCardPayload?
    /// The endgame's escape hatch (ROADMAP 18.5.6): every completed room shows the endgame
    /// unless a link carrying endgame=0 opted this device out (EndgameOptOut, CrossyApp's
    /// router); endgame=1 clears it.
    @AppStorage(EndgameOptOut.key) private var endgameOptedOut = false
    /// One avatar cache shared by the room's live pucks and the island snapshot, so the
    /// island writes the very images the room already resolved (no second fetch).
    @State private var avatarCache = AvatarImageCache()
    /// The personal reaction set the fan wears (D25): the arrival flow passes the
    /// model's shared store, so a Settings edit reaches this room live; the harness
    /// composition passes none and the fallback still reads the cached five.
    private let reactionSets: ReactionSetStore?
    /// How the person came in, where it was from their crews: a game started for anyone with the link
    /// opens with the link to send.
    private let arrival: CrewsArrival?
    /// The Slop waiting room this room has grown out of, which leaves its board standing until this one is there.
    private let landing: SlopLanding?
    @State private var fallbackReactionSets = ReactionSetStore()
    @Environment(\.colorScheme) private var colorScheme

    init(
        room: RealRoom,
        arrival: CrewsArrival? = nil,
        landing: SlopLanding? = nil,
        finish: ((_ room: CrewRoom, _ title: String?) -> CrewFinishRoom?)? = nil,
        asking: RoomAsking = RoomAsking(),
        reactionSets: ReactionSetStore? = nil,
        onBack: @escaping () -> Void = {},
        onExit: @escaping () -> Void = {}
    ) {
        _room = State(initialValue: room)
        self.arrival = arrival
        self.landing = landing
        self.finish = finish
        self.asking = asking
        self.reactionSets = reactionSets
        self.onBack = onBack
        self.onExit = onExit
    }

    private let asking: RoomAsking

    /// The crews' part of the room's finish, for an account that has them.
    private let finish: ((_ room: CrewRoom, _ title: String?) -> CrewFinishRoom?)?

    /// Everyone round the board, and your colour (PROTOCOL.md section 12g). A room that has grown out of
    /// a waiting room never opens that way: everybody there has been looking at each other.
    private var aroundRoom: AroundRoom? {
        ready ? AroundRoom(opensAs: landing == nil ? room.gameId : nil, colours: room.colours) : nil
    }

    @Environment(\.gridGround) private var ground

    /// The FAILURE screen's seeded trailing cluster (the seeded-birth rule, DESIGN.md
    /// §4, §12), or nil when the room was not born with a seed (a deep link or a
    /// code-join), which keeps that bar back-only. The live path no longer uses the
    /// opening host (one SolveScreen owns the bar for the room's whole life; the
    /// mid-transition paint finding): this seed dresses only the room-cannot-open
    /// screen, so the goo still has something identity-true to land on. Built from
    /// the SEEDED
    /// store: `room.store.participants` are the card's members (seeded at construction,
    /// still standing pre-welcome), mapped to RosterMember through the SAME field map
    /// SolveScreen and the island use, so the withholding pill renders through the exact
    /// same RosterMenu → RosterList.cluster path the live pill uses (solvers-only, so a
    /// seeded spectator seeds the store but never widens the pill). The share payload is
    /// built from the seeded invite code exactly as SolveScreen's is (ShareInvite.url),
    /// so the withholding share pill and the live one carry the same URL. The action
    /// closures match SolveScreen's (copy/share through ShareInvite, kick through the
    /// room, Join in through the room's seat change, RealRoom.joinIn).
    private var openingSeed: RoomOpeningSeed? {
        guard room.chrome.seeded else { return nil }
        let members = room.store.participants.map {
            RosterMember(
                userId: $0.userId, displayName: $0.displayName, wireColor: $0.color,
                avatarUrl: $0.avatarUrl,
                isHost: $0.role == .host, isSpectator: $0.role == .spectator,
                connected: $0.connected)
        }
        let shareUrl = ShareInvite.url(gameId: room.gameId, code: room.inviteCode)
        return RoomOpeningSeed(
            members: members,
            selfUserId: room.store.selfUserId,
            shareCode: room.inviteCode,
            shareUrlString: shareUrl?.absoluteString,
            onJoinIn: { room.joinIn() },
            onKick: { userId in room.kick(userId: userId) },
            onCopyShareLink: {
                if let shareUrl {
                    UIPasteboard.general.string = shareUrl.absoluteString
                    room.notice.post(.linkCopied)
                }
            },
            onShareInvite: {
                shareInvite = shareUrl.map { ShareInvitePayload(url: $0, message: nil) }
            })
    }

    var body: some View {
        Group {
            if let fatal, pushSettled {
                // The failure branch keeps a way out (DESIGN.md §4, the live-data birth
                // rule): OUR back button stands so a room that cannot open is never a
                // dead end. A seeded room stands its identity-true players and share
                // pills here too (the goo has something to land on even when the room
                // then fails); the timer stays welcome-gated, so it never appears.
                RoomOpenFailure(message: fatal, dark: colorScheme == .dark) {
                    self.fatal = nil
                    ready = false
                    retries += 1
                }
                    .modifier(
                        RoomOpeningToolbarHost(
                            ground: ground, seed: openingSeed, onBack: onBack))
            } else {
                // The bar is born with the push and hosted exactly once (DESIGN.md
                // §4, the live-data birth rule + the mid-transition paint finding):
                // SolveScreen mounts here from the push's first frame, its board
                // withheld until the REST geometry lands AND the zoom settles, its
                // bar's item set frozen until the settle beat. OUR back button (and,
                // seeded, the identity-true players and share pills) stand from
                // frame one so the #132 zoom push goos them in place; the timer and
                // the board arrive together against the settled, standing bar, so
                // no capsule is ever hosted mid-flight (hollow) or re-hosted (the
                // flash).
                SolveScreen(
                    store: room.store,
                    puzzle: room.puzzle,
                    clues: room.clues,
                    roomName: room.roomName,
                    // The facts sheet's title and byline, off the game view (no date
                    // rides the wire, so none is passed).
                    puzzleTitle: room.puzzleFacts.title,
                    puzzleAuthor: room.puzzleFacts.author,
                    inviteCode: room.inviteCode,
                    // The composition root owns the game id, so it builds the
                    // link (ShareInvite.url): the same URL the share menu's QR
                    // sheet encodes, the Copy link row writes, and the sheet
                    // sends.
                    shareUrl: ShareInvite.url(
                        gameId: room.gameId, code: room.inviteCode),
                    model: room.selection,
                    chrome: room.chrome,
                    avatarCache: avatarCache,
                    // The board is OUR hierarchy: it paints fine mid-transition
                    // (only BAR content hosted mid-flight goes hollow), so the
                    // grid, clue bar, and deck arrive the instant the geometry
                    // does — on a fast wire that is inside the zoom itself, the
                    // old immediacy — while the bar's item set alone waits out
                    // the settle beat.
                    opening: !ready || landing?.holdsBack == true,
                    barSettled: pushSettled,
                    // The live socket carries checkPuzzle (PROTOCOL.md §5), so the
                    // facts sheet grows its check row here — and only here (design
                    // R8: the demo's loopback drops the command and keeps the
                    // default false, so the demo never offers a dead act).
                    supportsRoomCheck: true,
                    onBack: onBack,
                    // A spectator's Join in asks the server for a solver's seat
                    // (`POST /games/{id}/role`, PROTOCOL.md §12), as the web's does.
                    onJoinIn: { room.joinIn() },
                    onExit: onExit,
                    // The pasteboard write is the composition root's (CrossyUI
                    // stays UIKit-free); abandon rides the REST client through
                    // RealRoom (PROTOCOL.md §12). Copy link now owns invite
                    // copying (owner ruling 2026-07-11: the facts card's
                    // copy-code row retired for the share menu). The menu closes on
                    // the tap, so the room's notice confirms the copy.
                    onCopyShareLink: { url in
                        UIPasteboard.general.string = url.absoluteString
                        room.notice.post(.linkCopied)
                    },
                    // Same seam, same reasoning: the composition root owns
                    // UIActivityViewController (ShareSheet.swift) so CrossyUI
                    // stays UIKit-free. The URL is the one the QR encodes and
                    // Copy link writes (ShareMenuLink), never re-derived.
                    // A solved room's share carries the solve's words (ShareInvite.message).
                    onShareInvite: { url, message in
                        shareInvite = ShareInvitePayload(url: url, message: message)
                    },
                    // A solved room's Copy link, Share… and QR pass on the solve's share
                    // link, not the invite, whose preview always reads "You're invited"
                    // (the invite if the mint fails).
                    solvedShareLink: room.solvedShareLink,
                    onEndGame: { room.endGame() },
                    onKick: { userId in room.kick(userId: userId) },
                    // The analysis fetch closes over the REST client and game id here
                    // (AD-2: CrossyUI stays out of the REST ring); the solve screen
                    // owns the when (completed) and the retries (owner ruling
                    // 2026-07-13).
                    fetchAnalysis: { await room.fetchAnalysis() },
                    // The endgame's two reads: every completed room's, unless this device
                    // opted out (EndgameOptOut).
                    endgame: endgameOptedOut ? nil : room.endgameSource,
                    // The completion share card (Wave 14.5): the composition root owns
                    // the REST mint, the public PNG fetch, the UIImage, and the activity
                    // sheet (AD-2), so the whole act rides here. On success it stages the
                    // payload the sheet presents and reports true; any failure reports
                    // false, which the share menu's row shows as its quiet retry, and
                    // the room's notice says at once (the menu has closed). The live
                    // room passes this; the offline demo passes none (no server to mint),
                    // so its share menu carries no card row.
                    prepareShareCard: { ground in
                        guard let card = await room.mintShareCard(ground: ground) else {
                            room.notice.post(.shareCardFailed)
                            return false
                        }
                        shareCardPayload = ShareCardPayload(
                            image: card.image, url: card.url, subject: card.title)
                        return true
                    },
                    // The personal five (D25): the shared store when the arrival
                    // flow composes this room, else the cache-backed fallback.
                    reactionSets: reactionSets ?? fallbackReactionSets,
                    // The person's live swipe-sensitivity preference (root DESIGN.md
                    // §5): read here in the view body so the @Observable store tracks,
                    // and a Settings change reaches this open room's next swipe.
                    swipeTuning: room.swipeTuning,
                    // The Outline cursors and words switch, read here likewise, so
                    // flipping it in Settings repaints this board on its next render.
                    prefersOutlinedMarks: room.prefersOutlinedMarks,
                    // The Make room for cross-references switch, read here likewise.
                    makesRoom: room.makesRoom,
                    // What the room has to say, in its clue bar: a call's own "Called the room to 12 Across"
                    // (design/solve/FLARE.md F3, F5), and what is posted here.
                    notice: room.notice
                )
                // The maker's pictures on the board, and this person's Plain grid.
                .environment(\.roomPictures, RoomPictures(pictures: room.pictures, prefs: room.prefs))
                // What the puzzle ends with, once it is solved.
                .environment(\.roomEnding, room.ending)
                .environment(\.aroundRoom, aroundRoom)
                .environment(\.crewFinish, ready ? finish?(room.crewRoom, room.puzzleTitle) : nil)
                .environment(\.crewInvite, room.crewInvite)
                .environment(\.askRoom, room.asks)
                // The endgame's remote (PROTOCOL.md §9a): the room's playback, and who this
                // member is once the welcome says. Only the endgame reads it.
                .environment(\.roomParty, RoomParty(link: room.party, me: room.store.selfUserId))
                // Show on a TV in the share menu (PROTOCOL.md §12b): the room's TVs.
                .environment(\.screens, room.screens)
                // The island (I5a), same wiring as DemoRoom, plus the push-token
                // registration (§12a): the live room threads its game id and REST sink so
                // the server can drive the island. `total` is the puzzle's playable-cell
                // count for the born-live first frame (§12a). The offline fixture passes
                // no registration.
                .solveActivity(
                    store: room.store, chrome: room.chrome, roomName: room.roomName,
                    total: room.puzzle.playableCellCount,
                    registration: room.liveActivityRegistration,
                    avatarCache: avatarCache)
                .shareInviteSheet(invite: $shareInvite)
                .shareCardSheet(payload: $shareCardPayload)
            }
        }
        // On either branch: a seeded room that cannot open still offers Copy link and the host's
        // remove, and with no clue bar says what came of them under its bar.
        .roomNotice(room.notice)
        .modifier(RoomAskingWatch(asking: asking, gameId: room.gameId, asks: room.asks))
        .task(id: retries) {
            await room.run(onReady: {
                if let start = landing?.start { room.selection.jump(to: start) }
                fatal = room.fatal
                ready = true
                landing?.arrived(failed: room.fatal != nil)
            })
            fatal = room.fatal
        }
        // The settle clock starts with the push (this view mounts when the zoom
        // begins). 0.8s clears the zoom's ~0.6s run with margin; a slow network
        // dominates it anyway (`ready` lands later), so only LAN-fast arrivals
        // actually wait, and what they wait for is a bar that paints.
        .task {
            try? await Task.sleep(nanoseconds: 800_000_000)
            pushSettled = true
        }
        .task(id: ready) {
            // Nobody has been asked to a game for anyone with the link, so the link is the next thing.
            guard ready, arrival?.kind == .byLink,
                let url = ShareInvite.url(gameId: room.gameId, code: room.inviteCode)
            else { return }
            try? await Task.sleep(for: .milliseconds(900))
            if !Task.isCancelled { shareInvite = ShareInvitePayload(url: url, message: nil) }
        }
        .task(id: ready) {
            // Making the crew for this game put the last puzzle in it, and New game has gone.
            guard ready, let line = arrival?.line else { return }
            try? await Task.sleep(for: .milliseconds(900))
            if !Task.isCancelled { room.notice.post(.lastPuzzle(line)) }
        }
    }
}

/// What the shell knows that asking in a room needs (design/solve/ASKING.md).
struct RoomAsking {
    var crews: [Crew] = []
    var isGuest = false
    var onOpen: @MainActor (_ gameId: String, AskRoomModel) -> Void = { _, _ in }
    var onLeave: @MainActor (AskRoomModel) -> Void = { _ in }
}

private struct RoomAskingWatch: ViewModifier {
    let asking: RoomAsking
    let gameId: String
    let asks: AskRoomModel

    func body(content: Content) -> some View {
        content
            .onChange(of: asking.crews, initial: true) { _, crews in asks.crews = crews }
            .onChange(of: asking.isGuest, initial: true) { _, isGuest in asks.hasPhone = !isGuest }
            .onAppear { asking.onOpen(gameId, asks) }
            .onDisappear { asking.onLeave(asks) }
    }
}

/// How somebody came into a room from their crews.
struct CrewsArrival: Equatable {
    enum Kind {
        /// They have just started the crew's game.
        case started
        /// They joined a game of the crew's.
        case joined
        /// They have just started a game for anyone with the link.
        case byLink
    }

    let gameId: String
    let you: String
    let kind: Kind
    /// Where the puzzle before this one is, for somebody whose start made a crew of its people.
    var line: String? = nil
}

/// The heading and one honest sentence when a room cannot open (EXPERIENCE.md copy voice:
/// say what went wrong, no apology). A plain screen, not a modal.
private struct RoomOpenFailure: View {
    let message: RoomOpenFailureMessage
    let dark: Bool
    let onRetry: () -> Void

    private var ground: Color {
        dark
            ? Color(red: 0.07, green: 0.067, blue: 0.094)
            : Color(red: 0.949, green: 0.945, blue: 0.925)
    }
    private var ink: Color {
        dark
            ? Color(red: 0.929, green: 0.918, blue: 0.886)
            : Color(red: 0.114, green: 0.106, blue: 0.094)
    }

    var body: some View {
        ZStack {
            ground.ignoresSafeArea()
            VStack(spacing: 8) {
                Text(verbatim: message.title)
                    .font(.system(size: 17, weight: .semibold))
                    .accessibilityAddTraits(.isHeader)
                Text(verbatim: message.sentence)
                    .font(.system(size: 16, weight: .medium))
                if message.canRetry {
                    Button(action: onRetry) {
                        Text(verbatim: Copy.join.failed.retry)
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(ground)
                    }
                    .buttonStyle(.borderedProminent)
                    .buttonBorderShape(.capsule)
                    .controlSize(.large)
                    .tint(ink)
                    .padding(.top, 14)
                }
            }
            .multilineTextAlignment(.center)
            .foregroundStyle(ink)
            .padding(32)
        }
    }
}

#Preview {
    ContentView()
        .environment(PendingInvite())
        .environment(PendingPlay())
        .environment(PendingRoom())
        .environment(PendingCrew())
        .environment(PendingSlop())
        .environment(PendingMagicLink())
}
