// The room (roadmap I2c): room bar over the grid (a back button, the time pill
// carrying the weather and the ambient clock, the players pill; owner ruling
// 2026-07-10), the clue bar as its own glass over a separate key deck (owner
// ruling 2026-07-10; SP-i5), the clue browser as a custom overlay panel morphing
// from its chrome (SP-i1's single surface), the roster as a system Menu flowing
// out of the players pill (RosterMenu, the Mail mechanism), the room-facts card
// morphing from the time pill (the time pill is the room's facts; at completion
// it is the stats card, ID-2), weather per DESIGN.md §8, and the spectator edge
// with its one affordance, Join in. Since Home Row (design/solve/UX.md, owner
// ruling 2026-12-05) one pure function, SolveLayout, places the board, the constant
// clue slot, the four-row deck and the reaction key; this view only reads it.
// Ground follows system appearance through
// CrossyDesign tokens (ID-3: two renders of one drawing, never two code paths).
// Composition roots hand in a store, a mapped puzzle, a clue book, and a room
// name; the transport behind the store is the only thing that changes between
// the demo room and I3's real connection.

import CrossyCopy
import CrossyDesign
import CrossyParty
import CrossyProtocol
import CrossyStore
import SwiftUI

#if canImport(Accessibility)
    import Accessibility
#endif

@available(iOS 18.0, macOS 14.0, *)
@MainActor
public struct SolveScreen: View {
    private let store: GameStore
    private let puzzle: GridPuzzle
    /// The one-host arrival (DESIGN.md §4, the mid-transition paint finding): the
    /// live room mounts this screen WITH the push and never swaps it, so the bar
    /// is hosted exactly once. `opening` withholds the board and the deck (the
    /// puzzle is still the composition root's stand-in; no true geometry exists
    /// until REST lands) while the toolbar host stays mounted underneath.
    /// `barSettled` is the push's settle beat: until it is true, the bar's ITEM
    /// SET is frozen at its birth shape (presence computes against `connecting`),
    /// because an item inserted or re-hosted while the zoom is in flight is
    /// measured but never composited (the hollow-capsule finding). Steady-state
    /// compositions (the demo, the labs) pass neither and keep today's behavior.
    private let opening: Bool
    private let barSettled: Bool
    private let clues: ClueBook
    private let roomName: String
    private let puzzleTitle: String?
    private let puzzleAuthor: String?
    private let puzzleDate: String?
    /// The room's invite code, held client-side (PROTOCOL.md §12: `GET
    /// /games/{id}` returns it to any member). Feeds the share menu's titled
    /// read-aloud header and gates the share pill (with the link); nil while a
    /// room has no code in hand yet.
    private let inviteCode: String?
    /// The room's shareable link (ShareInvite.url, built by the composition
    /// root, which owns the game id). The share pill stands only when this and
    /// the code exist: never a dead control (the share surface).
    private let shareUrl: URL?
    private let onBack: () -> Void
    private let onJoinIn: () -> Void
    private let onExit: () -> Void
    /// Copy the share menu's link to the clipboard (the Copy link row; the
    /// composition root owns the platform pasteboard, CrossyUI reports the intent
    /// with the URL, the menu's one link, ShareMenuLink). This is where invite
    /// copying lives now (owner ruling 2026-07-11: the facts card's copy-code row
    /// retired).
    private let onCopyShareLink: (_ url: URL) -> Void
    /// Hand the menu's link to the system share surface (UIActivityViewController
    /// lives in the app target, AD-2; the card only reports the intent), with the
    /// words that go with it: nil while the room invites, the solve once it is
    /// solved (ShareInvite.message).
    private let onShareInvite: (_ url: URL, _ message: String?) -> Void
    /// Mints a solved room's share link, which Copy link, Share… and the QR then
    /// all pass on (ShareMenuLink). Nil (the offline demo) keeps the invite.
    private let solvedShareLink: SolvedShareLink?
    /// Whether this composition's transport carries `checkPuzzle` to a real
    /// server (design R8): the live room passes true; the demo's loopback DROPS
    /// the command, so it — and every lab and preview — keeps the default and
    /// the facts sheet never grows the check row. Gates the row's existence
    /// entirely, not just the send.
    private let supportsRoomCheck: Bool
    /// End the game, host abandon (`POST /games/{id}/abandon`, PROTOCOL.md §12).
    /// Confirmed in the facts card, then reported here.
    private let onEndGame: () -> Void
    /// Kick a member, host only (`DELETE /games/{id}/members/{userId}`,
    /// PROTOCOL.md §12). Confirmed in the roster menu, then reported here.
    private let onKick: (String) -> Void
    /// The post-game analysis fetch, injected by the composition root (it closes
    /// over the REST client and the game id, keeping CrossyUI out of the REST ring,
    /// AD-2): the first-correct owners the completion bloom paints. Nil for
    /// compositions with no analysis (labs, some previews): there the completion
    /// keeps the old last-writer bloom.
    private let fetchAnalysis: (() async -> RoomAnalysis?)?
    /// The completion share card's whole act (Wave 14.5), injected by the composition
    /// root: mint the share link, fetch the SERVER card PNG for the given ground, build
    /// the image, and present the system share sheet, returning true once the sheet has
    /// it and false on any failure. Closes over the REST client, URLSession, UIImage, and
    /// UIActivityViewController in the app target, so CrossyUI stays out of the REST ring
    /// and free of UIKit (AD-2). Nil for compositions with no server card (labs, the
    /// offline demo): the share menu carries no card row then.
    private let prepareShareCard: (@MainActor (GridGround) async -> Bool)?
    /// The endgame's two reads (ROADMAP 18.5), injected by the composition root unless this
    /// device opted out (EndgameOptOut). Nil is the finished board with the clue slot and its
    /// list (PostGameSurface.board): the opted-out device, the labs, the previews.
    private let endgame: EndgameSource?
    /// The person's live swipe-sensitivity preference resolved to thresholds
    /// (NavigationSettingsStore.swipeTuning), threaded into the board's gesture layer
    /// the way navigationPrefs feeds the cursor. The composition root reads the store
    /// live, so a Settings change reaches an open room's next swipe. Standard is the
    /// pre-preference behavior for callers that pass none.
    private let swipeTuning: SwipeTuning
    /// The person's Outline cursors and words switch (NavigationSettingsStore
    /// .outlinedBoardMarks), threaded like swipeTuning: the composition root reads the
    /// store live, so a Settings change reaches the board on its next render. Resolved
    /// with Increase Contrast into the board's mark style here (`markStyle`); false, the
    /// tint default, for callers that pass none.
    private let prefersOutlinedMarks: Bool
    /// Whether the board makes room when your clue names another (design/solve/SALIENCE.md Y4):
    /// the Solving page's switch (NavigationSettingsStore.makesRoom), threaded like the marks.
    /// A call to the room makes the board step back either way.
    private let makesRoom: Bool
    /// What the room says of itself (RoomNotice), in the clue bar: what the composition root posts, and the call's
    /// own "Called the room to 12 Across" and its hold hint (design/solve/FLARE.md F3, F5).
    private let notice: RoomNoticeModel
    @State private var model: SelectionModel
    @State private var chrome: RoomChromeModel
    @State private var completion = CompletionModel()
    /// Crosstopher's finish wake: once per game, at the live completion edge, the block beside
    /// the finishing square opens its eyes and looks at it (CrosstopherWakeLayer.swift).
    @State private var finishWake = FinishWakeModel()
    @State private var finishSound = FinishSound()
    @State private var analysis = AnalysisModel()
    @State private var shareCard = ShareCardModel()
    /// What the endgame's two reads added up to; loading until both answer.
    @State private var endgameData: EndgameData = .loading
    /// The titles the picks route carried (ENDGAME.md section 5.9); none before titles.
    @State private var endgameTitles: [EndgameTitle] = []
    /// What everyone was like, beside the picks (PERSONALITIES.md); none from an older server.
    @State private var endgamePersonalities: [EndgamePersonality] = []
    @State private var endgameReads: Task<Void, Never>?
    /// The endgame room's clue list, a sheet from the bar (18.5.4), and the word it asks the
    /// endgame to open.
    @State private var clueListPresented = false
    @State private var endgameCommand: EndgameCommand?
    /// What the endgame reports up (EndgameRoomClock.swift): the word open in Story, which the
    /// clue list opens on, and the replay's moment, which the time pill shows.
    @State private var endgameOpenWord: EndgameClue?
    /// The room's titles at rest, as the endgame reports them: the clue list heads with them.
    @State private var endgameTitlesAtRest: EndgameTitlesReveal.Credits?
    /// The endgame's board stands at rest on the finished room.
    @State private var endgameRests = false
    /// Fired late: the kiln has let go of the board after a live finish (EndgameKilnReleasedKey);
    /// until it has, the bloom paints no one's colour under the bisque (EndgameFiring.plainBloom).
    @State private var endgameKilnReleased = false
    @Environment(\.roomParty) private var party
    /// The room's crews, for what its finish offers (PROTOCOL.md section 12d).
    @Environment(\.crewFinish) private var crewFinish
    @State private var finishOffer: FinishOfferModel?
    /// Inviting a crew while the puzzle is being solved.
    @Environment(\.crewInvite) private var crewInvite
    /// The titles have been given once, so the next puzzle stands from then on.
    @State private var titlesGiven = false
    @State private var endgameReplay = EndgameReplayReading()
    /// The finish's titles ceremony holds the room (EndgameTitlesReveal.holdsRoom): the bar stands
    /// still under it.
    @State private var endgameCeremony = false
    @State private var terminalPourBack = TerminalPourBackGate()
    @State private var hapticFold = SolveHapticFold()
    /// The facts surface: a system sheet out of the time pill (2026-07-12,
    /// replacing the inflate-from-the-pill morph). A mid-solve surface only, so
    /// openFacts gates it to `ongoing` and a terminal transition dismisses it.
    @State private var factsPresented = false
    // The check vote (PROTOCOL.md §10, D32; Vote/). `voteMirror` mirrors `store.checkVote` so a close callback can
    // read the pre-close vote (the store has already cleared it when the close beat fires); `voteAct` is what plays
    // after a close, token-guarded against a newer vote superseding a scheduled withdrawal.
    @State private var voteMirror: CheckVoteState?
    @State private var voteAct: CheckVoteAct = .none
    @State private var voteActToken = 0
    /// The reader's side of the vote, and the keyboard's way to its two keys and back.
    @State private var voteKeys = VoteKeys()
    @State private var keyTurn = KeyTurn()
    /// The mark wash (U6): the reference-date instant a passing check's coats begin revealing
    /// in ascending cell order. Set on a live attributed check (never on snapshot healing, never
    /// under Reduce Motion), a breath after the marks apply, and retired once the wash finishes;
    /// the token guards the retirement against a newer wash.
    @State private var checkWashStartedAt: TimeInterval?
    @State private var checkWashToken = 0
    @State private var relay = CursorRelayThrottle()
    @State private var relayTrailing: Task<Void, Never>?
    /// The reaction sticker book (Wave 7.5; PROTOCOL.md §9): beside the store, never
    /// inside it (D24). The grid renders it; the fan and the store's fan-out feed it.
    @State private var reactions = ReactionModel()
    /// The fan's grammar (pure; ReactionFanModel). Owned here so the room's one
    /// dismissal seam can close a standing fan like any transient. Rebuilt when the
    /// personal set changes (below), so a Settings edit reaches an open room live.
    @State private var fan: ReactionFanModel
    /// The personal reaction set (D25), the shared store the composition root also
    /// feeds Settings, so the fan wears the person's own five and follows an edit
    /// live. nil (a rig with no store) reads the default five.
    private let reactionSets: ReactionSetStore?
    /// One avatar cache for the room's live pucks (the pill cluster), url-keyed so a
    /// shared avatar fetches once and the 1 Hz clock tick never re-hits the network
    /// (AvatarImage.swift). Injected into the environment below. A composition root may
    /// pass in the same instance it hands `.solveActivity`, so the island snapshot reads
    /// the images the room already resolved; otherwise a fresh one is made in init.
    @State private var avatarCache: AvatarImageCache
    /// The held Backspace's timer (17.6, KeyRepeat): armed by a Backspace press, stopped
    /// by its release and by every stop in `instrument`.
    @State private var backspaceRepeat = KeyRepeatDriver()
    // The flare (design/solve/FLARE.md): what this screen shows of a call (FlareBook), the
    // board stepping back for it (BoardDuck), this person's own call key (FlareCall) and its
    // hold timer, the stickers' step back, and a tick that wakes the room at the flare's
    // edges (the fade, the end, the way back closing, the key's rest ending).
    @State private var flares = FlareBook()
    /// Calls that have come in and not been read yet. The store's sink is wired once, by the screen
    /// as it was then, so it only leaves them here: the screen as it is now reads them.
    @State private var arrivedFlares: [FlareNotice] = []
    @State private var duck = BoardDuck()
    @State private var call = FlareCall()
    @State private var callHold: Task<Void, Never>?
    @State private var stickerDim: Double = 0
    @State private var flareTick = 0
    /// Reduce Motion and the app leaving the screen, mirrored as state: the store's flare sink
    /// runs outside the view's update, where an environment read is the value it was wired
    /// with, not the current one.
    @State private var flareQuiet = false
    @State private var sceneAway = false
    /// Everyone round the board, a step back from it, and your colour there (Around/).
    @State private var around = AroundModel()
    @State private var yourColour = YourColour()
    @State private var aroundOpened = false
    /// Everybody who has been in the room since it was opened (AroundEveryone).
    @State private var aroundWere: Set<String> = []
    @State private var aroundRemoving: RosterMember?
    @Environment(\.aroundRoom) private var aroundRoom
    /// Asking one person about one clue, and being asked (design/solve/ASKING.md). Nil offers neither.
    @Environment(\.askRoom) private var askRoom
    /// The maker's pictures on the board, and Plain grid (Pictures/).
    @Environment(\.roomPictures) private var roomPictures
    /// What the puzzle ends with once it is solved (Ending/). The finish waits for it.
    @Environment(\.roomEnding) private var roomEnding
    @Environment(\.displayScale) private var displayScale
    /// Who has the clue bar's words (InPlace/ClueBarSays.swift).
    @State private var clueBar = DynamicClueBar()
    /// A clue's menu asked for by name (A5).
    @State private var askByName: AskMenuRequest?
    /// Asks that have come in and not been read yet, as `arrivedFlares` are.
    @State private var arrivedAsks: [AskedNotice] = []
    @Environment(\.scenePhase) private var scenePhase
    /// The chosen theme in the system's mode (ThemeEnvironment).
    @Environment(\.gridGround) private var systemGround
    /// iOS Increase Contrast: on, the board draws the outlined marks whatever the
    /// person's switch says (BoardMarkStyle.effective).
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast
    @Environment(\.accessibilityDifferentiateWithoutColor) private var differentiateWithoutColor
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// VoiceOver running: the room then publishes no keyboard frame (DeckClaim), so a
    /// finger exploring the screen finds the keys and nothing over them.
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOverRunning
    #if DEBUG
        /// Debug builds only: draw the line a Picture in Picture window's bottom edge should
        /// rest on (PictureInPictureRestLineSwitch; a link or a launch argument sets it).
        @AppStorage(PictureInPictureRestLineSwitch.key) private var showsRestLine = false
    #endif
    /// The system text size: the clue slot's type and height follow it, clamped at AX1
    /// (design/solve/ACCESSIBILITY.md, A1 to A3). A setting like the screen, never
    /// content, so a change re-lays the room once, as rotation would.
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    /// How a wide window arranges the room (Wide/). Nil is the phone's room.
    @Environment(\.wideArrangement) private var wide
    /// Whether the letter keys are on the screen, for a layout that can do without them (Keys/).
    /// Born knowing of a keyboard, so that a room never opens with letters and then drops them.
    @State private var letterKeys = LetterKeys(isKeyboardAttached: HardwareKeyboards.isAttached)
    /// The Pencil on the board (Pen/).
    @State private var pen: BoardPen
    /// The window the room is in has a layout of its own.
    @State private var isWide = false

    /// `model` lets a composition root own the selection; `chrome` likewise owns
    /// the room's overlay state (the demo room scripts both for screenshots).
    /// `puzzleTitle`/`puzzleAuthor`/`puzzleDate` are render params for the facts
    /// card: the wire types carry no puzzle metadata yet, so composition roots
    /// pass what they know (the wire hookup is a follow-on). `onBack` is the
    /// back button's way out, wired by the arrival flow when it exists;
    /// `onJoinIn` is the spectator's seat-change intent, wired to the real
    /// endpoint in I3; `onExit` is the kicked exit's way back to Rooms, wired
    /// when Rooms exists (I3).
    public init(
        store: GameStore,
        puzzle: GridPuzzle,
        clues: ClueBook = .empty,
        roomName: String = "",
        puzzleTitle: String? = nil,
        puzzleAuthor: String? = nil,
        puzzleDate: String? = nil,
        inviteCode: String? = nil,
        shareUrl: URL? = nil,
        model: SelectionModel? = nil,
        chrome: RoomChromeModel? = nil,
        avatarCache: AvatarImageCache? = nil,
        opening: Bool = false,
        barSettled: Bool = true,
        supportsRoomCheck: Bool = false,
        onBack: @escaping () -> Void = {},
        onJoinIn: @escaping () -> Void = {},
        onExit: @escaping () -> Void = {},
        onCopyShareLink: @escaping (_ url: URL) -> Void = { _ in },
        onShareInvite: @escaping (_ url: URL, _ message: String?) -> Void = { _, _ in },
        solvedShareLink: SolvedShareLink? = nil,
        onEndGame: @escaping () -> Void = {},
        onKick: @escaping (String) -> Void = { _ in },
        fetchAnalysis: (() async -> RoomAnalysis?)? = nil,
        endgame: EndgameSource? = nil,
        prepareShareCard: (@MainActor (GridGround) async -> Bool)? = nil,
        reactionSets: ReactionSetStore? = nil,
        swipeTuning: SwipeTuning = .standard,
        prefersOutlinedMarks: Bool = false,
        makesRoom: Bool = true,
        notice: RoomNoticeModel? = nil
    ) {
        self.prefersOutlinedMarks = prefersOutlinedMarks
        self.makesRoom = makesRoom
        self.notice = notice ?? RoomNoticeModel()
        self.store = store
        self.puzzle = puzzle
        self.clues = clues
        self.roomName = roomName
        self.puzzleTitle = puzzleTitle
        self.puzzleAuthor = puzzleAuthor
        self.puzzleDate = puzzleDate
        self.inviteCode = inviteCode
        self.shareUrl = shareUrl
        self.opening = opening
        self.barSettled = barSettled
        self.supportsRoomCheck = supportsRoomCheck
        self.onBack = onBack
        self.onJoinIn = onJoinIn
        self.onExit = onExit
        self.onCopyShareLink = onCopyShareLink
        self.onShareInvite = onShareInvite
        self.solvedShareLink = solvedShareLink
        self.onEndGame = onEndGame
        self.onKick = onKick
        self.fetchAnalysis = fetchAnalysis
        self.prepareShareCard = prepareShareCard
        self.endgame = endgame
        self.reactionSets = reactionSets
        self.swipeTuning = swipeTuning
        // The fan is born wearing the personal five (or the defaults); the onChange
        // below re-dresses it if the set changes while the room stands.
        _fan = State(
            initialValue: ReactionFanModel(
                emojis: reactionSets?.slots ?? ReactionPolicy.defaultSet))
        let selection = model ?? SelectionModel(store: store, puzzle: puzzle)
        _model = State(initialValue: selection)
        _pen = State(
            initialValue: BoardPen(room: .init(store), selection: selection, reader: { PencilReading.reader() }))
        _chrome = State(initialValue: chrome ?? RoomChromeModel())
        // A composition root that also drives the island snapshot passes the SAME cache it
        // hands `.solveActivity`, so the island writer reads the very images the room already
        // resolved (no second fetch). A lone caller passes nil and gets a fresh cache.
        _avatarCache = State(initialValue: avatarCache ?? AvatarImageCache())
    }

    /// The same room on a stepping back the caller holds, to press its faces from outside the bar.
    func around(_ model: AroundModel) -> SolveScreen {
        var room = self
        room._around = State(initialValue: model)
        return room
    }

    /// The ground, with its number ink lifted under Increase Contrast
    /// (design/solve/ACCESSIBILITY.md A5).
    private var ground: GridGround {
        systemGround.withIncreasedContrast(colorSchemeContrast == .increased)
    }

    public var body: some View {
        // The kicked exit replaces the room outright (EXPERIENCE.md: the room
        // exits with one honest sentence); there is no board left to browse.
        if chrome.kicked {
            KickedExit(ground: ground, onExit: onExit)
        } else {
            room
        }
    }

    /// The room: its layers and chrome (`roomBase`), then its observers in three small
    /// groups, so no one expression asks the type checker for the whole chain at once.
    private var room: some View {
        roomLifecycle(penObservers(askObservers(flareObservers(aroundObservers(roomObservers(roomBase))))))
    }

    private var roomBase: some View {
        // The weather is grace-gated (Track A-ios, PROTOCOL.md §7): the non-live
        // pair reads as live until it has held for RoomWeather
        // .reconnectOverlayGraceSeconds, so a routine Railway edge recycle
        // (reconnect-and-resync heals in ~200 ms) never flashes the overlay.
        // `chrome.presentedSync` is folded in observeRoomState; input is untouched.
        let weather = RoomWeather.from(sync: chrome.presentedSync)
        let members = rosterMembers
        let spectating = RosterList.selfIsSpectator(members, selfUserId: store.selfUserId)
        let status = roomStatus
        // The bar's item set freezes until the push settles (the mid-transition
        // paint finding, DESIGN.md §4): presence computes against `connecting`
        // until then, so nothing inserts into a bar the system will not
        // composite. The seeded players and share pills predate the freeze (they
        // are the birth shape, standing from the push's first frame); only the
        // timer and the unseeded cluster wait out the settle beat.
        let barSync: SyncState = barSettled ? store.sync : .connecting
        let isBare = finishedOpening.isBare

        // Home Row (design/solve/UX.md): ONE pure function of the screen, the room
        // container's safe area and the text size places every band and every key. The reader
        // respects the safe area so its insets are the container's own (the status
        // bar plus the system toolbar on top, the home indicator below), read in the
        // same layout pass as the first paint: the board's frame is final on frame
        // one and nothing a bar item reports can move it (DESIGN.md §2). The stack
        // inside then ignores the safe area so the room's space IS the screen's,
        // the layout's own coordinates.
        return GeometryReader { proxy in
            let insets = proxy.safeAreaInsets
            let window = WideWindow(
                screen: CGSize(
                    width: proxy.size.width + insets.leading + insets.trailing,
                    height: proxy.size.height + insets.top + insets.bottom),
                safeArea: SolveSafeArea(top: insets.top, bottom: insets.bottom),
                textSize: SlotTextSize(dynamicTypeSize), rows: puzzle.rows, cols: puzzle.cols,
                holds: .init(
                    surface: postGame, status: status, isWatching: spectating, areKeysShown: letterKeys.areShown))
            let layout =
                wide?.layout(in: window)
                ?? .make(screen: window.screen, safeArea: window.safeArea, textSize: window.textSize)
            // What the room asks of the system's input machinery (DeckClaim): first
            // responder for a hardware keyboard, and while the deck stands, the deck's
            // frame published as the keyboard's.
            let claimRoom = DeckClaimRoom(
                opening: opening || isBare, status: status, spectating: spectating,
                hasLetters: layout.hasLetters, sheetPresented: factsPresented,
                voiceOverRunning: voiceOverRunning)
            roomStack(
                layout: layout, window: window, weather: weather, spectating: spectating, status: status
            )
            .coordinateSpace(name: ChromeLayout.roomSpace)
            .ignoresSafeArea()
            // The room's one first responder. A hardware keyboard solves by the web's
            // vectored key map (HardwareKeyMap, design/solve/ACCESSIBILITY.md A8): seated,
            // board up, nothing modal on top. The same responder publishes the deck's
            // frame as the keyboard's, so Picture in Picture rests above the deck.
            .modifier(
                HardwareKeyboardHost(
                    claim: DeckClaim.resolve(claimRoom, height: layout.keyboardClaim.height),
                    isEnabled: claimRoom.takesKeys,
                    context: hardwareKeyContext,
                    perform: performHardwareKey))
            .modifier(LetterKeysFeed(isOn: wide != nil, tell: tellKeys))
        }
        // The deck claims the keyboard's frame and is already laid out in it: the room
        // never moves for a keyboard, and its safe area stays the container's own, so the
        // layout is the same function of the same numbers with the claim up or down.
        .ignoresSafeArea(.keyboard)
        // VoiceOver's magic tap (two-finger double tap) reads the current word, the
        // slot's value, from anywhere in the room (ACCESSIBILITY.md, the VoiceOver model).
        .modifier(MagicTapReads { slotAccessibility.value })
        // The room's top chrome as the system nav bar's items (the
        // toolbar-adoption ruling, DESIGN.md §4). Attached here so the content
        // binds to the navigation container; the composition root leaves the bar
        // visible, title-less, and the system back hidden. On 26 the RoomToolbar
        // carries the ToolbarSpacer split; below 26 (and the macOS test host) the
        // fallback carries the same pieces plainly (the §4 one-fallback rule).
        .modifier(
            RoomToolbarHost(
                inputs: RoomBarInputs(
                    ground: ground,
                    weather: weather,
                    reconnectRetryAt: chrome.reconnectRetryAt,
                    firstFillAt: store.firstFillAt,
                    // The clock freezes at either terminal instant: completion
                    // freezes it by design (ID-2), and an abandoned room is
                    // terminal and quiet (EXPERIENCE.md), so its clock stops at
                    // the abandonment rather than ticking over a dead board.
                    completedAt: store.completedAt ?? store.abandonedAt,
                    // Once solved, the pill reads the stats' active time (D29), as the facts
                    // sheet does, so the replay's end and the pill at rest agree.
                    headlineSeconds: store.stats?.headlineSolveSeconds,
                    // Paper's clock (EndgameRoomClock.swift): the replay's moment while it is
                    // away from the finished board, nil at rest and everywhere else.
                    replay: postGame.showsEndgame ? endgameReplay : nil,
                    members: members,
                    // No custom panel stands over the bar anymore (the facts
                    // card became a system sheet, which dims the room rather
                    // than burying a pill in our glass), so no pill is ever
                    // eclipsed: both stand for the sheet's life.
                    backHandedOff: false,
                    timeHandedOff: false,
                    // Each trailing piece gates per the seeded-birth rule (DESIGN.md
                    // §4 toolbar amendment, §12): the timer waits for the welcome on
                    // both paths (its clock needs the welcome), while the players and
                    // share pills stand from the push's first frame when the room was
                    // born with a seed (chrome.seeded), so a card-tap arrival keeps
                    // them standing across the withheld→ready swap and the goo plays
                    // on live data. Unseeded, all three wait for the welcome (the
                    // one-beat fallback). ClusterPresence is the one pure seam; share
                    // keeps `hasShare` on top for its payload gate.
                    showsTimer: ClusterPresence.showsTimer(sync: barSync),
                    showsPlayers: ClusterPresence.showsPlayers(
                        sync: barSync, seeded: chrome.seeded),
                    showsShare: ClusterPresence.showsShare(
                        sync: barSync, seeded: chrome.seeded),
                    hasShare: shareable != nil,
                    onBack: {
                        // A letter under way is read while the room is on its way out.
                        pen.finish()
                        onBack()
                    },
                    // The endgame's record takes the clue slot's space, so its room reaches
                    // the clue list from the bar (18.5.4); nil everywhere else.
                    onOpenClueList: EndgameClueList.standsInBar(postGame)
                        ? { clueListPresented = true } : nil,
                    wideOffer: canChangeLayout && barSettled ? wide?.offer : nil,
                    // The tap presents the facts sheet (2026-07-12), mid-solve
                    // only: openFacts gates the summon to `ongoing`, so a tap on
                    // a sealed terminal pill does nothing.
                    onTapTimePill: { openFacts() },
                    // The share surface ships as the native menu (owner ruling
                    // 2026-07-11): the code for the titled section, the link the
                    // QR and copy rows carry, and the app-target seams.
                    shareCode: shareable?.code,
                    shareUrlString: shareable?.url.absoluteString,
                    // Copy link, Share… and the QR all pass on the menu's one link
                    // (ShareMenuLink): a solved room's share link, not its invite.
                    onCopyShareLink: { passOnShareLink(onCopyShareLink) },
                    // A solved room's share describes the solve rather than inviting.
                    onShareInvite: { shareInvite() },
                    // The endgame room has no panel to carry the Share card, so the share
                    // menu leads with it (ROADMAP 18.5.4; ENDGAME.md section 9): the
                    // panel's act through the same model, with the room's ground.
                    shareCard: ShareMenuCard.make(
                        surface: postGame, model: shareCard, ground: ground,
                        prepare: prepareShareCard),
                    shareLink: shareMenuLink,
                    crewInvite: crewInviteHere,
                    status: status,
                    company: completionCompany,
                    selfUserId: store.selfUserId,
                    onJoinIn: onJoinIn,
                    onKick: onKick,
                    onGoTo: goTo,
                    onStepBack: aroundPress,
                    // No room surface reads a bar item's frame anymore: the melt
                    // and the board both stand on the layout (Home Row).
                    reportFrame: { _, _ in }))
        )
        .modifier(CrewInviteWatch(model: crewInvite, crews: crewFinish?.crews, room: crewInviteHere?.room))
        // The finish's titles ceremony holds the room: the bar's back, share and players stand
        // still until it has stepped away (ENDGAME-SURFACE.md 2.8 rule 21).
        .disabled(endgameCeremony)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        // The facts sheet (owner ruling 2026-07-12): the time pill's tap presents
        // it, the ShareQRSheet register. A mid-solve surface only, so openFacts
        // gates the summon to `ongoing` and a terminal transition dismisses it.
        .sheet(isPresented: $factsPresented) { factsSheet }
        // The clarity beat (DESIGN.md §4, §8): every standing surface reads the
        // flag through the environment; below iOS 26 the fallback stays inert.
        .environment(\.chromeClarified, completion.isClarityBeat)
        // The room's live pucks read the avatar cache here (the pill cluster); a
        // null or unresolved url just shows the initial (PROTOCOL.md §4).
        .environment(\.avatarImageCache, avatarCache)
    }

    /// The room's state observers: the relay, the haptics, the celebration, the analysis,
    /// the room's own transitions.
    private func roomObservers(_ content: some View) -> some View {
        let spectating = RosterList.selfIsSpectator(rosterMembers, selfUserId: store.selfUserId)
        return content
        .onChange(of: model.selection) { _, selection in
            relayCursor(selection, spectating: spectating)
            observeHaptics()
        }
        // The board's haptic moments (DESIGN.md §7): selection above and the
        // filled composite here feed one fold with whole current state, so the
        // observers can fire in either order or collapse into one
        // (SolveHapticFold derives whose hand moved from the delta).
        .onChange(of: filledCells) { _, _ in observeHaptics() }
        // The gate's one firing (INV-3) carries the §7 completion haptic. The
        // facts surface no longer auto-summons at completion (owner ruling
        // 2026-07-12: not at game end): the pill seals and stands as the record,
        // and the endgame takes the board once the bloom settles.
        .onChange(of: completion.celebrationFiredAt) { _, fired in
            guard fired != nil else { return }
            SolveHaptics.shared.play(.completion)
            finishSound.begin(
                puzzle, heardLive: store.finalCell != nil,
                finishedAt: store.completedAt.flatMap(AmbientClock.parse))
            // The finish wake rides the same one firing (INV-3): the store's finishing square
            // names the block; a finish learned by snapshot names none, and he stays asleep.
            finishWake.observeEdge(
                finalCell: store.finalCell, reduceMotion: reduceMotion, cols: puzzle.cols,
                blocks: puzzle.blocks)
            // With no analysis fetch wired (labs, previews), keep the old instant
            // bloom: last-writer colors. With a fetch, the bloom waits for the bundle
            // (observed on analysis.phase below), so the color is first-correct truth
            // (owner ruling 2026-07-13).
            // An ending may have played meanwhile, and the bundle come.
            if fetchAnalysis == nil || analysis.phase == .absent || analysis.bundle != nil {
                completion.startMosaic(reduceMotion: reduceMotion)
            }
        }
        // The bloom paints first-correct owners, so it waits for the fetch (owner
        // ruling 2026-07-13). Only the LIVE completion edge blooms (the gate fired,
        // celebrationFiredAt set): a ready bundle blooms in first-correct color; an
        // absent bundle falls back to the last-writer bloom. A reconnect into a
        // completed room never blooms (the celebration is a live-edge moment,
        // INV-3), but the terminal board WEARS the settled field once the bundle
        // lands (standMosaic): the record
        // stands on every visit, it does not exist only inside the one bloom (the
        // flash-then-disappear fix's revisit half). An absent bundle stands nothing:
        // the wash is first-correct truth, and without the bundle there is none.
        .onChange(of: analysis.phase) { _, phase in
            if completion.celebrationFiredAt != nil {
                switch phase {
                case .ready, .absent:
                    completion.startMosaic(reduceMotion: reduceMotion)
                case .idle, .loading:
                    break
                }
            } else if roomStatus == .completed, !finishWaits, case .ready = phase {
                completion.standMosaic()
            }
        }
        // The celebration derives from store TRANSITIONS, observed here and
        // seeded once on appear, never from render (INV-3; the gate is the
        // exactly-once fold). Both observers feed the same gate because either
        // fact can move alone; the gate is idempotent on repeats.
        .onChange(of: store.status) { _, _ in observeRoomState() }
        .onChange(of: finishWaits) { _, waits in if !waits { observeRoomState() } }
        .onChange(of: store.sync) { _, _ in observeRoomState() }
        .finishSound(
            finishSound, isSolving: roomStatus == .ongoing,
            openSquares: puzzle.playableCellCount - store.filledCount,
            finishedAt: store.completedAt.flatMap(AmbientClock.parse))
    }

    /// The flare's surroundings and its clock (design/solve/FLARE.md F2, F16): the clue list
    /// or the facts sheet over the board, or the app leaving the screen, ends a flare here;
    /// the call key leaving ends a hold mid-way.
    private func flareObservers(_ content: some View) -> some View {
        content
        .onChange(of: chrome.isBrowserOpen) { _, open in if open { dismissFlare() } }
        .onChange(of: factsPresented) { _, presented in if presented { dismissFlare() } }
        .onChange(of: scenePhase) { _, phase in
            sceneAway = phase == .background
            if sceneAway {
                dismissFlare()
                askRoom?.sendDismissed()
            }
        }
        .onChange(of: reduceMotion) { _, quiet in flareQuiet = quiet }
        .onChange(of: callFace == nil) { _, gone in if gone { cancelCall() } }
        .onChange(of: arrivedFlares) { _, arrived in
            guard !arrived.isEmpty else { return }
            arrivedFlares = []
            arrived.forEach(receiveFlare)
        }
        // The flare's clock: the room wakes at each edge the book, the duck and the key name.
        .task(id: flareClockKey) { await runFlareClock() }
    }

    /// The scripted intents (evidence only), the vote mirror, and the room's appearing and
    /// leaving.
    private func roomLifecycle(_ content: some View) -> some View {
        content
        // The scripted fan (evidence only): each step is the call the key's gesture
        // makes, under the same animation.
        .onChange(of: chrome.reactionFanRequest) { _, _ in
            applyScriptedFanStep(chrome.reactionFanStep)
        }
        // A scripted endgame intent (evidence only), run as the matching touch would.
        // A scripted room intent (evidence only): the bar's clue list, or the Share… row.
        .onChange(of: chrome.roomScriptRequest) { _, _ in
            switch chrome.roomScriptAction {
            case .clueList?: if EndgameClueList.standsInBar(postGame) { clueListPresented = true }
            case .share?: shareInvite()
            case .flareGo?, .flareBack?: performFlareLine()
            case .flareDismiss?: dismissFlare()
            case .verb(let verb)?: pressVerb(verb)
            case .square(let cell)?: placeCursor(cell)
            case nil: break
            }
        }
        .onChange(of: finishWatch, initial: true) { standAtFinish() }
        .onChange(of: chrome.endgameScriptRequest) { _, _ in
            guard let action = chrome.endgameScriptAction else { return }
            endgameCommand = EndgameCommand(id: (endgameCommand?.id ?? 0) + 1, action: action)
        }
        .onChange(of: store.checkVote) { _, vote in
            standAtVote()
            // The last vote is kept: its close is read against it.
            if let vote { voteMirror = vote }
        }
        .onChange(of: store.welcomes) {
            standAtVote()
            voteKeys.reconnected()
        }
        .onChange(of: store.lastRejection) { _, no in
            if let no { voteKeys.refused(no.code, commandId: no.commandId) }
        }
        .onAppear {
            finishOffer?.hasLeft = false
            observeRoomState()
            // Seed the close-state mirror: a rejoin mid-vote heals `checkVote` from the
            // snapshot before this view observes any change, and without the seed the
            // eventual close would find no pre-close vote to resolve against.
            voteMirror = store.checkVote
            voteKeys.cast = { [store] in store.castCheckVote(voteSeq: $0, approve: $1, commandId: $2) }
            standAtVote()
            // Seed the haptic fold (the first observation never buzzes) and
            // keep the generators warm (the KeyHaptics discipline).
            observeHaptics()
            SolveHaptics.shared.prepare()
            wireReactionSink()
            flareQuiet = reduceMotion
            sceneAway = scenePhase == .background
            wireFlareSink()
            // The room's check landing and the three vote beats (PROTOCOL.md §6, §10; D32):
            // the card, the haptics, and the reveal. Fired only for live sequenced events.
            wireCheckVoteBeats()
            wireMilestones()
        }
        // The sink closes over the grid it validates against, so the live room's
        // retarget from the 1x1 stand-in must re-wire it (the stand-in would drop
        // every reaction as out of range forever). The milestone glance reads the grid too.
        .onChange(of: puzzle) { _, _ in
            wireReactionSink()
            wireMilestones()
        }
        // The personal set changed while the room stands (a Settings edit, or /me
        // landing after the push): re-dress the fan with the new five (D25). The
        // rebuild closes an open fan, which is the safe reading of a set change
        // mid-gesture; receive-side rendering is untouched (receive-any, §9).
        .onChange(of: reactionSets?.slots) { _, slots in
            guard let slots, fan.emojis != slots else { return }
            fan = ReactionFanModel(emojis: slots)
        }
        .onDisappear {
            finishOffer?.hasLeft = true
            callHold?.cancel()
            relayTrailing?.cancel()
            relay.trailingCancelled()
            // Cancel the pending reconnect-grace wake (Track A-ios): no timer
            // outlives the room.
            chrome.cancelReconnectGrace()
        }
    }

    // MARK: - The room, placed by the layout

    /// The room's layers in screen space, every frame read off the layout (Home Row,
    /// design/solve/UX.md): the board in its band, the deck (or the deck-less state's
    /// words) in the deck's frame, the reaction key in its verb-row frame in every
    /// state, the clue slot's glass at its constant frame, a check vote's two keys over the letters.
    private func roomStack(
        layout: SolveLayout, window: WideWindow, weather: RoomWeather, spectating: Bool, status: RoomStatus
    ) -> some View {
        ZStack {
            // The base layer: the board. Transient panels yield to intent (DESIGN.md
            // §4): every touch here dismisses an open panel or a standing fan AND
            // lands (simultaneous, so grid taps keep firing).
            ZStack {
                Color.clear
                if !opening {
                    // The board's arrival is a fade IN PLACE: its frame is layout
                    // truth from frame one (the constant-built inset, DESIGN.md §2)
                    // and must not move on any data beat, so the grid may only gain
                    // presence, never position.
                    let occlusion = layout.gridOcclusion(
                        rows: puzzle.rows, cols: puzzle.cols, in: boardDrawing(layout))
                    BoardStand(place: boardDrawing(layout), top: occlusion.top) { top in
                        boardView(
                            occlusion: GridOcclusion(
                                top: top, bottom: occlusion.bottom, largestSquare: occlusion.largestSquare),
                            weather: weather,
                            isUpInTheBar: layout.places.map { $0.board.minY < layout.safeArea.top } ?? false)
                    }
                        .transition(.opacity)
                        // The endgame's stage covers this board (the rule that moves the stickers onto it):
                        // one board for a screen reader, not two.
                        .accessibilityHidden(stickersOnStage)
                    if keepsTheSlot, layout.drawsUnderClueBar {
                        BoardFoot(
                            layout: layout, ground: ground,
                            isPictured: roomPictures?.isDrawn(in: status) == true)
                    }
                }
            }
            .simultaneousGesture(
                TapGesture().onEnded {
                    dismissTransients()
                    actInRoom()
                })

            if let wide, let places = layout.places, !opening, keepsTheSlot {
                // It does not move with the board: words set again at every width on the way cannot be read. What
                // was there goes, and then what is there comes.
                wide.beside(besideBoard(layout: layout, window: window, places: places))
                    .id(BesideKey(hasLetters: layout.hasLetters, layout: wide.offer?.chosen))
                    .transition(
                        .asymmetric(
                            insertion: .opacity.animation(.easeOut(duration: 0.2).delay(0.1)),
                            removal: .opacity.animation(.easeOut(duration: 0.1))))
            }

            // The instrument (17.1b): the letter rows (or a deck-less state's words)
            // and the verb row with the reaction key, ONE object. It rises on the
            // settle beat the way the system keyboard does, from just below the
            // screen's bottom edge, the reaction key with it; Reduce Motion fades it in
            // place. Inside it, a terminal status retires the deck on the quiet
            // crossfade while the reaction key stands (nothing reflows: the board keeps
            // its solving frame, Home Row superseding the 2026-07-10 reshape).
            if !opening && keepsTheSlot {
                instrument(layout: layout, status: status, spectating: spectating)
                    .accessibilitySortPriority(layout.places == nil ? 0 : BesideReading.keys)
                    .modifier(LettersAway(turn: keyTurn))
                    .modifier(instrumentUnderList(layout: layout))
                    .transition(
                        reduceMotion
                            ? .opacity : .offset(y: layout.deckRise))
            }

            // The completion confetti (owner ask 2026-07-11): a restrained
            // roster-colored drift riding the celebration's instant, between
            // paper and glass (§1: people between) so the chrome above stays
            // legible. The model owns its clock: never set under Reduce Motion,
            // nilled when the drift ends, so this layer simply unmounts.
            if let confettiStart = completion.confettiStartedAt {
                ConfettiOverlay(field: confettiField, startedAt: confettiStart)
            }

            // The clue slot and the browser, one glass surface (SP-i1's melt). Its
            // rest is the layout's constant slot, so it is born with the board on
            // the settle beat, never one frame behind a reported frame.
            if !opening && postGame.showsEndgame {
                // The reaction key lives in the endgame's own glass (EndgameReactions.swift).
                endgameLayer(layout: layout)
                    .environment(\.writtenHands, store.finishedHands(puzzle))
                // Stickers ride over the stage while it covers the board (18.5.4).
                if stickersOnStage {
                    endgameStickers(layout: layout)
                }
            }

            if !opening && keepsTheSlot, layout.hasClueBar {
                clueChrome(layout: layout, status: status)
                    .transition(.opacity)
                    // VoiceOver reaches the slot, the hub, before the board
                    // (ACCESSIBILITY.md, the VoiceOver model).
                    .accessibilitySortPriority(1)
            }

            if !opening, let person = aroundPicked, flareLine == nil, !isBarSaying {
                aroundLine(person, layout: layout)
                    .accessibilitySortPriority(0.5)
            }

            // Someone called the room (FLARE.md F11): the line in the slot's frame, outside
            // the board and the keys, moving nothing. VoiceOver reaches it right after the
            // slot (F18).
            if !opening && keepsTheSlot, let line = flareWhole, !isBarSaying {
                flareLineView(line, layout: layout)
                    .accessibilitySortPriority(0.5)
            }

            askLayer(layout: layout)

            if !opening, postGame.showsEndgame, let roomEnding {
                RoomEndingLayer(
                    ending: roomEnding, puzzle: puzzle, letters: finishedLetters, ground: ground,
                    pictures: roomPictures, layout: layout, isAtRest: endgameRests)
            }

            if !opening && keepsTheSlot { clueBarSays(layout: layout) }

            // The check vote (PROTOCOL.md §10, D32): two keys where the letters are, or a small pair in the clue bar.
            // Nothing for a solo electorate.
            if !opening && keepsTheSlot { checkVoteLayer(layout: layout) }

            #if DEBUG
                // The rest line (evidence only): where a floating video's bottom edge
                // should land while the deck stands.
                if showsRestLine, !opening, status == .ongoing, !spectating {
                    PictureInPictureRestLineView(layout: layout)
                }
            #endif

            // No tap-away catchers anywhere (DESIGN.md §4: transient panels
            // yield to intent). The roster, the share menu and the facts sheet are
            // system presentations, so the system owns their stage, dismissal and
            // stacking; nothing custom stands here for them.
        }
        .onChange(of: aroundKey(layout), initial: true) { _, key in measureAround(key) }
        .onChange(of: opening) { measureAround(aroundKey(layout)) }
        .animation(.easeOut(duration: 0.16), value: aroundPicked?.userId)
        // The endgame room's clue list (18.5.4), resting in the record's space.
        .sheet(isPresented: $clueListPresented) { endgameClueList(layout: layout) }
        .sheet(isPresented: Binding(get: { finishOffer?.isMaking == true }, set: { finishOffer?.isMaking = $0 })) {
            if let finishOffer, let room = finishedRoom {
                MakeCrewForm(finishOffer.form(at: room)) { crewFinish?.made($0, finishOffer) }
            }
        }
        .confirmationDialog(
            finishOffer?.question?.title ?? "",
            isPresented: Binding(
                get: { finishOffer?.question != nil }, set: { if !$0 { finishOffer?.question = nil } }),
            titleVisibility: .visible, presenting: finishOffer?.question
        ) { question in
            Button(question.yes, role: .destructive) {
                if let finishOffer, let room = finishedRoom { Task { await finishOffer.confirm(at: room) } }
            }
        } message: { question in
            Text(verbatim: question.body)
        }
        // The withheld birth's settle beat (the one-host arrival) rides one spring for
        // the whole room: the grid and the clue slot fade in place, the instrument
        // rises. Scoped to the stack, not a layer, so nothing on the beat pops in
        // unanimated (the reaction key and the clue slot used to). Under Reduce Motion
        // every transition on the beat is an opacity, so the room cross-fades in
        // place and nothing travels (DESIGN.md §7).
        .animation(.crossyChrome, value: opening)
        .animation(.crossyChrome, value: finishedOpening.isBare)
        // The letters' room is taken, and given back, in one move, and so is the room of another layout.
        .animation(reduceMotion ? nil : .crossyChrome, value: layout.hasLetters)
        .animation(reduceMotion || layout.places == nil ? nil : .crossyChrome, value: wide?.offer?.chosen)
        .onChange(of: layout.places != nil, initial: true) { _, has in isWide = has }
        // A clue list left open over the keys goes with the bar it hangs from.
        .onChange(of: layout.hasClueBar) { _, has in
            if !has { chrome.pourBackMeltUnlessDragging(animated: false) }
        }
        .frame(width: layout.screen.width, height: layout.screen.height)
    }

    // MARK: - A wide window (Wide/, Keys/)

    /// What is beside the board is the same view until one of these changes.
    private struct BesideKey: Hashable {
        let hasLetters: Bool
        let layout: String?
    }

    private func besideBoard(layout: SolveLayout, window: WideWindow, places: WidePlaces) -> BesideBoard {
        let selection = model.selection
        let filled = filledCells
        let referenced = referencedIds
        let rows = { (all: [ClueEntry]) in
            ClueBrowserList.rows(all, selection: selection, filled: filled, referenced: referenced)
        }
        return BesideBoard(
            space: BesideSpace(
                window: window, places: places, board: layout.restingBoard(rows: puzzle.rows, cols: puzzle.cols),
                type: layout.slotType, ground: ground),
            clue: ClueHere(
                yours: clues.current(for: selection),
                crossing: clues.clue(at: selection.cell, isAcross: !selection.isAcross),
                cell: selection.cell, isAcross: selection.isAcross, isCovered: isClueCovered,
                end: barEnd(layout: layout), slot: slotAccessibility,
                turn: { actBeside { act(.toggleDirection) } }),
            lists: ClueLists(
                across: rows(clues.across), down: rows(clues.down),
                people: ClueLists.people(rosterMembers, me: store.selfUserId, clues: clues),
                marks: askMarks(filled: filled), asking: clueAsking,
                jump: { clue in
                    actBeside { model.jump(to: ClueBrowserList.rowTapTarget(clue, filled: filledCells)) }
                }))
    }

    /// A press beside the board is intent, as one on it is (DESIGN.md §4).
    private func actBeside(_ act: () -> Void) {
        dismissTransients()
        around.close()
        actInRoom()
        act()
    }

    private func tellKeys(_ event: LetterKeys.Event) {
        let next = letterKeys.after(event)
        if next != letterKeys { letterKeys = next }
    }

    // MARK: - The Pencil (Pen/)

    /// It writes in a wide window, on an iPad that reads, for somebody who may type.
    private var penWrites: Bool {
        isWide && PencilReading.isHere && !opening && keepsTheSlot && pen.room.mayWrite()
    }

    private var penOnBoard: PenOnBoard {
        PenOnBoard(pen: pen, writes: penWrites, comeBack: { around.close() }) { cell in
            dismissTransients()
            actInRoom()
            model.tap(cell: cell)
            tellKeys(.fingerOnBoard)
        }
    }

    private func penObservers(_ content: some View) -> some View {
        content
            .onAppear {
                pen.onDown = {
                    dismissTransients()
                    around.close()
                    actInRoom()
                }
                // Not under the pen: the board takes the keys' room, and is another size.
                pen.onRest = { tellKeys(.penWrites) }
            }
            .onDisappear { pen.finish() }
            .onChange(of: store.status) { _, status in if status != .ongoing { pen.stop() } }
            .onChange(of: store.sync) { _, sync in if sync == .live, scenePhase == .active { pen.returns() } }
            .onChange(of: isWide) { _, isWide in
                pen.finish()
                if !isWide { pen.putAway() }
            }
            .onChange(of: scenePhase) { _, phase in
                switch phase {
                case .active: pen.returns()
                case .background: pen.leaves()
                default: pen.finish()
                }
            }
            .onChange(of: chrome.penRequest) { _, _ in pen.rehearse(chrome.penScript) }
    }

    /// The window has a layout, and the room is not yet its story, which is the same in both.
    private var canChangeLayout: Bool { isWide && !postGame.showsEndgame }

    /// Somebody's line, or the room's, has the clue's place.
    private var isClueCovered: Bool {
        flareWhole != nil || aroundPicked != nil || askLineShowing != nil || isBarSaying
    }

    private func clueChrome(layout: SolveLayout, status: RoomStatus) -> some View {
        let filledCells = filledCells
        return ClueChrome(
            ground: ground,
            morph: meltMorph(layout: layout),
            current: clues.current(for: model.selection),
            acrossRows: ClueBrowserList.rows(
                clues.across, selection: model.selection, filled: filledCells,
                referenced: referencedIds),
            downRows: ClueBrowserList.rows(
                clues.down, selection: model.selection, filled: filledCells,
                referenced: referencedIds),
            glintMarks: glintMarks,
            chrome: chrome,
            onDismissTransients: dismissTransients,
            // A row lands where the next and previous keys would (17.4): the word's
            // first empty cell, its first cell when full.
            onJump: {
                around.close()
                actInRoom()
                model.jump(to: ClueBrowserList.rowTapTarget($0, filled: filledCells))
            },
            deviceClass: layout.deviceClass,
            slotType: layout.slotType,
            labelColumn: clueLabelColumn(layout.slotType),
            slotAccessibility: slotAccessibility,
            yieldsToLine: isClueCovered,
            marks: askMarks(filled: filledCells),
            asking: clueAsking,
            onDismissAsk: { askRoom?.dismiss($0.ref) },
            askReserve: barEnd(layout: layout))
    }

    private func tileReserve(layout: SolveLayout) -> CGFloat { barTile(layout: layout)?.reserve ?? 0 }

    /// Everything small at the clue's end, which its words keep clear of.
    private func barEnd(layout: SolveLayout) -> CGFloat { tileReserve(layout: layout) + clueBar.tile + clueBar.pair }

    /// The clue bar has a message in it and not the clue. As the heading of the clue list it has the clue.
    private var isBarSaying: Bool { clueBar.isSaying && !isClueListOpen }

    /// The clue bar, short of a vote's small pair of keys at its end.
    private func lineSlot(_ layout: SolveLayout) -> CGRect {
        var slot = layout.clueSlot
        slot.size.width -= clueBar.pair
        return slot
    }

    private var isClueListOpen: Bool { chrome.isBrowserOpen || chrome.meltProgress > 0 }

    /// What the room has to say, in the bar (InPlace/ClueBarSays.swift). Somebody's line that arrives there, and one
    /// the person asks for, has the words before it.
    private func clueBarSays(layout: SolveLayout) -> some View {
        let isOther = flareWhole != nil || aroundPicked != nil
        return ClueBarSays(
            places: notice.places, gameId: notice.gameId, bar: clueBar, slot: lineSlot(layout),
            slotType: layout.slotType, end: barTile(layout: layout).map { $0.width + BarTile.gap } ?? 0,
            isAside: isClueListOpen || clueBar.tile > 0 && isOther,
            onAsk: { person, clue in if let askRoom { Task { await askRoom.ask(person, about: clue) } } },
            onGoOn: goOnFromMessage
        )
        // Read right after the clue.
        .accessibilitySortPriority(0.5)
        .onChange(of: isOther) { _, isOther in if isOther { goOnFromMessage() } }
        .onAppear { notice.hasBar = true }
        .onDisappear { notice.hasBar = false }
    }

    /// The person went on with the puzzle, and has the clue.
    private func goOnFromMessage() {
        guard let now = notice.places.heading(inRoom: notice.gameId), clueBar.goOn(from: now.said) else { return }
        notice.places.finish(now.place)
    }

    /// The clue slot as VoiceOver's hub (SlotAccessibility): the word as the value, the
    /// verb keys' steps as its adjust, and its custom actions. Strings from ClueSpeech.
    private var slotAccessibility: SlotAccessibility {
        let selection = model.selection
        let composes = canComposeRebus
        let value: String
        if let rebus = model.rebus {
            value = ClueSpeech.rebusValue(buffer: rebus.letters)
        } else if let entry = clues.current(for: selection) {
            value = ClueSpeech.slotValue(
                entry: entry, value: { store.renderValue($0) }, cursorCell: selection.cell)
        } else {
            value = ClueSpeech.noWord
        }
        return SlotAccessibility(
            value: value, isAcross: selection.isAcross,
            onNext: { act(.nextWord) },
            onPrevious: { act(.previousWord) },
            onSwitchDirection: { act(.toggleDirection) },
            onRebus: { if composes { model.press(.rebus) } })
    }

    // MARK: - The rebus entry (design/solve/REBUS.md)

    /// Whether this seat may compose a rebus: a host or solver in an ongoing room (R4).
    private var canComposeRebus: Bool {
        roomStatus == .ongoing
            && !RosterList.selfIsSpectator(rosterMembers, selfUserId: store.selfUserId)
    }

    /// The room's open surfaces and the seat's right to compose, for the hardware keys.
    private var hardwareKeyContext: HardwareKeyContext {
        HardwareKeyContext(
            rebusOpen: model.isRebusActive, fanOpen: fan.isOpen,
            clueListOpen: chrome.isBrowserOpen, canCompose: canComposeRebus, canChangeLayout: canChangeLayout)
    }

    /// The lens's input while an entry is open (R6 to R9, R25).
    private var rebusLens: RebusLensInput? {
        guard let entry = model.rebus else { return nil }
        return RebusLensInput(
            entry: entry, pencil: model.isPencilOn, hint: RebusHint.shows(),
            refusals: model.rebusRefusals,
            onKeep: { model.keepRebus() },
            onDone: { model.commitRebus() })
    }

    /// The slot's run-in label column, fixed for the puzzle's life at one text size
    /// (the widest tag this puzzle can show), so the clue's first glyph never moves.
    private func clueLabelColumn(_ slotType: SlotTypeScale) -> CGFloat {
        let maxNumber = (clues.across + clues.down).map(\.number).max() ?? 1
        return ClueSlotMeasure.labelColumn(maxClueNumber: maxNumber, scale: slotType)
    }

    // MARK: - The board

    /// Where the board is drawn: on under the clue slot to the keys while the slot stands, and
    /// to its band's floor on a finished board, whose story has the space below. Its window is
    /// the band's either way, so the camera never moves with it.
    private func boardDrawing(_ layout: SolveLayout) -> CGRect {
        keepsTheSlot ? layout.boardDrawing : layout.gridViewport
    }

    /// The board in its band (Home Row). Its standing occlusion leaves exactly the layout's
    /// board frame as the window, so a fitting board lands on that frame, and a panned one is
    /// drawn on under the transparent toolbar and under the clue slot (L4). The slot covers
    /// only what a pan has put out of the window, so the old keep-clear rescue is the standing
    /// window itself.
    private func boardView(occlusion: GridOcclusion, weather: RoomWeather, isUpInTheBar: Bool) -> some View {
        let lens: RebusLensInput? = rebusLens
        let effects = RebusRoomEffects(model: model, canCompose: canComposeRebus)
        return CrossyGridView(
            store: store, puzzle: puzzle, ground: ground,
            selection: model.selection,
            // The cells the current clue names get a faint tint relative to the
            // selection: the same referencedIds that light the browser rows, mapped
            // to their cells, so board and browser never disagree on what the
            // current clue names.
            crossReference: clues.cells(of: referencedIds),
            // While the endgame's stage covers the board, the stickers ride over the stage
            // instead (endgameStickers), never drawn twice.
            reactions: stickersOnStage ? nil : reactions,
            finishWake: finishWake,
            mosaicStartedAt: completion.mosaicStartedAt,
            // The bloom's colors are first-correct owners once GET /analysis
            // lands (owner ruling 2026-07-13); nil until then, where the grid
            // falls back to the event log's last writer (the absent fallback).
            mosaicOwners: analysis.bundle?.owners,
            mosaicPlain: bloomPlain,
            // Once the envelope lands the wash STANDS and the grid's timeline
            // pauses (the flash-then-disappear fix: the settle returns the
            // letters to ink, never the board to plain).
            mosaicSettled: completion.mosaicSettled,
            // The check mark wash (Wave 15.5, U6): a passing check reveals its coats
            // in ascending cell order from this instant. Nil except during the reveal
            // (and always nil under Reduce Motion), where the coats draw instantly.
            checkWashStartedAt: checkWashStartedAt,
            // Built from the layout alone (DESIGN.md §2, the constant-built inset):
            // never a reported frame, never the clue.
            occlusion: occlusion,
            keepClear: occlusion,
            // The person's swipe-sensitivity preference (root DESIGN.md §5),
            // threaded live from Settings so the next swipe honors a change.
            swipeTuning: swipeTuning,
            // Tint by default, outlined on the person's switch or under Increase
            // Contrast or Differentiate Without Colour (owner ruling 2026-12-05;
            // ACCESSIBILITY.md A10), resolved here as plain data.
            markStyle: BoardMarkStyle.effective(
                prefersOutlined: prefersOutlinedMarks,
                systemIncreasedContrast: colorSchemeContrast == .increased,
                systemDifferentiatesWithoutColor: differentiateWithoutColor),
            // Pencil mode (D33): the current cell's graphite underline.
            pencilOn: model.isPencilOn,
            // Someone called the room (FLARE.md F8, F9): the marks, and the board stepping
            // back around them. The viewer's own square keeps its look.
            flare: flareBoard,
            duck: duck,
            stickerDim: stickerDim,
            makesRoom: makesRoom,
            // The rebus entry (design/solve/REBUS.md): the lens beside its square.
            rebusLens: lens,
            // A swipe never becomes a tap, so the yield law needs
            // its own hook here (DESIGN.md §4): panels pour back,
            // the swipe still navigates.
            onSwipe: { intent in
                dismissTransients()
                actInRoom()
                act(intent)
            },
            onPlaceCursor: placeCursor
        )
        .holding(boardHold)
        .written(by: penOnBoard)
        .upInTheBar(isUpInTheBar)
        // The stage comes up over this board by a fade, so a room opened finished keeps it bare under there:
        // its letters in ink would show through before their colours.
        .bare(finishedOpening.isBare || (stickersOnStage && !completion.sawSolve))
        // A finished board is the endgame's, which steps back itself.
        .around(!postGame.showsEndgame && (aroundOffered || around.isShown) ? aroundBoard : nil)
        .finishWaits(finishWaits)
        // What was drawn on the board stays until the finish takes it.
        .pictured(roomPictures, on: ground, status: finishWaits ? .ongoing : roomStatus)
        .overlay {
            // Reconnecting dims the room (DESIGN.md §8): a paper wash,
            // never a modal, never a spinner. Input stays live; the
            // store holds it gracefully (PROTOCOL.md §8).
            if weather.boardDimmed || finishedOpening.isBare {
                Color(rgb: ground.tokens.canvas)
                    .opacity(RoomWeather.boardDimOpacity)
                    .allowsHitTesting(false)
            }
        }
        .animation(.crossyChrome, value: weather.boardDimmed)
        .allowsHitTesting(!finishedOpening.isBare)
        // The entry's speech, haptics, first-time line and room rules (RebusRoomEffects).
        .modifier(effects)
    }

    /// A step or a turn on the board, which is somebody back at it.
    private func act(_ intent: SwipeIntent) {
        around.close()
        model.swipe(intent)
    }

    // MARK: - The endgame (ROADMAP 18.5; every completed room's since 18.5.6)

    /// What this room shows past solving: the endgame, or the finished board where none is
    /// wired (the opted-out device, the labs).
    private var postGame: PostGameSurface {
        PostGameSurface.choose(status: roomStatus, endgameOn: endgame != nil)
    }

    /// The room as it was opened, while its answers come (FinishedOpening).
    private var finishedOpening: FinishedOpening {
        FinishedOpening(
            status: roomStatus, sync: store.sync, sawSolve: completion.sawSolve,
            endingUnsaid: chrome.endingUnsaid, surface: postGame, data: endgameData,
            analysisIsComing: fetchAnalysis != nil && (analysis.phase == .idle || analysis.phase == .loading),
            firstAnswerSaidWho: FinishedOpening.saysWho(store.participants, me: me))
    }

    /// Whose phone this is: the welcome's word, or the account's before it.
    private var me: String? { store.selfUserId ?? chrome.me }

    /// The clue slot and the keys' row, in a room known to have them.
    private var keepsTheSlot: Bool { postGame.keepsTheSlot && !finishedOpening.isBare }

    /// Both reads, once, when a completed room shows the endgame. They go out with the first word that the
    /// room is over, which may be before its socket's; a welcome that says otherwise puts them back.
    private func loadEndgame() {
        guard postGame.showsEndgame else {
            endgameReads?.cancel()
            endgameReads = nil
            endgameData = .loading
            return
        }
        guard let endgame, endgameReads == nil else { return }
        endgameReads = Task { @MainActor in
            let load = await endgame.loadTitled()
            guard !Task.isCancelled else { return }
            endgameTitles = load.titles
            endgamePersonalities = load.personalities
            endgameData = load.data
        }
    }

    /// The endgame over the room: the stage in the board's own frame, the record in the space
    /// the keyboard left. It holds back while a live finish blooms on the uncovered board, and
    /// takes the board once the bloom has settled (ENDGAME.md section 3).
    private func endgameLayer(layout: SolveLayout) -> some View {
        EndgameSurface(
            data: finishedOpening.boardWaits ? .loading : finishedOpening.drawn, puzzle: puzzle,
            words: (clues.across + clues.down).map {
                EndgameWord(
                    clue: EndgameClue(number: $0.number, direction: $0.isAcross ? .across : .down),
                    cells: $0.cells, text: $0.text)
            },
            members: EndgameMember.roster(store.participants),
            letters: finishedLetters, ground: ground, viewport: layout.gridViewport,
            occlusion: layout.gridOcclusion(rows: puzzle.rows, cols: puzzle.cols),
            bay: EndgameSurface.bay(in: layout),
            page: EndgameSurface.page(in: layout),
            takesBoard: endgameTakesBoard,
            command: endgameCommand,
            // The room's one fan, so its dismissal seam and a change of the five
            // still close it. A reaction lands where the endgame's target rule says, since the
            // endgame shows no cursor; the cursor is its last resort.
            reactions: EndgameReactionKey(
                fan: $fan, cursor: model.selection.cell,
                send: { emoji, cell in fireReaction(emoji, cell: cell) }),
            // Watch replay's arrival: the replay plays from the top, once.
            takeOpening: { chrome.takeOpening() },
            // The titles reveal: after a live finish it meets the TV's, from the finish this phone
            // heard land or, caught up by a reconnect, the server's; a room opened afterwards
            // plays none by itself.
            titles: endgameTitles,
            liveFinishAt: EndgameTitlesReveal.finishClock(
                firedAt: completion.celebrationFiredAt.map { roomEnding?.titlesCount(from: $0) ?? $0 }, heardLive: store.finalCell != nil,
                completedAt: store.completedAt),
            // A later joiner's finished board wears its solvers' colours, as the share card does.
            owners: analysis.bundle?.owners,
            personalities: endgamePersonalities, me: me,
            finishedAt: store.completedAt.flatMap(AmbientClock.parse), next: finishRows,
            around: aroundOffered || around.isShown ? aroundBoard : nil)
        // What the endgame reports up: the word open in Story (the clue list opens on it) and the
        // replay's moment (the time pill shows it). Both go back to nil with the endgame.
        .onPreferenceChange(EndgameOpenWordKey.self) { word in
            Task { @MainActor in endgameOpenWord = word }
        }
        .onPreferenceChange(EndgameReplayClockKey.self) { replay in
            Task { @MainActor in endgameReplay.now = replay }
        }
        .onPreferenceChange(EndgamePageStateKey.self) { page in
            Task { @MainActor in chrome.endgamePage = page }
        }
        .onPreferenceChange(EndgameBoardAtRestKey.self) { rests in
            Task { @MainActor in endgameRests = rests }
        }
        .onPreferenceChange(EndgameTitlesCreditsKey.self) { credits in
            Task { @MainActor in endgameTitlesAtRest = credits }
        }
        .onPreferenceChange(RoomCeremonyHoldKey.self) { held in
            Task { @MainActor in endgameCeremony = held }
        }
        .onPreferenceChange(EndgameKilnReleasedKey.self) { released in
            Task { @MainActor in endgameKilnReleased = released }
        }
        // The standing fan's idle life (~3 s), as the verb row's key keeps it.
        .task(id: fan.openedAt) {
            guard fan.openedAt != nil else { return }
            try? await Task.sleep(for: .seconds(ReactionFanModel.tapOpenIdleSeconds))
            guard !Task.isCancelled else { return }
            withAnimation(reduceMotion ? nil : .crossyChrome) {
                fan.idleExpired(at: Date().timeIntervalSinceReferenceDate)
            }
        }
    }

    // MARK: - What the finish offers (Crews/FinishPuzzle.swift, Crews/FinishNext.swift)

    /// What a finish says of itself to the crews, whenever any of it changes.
    private struct FinishWatch: Equatable {
        let room: FinishedRoom?
        let playing: Bool
        let crews: CrewsModel.Crews?
    }

    private var finishWatch: FinishWatch {
        FinishWatch(room: finishedRoom, playing: titlesPlaying, crews: crewFinish?.crews.crews)
    }

    private var crewInviteHere: CrewInviteHere? {
        guard let crewInvite, let crewFinish else { return nil }
        return CrewInviteHere(model: crewInvite, room: crewFinish.inviting(store, puzzle))
    }

    private var finishedRoom: FinishedRoom? {
        guard roomStatus == .completed, postGame.showsEndgame,
            store.sync != .connecting || FinishedOpening.saysWho(store.participants, me: me)
        else { return nil }
        return crewFinish?.finished(store, puzzle)
    }

    /// The finish is still giving its titles, or has not come to them.
    private var titlesPlaying: Bool {
        if !endgameTakesBoard || finishedOpening.drawn == .loading || endgameCeremony { return true }
        if completion.celebrationFiredAt != nil, !endgameKilnReleased { return true }
        return !EndgameTitleWords.said(endgameTitles).isEmpty && endgameTitlesAtRest == nil
    }

    /// What the timeline ends on: nothing while the titles run for the first time.
    private var finishRows: [any FinishRow] {
        guard titlesGiven, let crewFinish, let finishOffer, let room = finishedRoom else { return [] }
        return crewFinish.rows(room, finishOffer)
    }

    /// Tell the crews that this is a finish, titles and all, so an invitation that follows it is asked for
    /// more often and kept for this screen.
    private func standAtFinish() {
        guard let crewFinish, let room = finishedRoom else { return }
        let model = finishOffer ?? FinishOfferModel(crews: crewFinish.crews)
        if finishOffer == nil { finishOffer = model }
        Task { await model.learn(room) }
        let playing = titlesPlaying && !titlesGiven
        if !playing, !titlesGiven {
            withAnimation(reduceMotion ? CrewMotion.fade : CrewMotion.arrive) { titlesGiven = true }
        }
        crewFinish.crews.finish(
            CrewsFinish(
                gameId: room.gameId, crewId: model.crewId(at: room), completedAt: room.completedAt,
                playing: playing))
    }

    /// The endgame room's clue list (18.5.4), opening on the word open in Story. A chosen clue
    /// lands the cursor where a row tap lands it today and opens the word in the endgame.
    private func endgameClueList(layout: SolveLayout) -> some View {
        EndgameClueListSheet(
            ground: ground,
            // Every clue at full strength, the open word current (the solve's dimming would grey
            // a solved room's every row).
            acrossRows: EndgameClueList.rows(clues.across, open: endgameOpenWord),
            downRows: EndgameClueList.rows(clues.down, open: endgameOpenWord),
            restingHeight: EndgameClueList.restingHeight(in: layout),
            onChoose: { entry in
                let choice = EndgameClueList.choice(entry, filled: filledCells)
                model.jump(to: choice.selection)
                endgameCommand = EndgameCommand(
                    id: (endgameCommand?.id ?? 0) + 1, action: .openClue(choice.word))
            },
            titles: endgameTitlesAtRest,
            onPlayTitles: {
                endgameCommand = EndgameCommand(
                    id: (endgameCommand?.id ?? 0) + 1, action: .playTitles)
            },
            onReplayEnding: roomEnding?.replays == true && !titlesPlaying ? { roomEnding?.replay() } : nil)
    }

    /// The bloom in no one's colour: fired late, the finish turns the board to bisque, which covers
    /// it from the last letter until the kiln has fired and let go (ENDGAME.md 5.9).
    private var bloomPlain: Bool {
        EndgameFiring.plainBloom(
            live: completion.celebrationFiredAt != nil, endgame: postGame.showsEndgame,
            released: endgameKilnReleased)
    }

    /// The stage holds back while a live finish blooms on the uncovered board.
    private var endgameTakesBoard: Bool {
        !finishWaits && (completion.celebrationFiredAt == nil || completion.mosaicSettled)
    }

    /// The puzzle's ending plays, or the room has not said yet whether it has one: the finish follows it.
    private var finishWaits: Bool {
        guard let roomEnding else { return false }
        // From the very moment of the last letter, before it has been asked for, so that nothing of the finish is seen.
        return roomEnding.holds || (!roomEnding.hasBegun && sawLastLetterLand)
    }

    /// This phone heard the last letter of a room it saw being solved, and its finish has not begun.
    private var sawLastLetterLand: Bool {
        roomStatus == .completed && postGame.showsEndgame && completion.sawSolve
            && completion.celebrationFiredAt == nil && store.finalCell != nil
    }

    /// Ask what the puzzle ends with, once, when it is solved and never before (INV-6). It plays by itself for
    /// whoever heard the last letter land.
    private func askForEnding() {
        guard roomStatus == .completed, postGame.showsEndgame, let roomEnding else { return }
        roomEnding.want(plain: roomPictures?.prefs.plainGrid == true, lessMotion: reduceMotion, on: ground)
        roomEnding.begin(
            landedAt: sawLastLetterLand ? Date().timeIntervalSinceReferenceDate : nil, withTV: party?.hasTV == true,
            puzzle: puzzle, letters: finishedLetters,
            points: min(GridCamera.maxCellPoints, 500 / CGFloat(puzzle.cols)) * displayScale)
    }

    /// Whether the endgame's stage covers the room's board, so the stickers must ride over it.
    private var stickersOnStage: Bool {
        postGame.showsEndgame
            && EndgameRoomReactions.stageHoldsBoard(
                data: finishedOpening.boardWaits ? .loading : finishedOpening.drawn,
                takesBoard: endgameTakesBoard)
    }

    /// The room's stickers over the stage, in the board's frame on the stage's camera, so each
    /// lands on the square it names. Hit-inert, as on the board.
    private func endgameStickers(layout: SolveLayout) -> some View {
        let viewport = layout.gridViewport
        return StageStickers(
            reactions: reactions, puzzle: puzzle,
            camera: EndgameRoomReactions.stageCamera(
                layout: layout, rows: puzzle.rows, cols: puzzle.cols),
            around: around, reduceMotion: reduceMotion
        )
        .frame(width: viewport.width, height: viewport.height)
        .clipped()
        .position(x: viewport.midX, y: viewport.midY)
    }

    /// The finished board as the room holds it, and before the welcome as the play log leaves it: the same.
    private var finishedLetters: [Int: String] {
        if store.sync == .connecting, case .play(let keystrokes, _) = endgameData {
            return keystrokes.events.reduce(into: [:]) { $0[$1.cell] = $1.value }
        }
        var letters: [Int: String] = [:]
        for cell in 0..<puzzle.cellCount {
            if let value = store.renderValue(cell) { letters[cell] = value }
        }
        return letters
    }

    // MARK: - Derived render inputs

    /// The store's status as render data (the RosterMember pattern: protocol
    /// types stay in their ring, AD-2).
    private var roomStatus: RoomStatus {
        switch store.status {
        case .ongoing: return .ongoing
        case .completed: return .completed
        case .abandoned: return .abandoned
        }
    }

    /// Who solved the room, for the solved words (completion.solved over the analysis,
    /// room.clock.solved on the sealed pill): the analysis's first-correct owners once the
    /// bundle lands, the frozen stats' writers before it (CopyCompany pins the rule).
    private var completionCompany: CopyCompany {
        CopyCompany(
            solverCount: analysis.bundle?.solverCount,
            participantCount: store.stats?.participantCount)
    }

    /// The facts card's words (RoomFactsContent pins the rule): mid-solve the
    /// room's name and the puzzle's facts, at completion the lexicon word and
    /// the server's stats.
    private var factsContent: RoomFactsContent {
        RoomFactsContent.make(
            roomName: RoomFactsContent.roomLabel(
                name: roomName, puzzleTitle: puzzleTitle, cols: puzzle.cols, rows: puzzle.rows),
            puzzleTitle: puzzleTitle,
            puzzleAuthor: puzzleAuthor,
            puzzleDate: puzzleDate,
            completed: roomStatus == .completed,
            totalEvents: store.stats?.totalEvents,
            participantCount: store.stats?.participantCount,
            // The mid-solve check record (R10): "Checked once" among the facts.
            checkCount: store.checkCount,
            // The sitting count as completed-facts context (D29): "· 2 sittings",
            // rendered only at two or more; nil (a pre-D29 row) reads as today.
            sittingCount: store.stats?.sittingCount)
    }

    /// The facts card's operations (FactsOperations pins the rule): the room
    /// check above the host's end-game, only while the room runs. The check row
    /// stands for hosts and solvers on a check-capable transport (R8: the demo
    /// never grows it) and enables only on a full SEQUENCED grid (R9: the store's
    /// filledCount excludes overlays, mirroring the server's own gate); the
    /// destructive end-game renders only for the host (the server enforces both
    /// gates regardless; the client simply does not offer what it will refuse).
    /// A terminal card carries none: it is the record, not a control surface
    /// (ending an already-ended game is a no-op, INV-4).
    private var factsPanelOperations: FactsOperations {
        guard roomStatus == .ongoing else { return .none }
        let members = rosterMembers
        let selfIsHost =
            members.first { $0.userId == store.selfUserId }?.isHost ?? false
        return FactsOperations.make(
            isHost: selfIsHost,
            isSpectator: RosterList.selfIsSpectator(members, selfUserId: store.selfUserId),
            supportsCheck: supportsRoomCheck,
            emptyCells: puzzle.playableCellCount - store.filledCount)
    }

    /// The invite in hand, or nil when there is nothing to share yet: the
    /// share menu requires both the link (the QR row and copy row's payload)
    /// and the code (the menu's titled read-aloud header). The composition
    /// root builds the link FROM the code (ShareInvite.url), so in practice
    /// they arrive together.
    private var shareable: (url: URL, code: String)? {
        guard let shareUrl, let inviteCode, !inviteCode.isEmpty else { return nil }
        return (shareUrl, inviteCode)
    }

    /// The share menu's one link (ShareMenuLink), or nil with nothing to share yet: the invite
    /// while the room plays, a solved room's share link once it is solved.
    private var shareMenuLink: ShareMenuLink? {
        shareable.map {
            ShareMenuLink(invite: $0.url, status: roomStatus, solvedLink: solvedShareLink)
        }
    }

    /// Hand the menu's one link to `act` once it is in hand (a solved room's share link may
    /// still be on its way; the menu has closed by then).
    private func passOnShareLink(_ act: @escaping (URL) -> Void) {
        guard let link = shareMenuLink else { return }
        Task { act(await link.url()) }
    }

    /// The Share… row: the menu's one link with the words that go with it.
    private func shareInvite() {
        let message = shareMessage
        passOnShareLink { onShareInvite($0, message) }
    }

    /// The words the Share… row sends with the link (ShareInvite.message): the solve, in the
    /// sealed pill's own words and time, once the room is solved; nil while it invites.
    private var shareMessage: String? {
        ShareInvite.message(
            status: roomStatus, company: completionCompany,
            time: TimePillClock.time(
                headlineSeconds: store.stats?.headlineSolveSeconds,
                firstFillAt: store.firstFillAt, completedAt: store.completedAt, now: Date()))
    }

    private func observeRoomState() {
        // Grace-gate the reconnect overlay (Track A-ios, PROTOCOL.md §7): fold the
        // current connection state so the non-live pair only surfaces after it has
        // held for the grace window, and reverts the instant it recovers. Called
        // on every sync change and once on appear; presentation only.
        chrome.observeReconnectGrace(store.sync)
        // The room's own moments yield like any touch (DESIGN.md §4): the one
        // observed transition into a terminal status pours back the melt and
        // dismisses the facts sheet. A fold, not a render fact, so a reconnect
        // into an already-terminal room never replays the pour-back. (An open
        // roster menu is the system's; it holds until a touch, which is how
        // Mail behaves too.)
        if terminalPourBack.observe(roomStatus) {
            // Never rip the melt from a live finger (SP-i1: the finger owns
            // progress): a melt mid-drag when the room turns terminal stays
            // with the finger, and the release settles it as usual.
            chrome.pourBackMeltUnlessDragging(animated: !reduceMotion)
            // An open mid-solve facts sheet dismisses when the room turns
            // terminal: its operations just died with the room, and the facts
            // surface is not shown at game end (owner ruling 2026-07-12). The
            // sealed pill stands as the record instead.
            factsPresented = false
            // The share menu is the system's now: it dismisses on any touch,
            // Mail's own behavior, so there is nothing here to pour back.
        }
        // The game leaving `ongoing` clears a flare at once and takes the call key with it
        // (FLARE.md F2, F10).
        if roomStatus != .ongoing {
            clearFlare()
            cancelCall()
            askRoom?.end()
        }
        askForEnding()
        if !finishWaits {
            completion.observe(
                status: roomStatus,
                live: store.sync == .live,
                reduceMotion: reduceMotion)
        }
        // The analysis fetch fires once the room is completed (a live finish OR a
        // reconnect into an already-completed room), so the board wears the
        // first-correct record whether or not the celebration played. Idempotent
        // (fetches at most once); a 404 during the completion race retries (AnalysisModel). A composition
        // with no fetch wired stays on the old last-writer bloom (see the
        // celebrationFiredAt observer).
        if roomStatus == .completed, let fetchAnalysis {
            analysis.load(fetchAnalysis)
        }
        loadEndgame()
    }

    /// The board's haptic moments (DESIGN.md §7), derived by the pure fold and
    /// rendered by the player. A frozen room browses silently (the finished
    /// board is an object, not a solve); the completion pattern rides the
    /// INV-3 gate, not this fold.
    private func observeHaptics() {
        guard store.status == .ongoing else { return }
        guard
            let haptic = hapticFold.observe(
                filled: filledCells, selection: model.selection, puzzle: puzzle)
        else { return }
        SolveHaptics.shared.play(haptic)
    }

    /// The store's participants as chrome-shaped data (the GridPresence pattern:
    /// the view maps, the types stay in their rings). Each member's live cursor
    /// (PROTOCOL.md §4, §9) rides along for the roster's Go to action; a
    /// spectator is never in `store.cursors` (client-side suppression, DESIGN.md
    /// §15), so `RosterList.canJump` needs no extra role check.
    private var rosterMembers: [RosterMember] {
        store.participants.map {
            RosterMember(
                userId: $0.userId,
                displayName: $0.displayName,
                wireColor: $0.color,
                avatarUrl: $0.avatarUrl,
                isHost: $0.role == .host,
                isSpectator: $0.role == .spectator,
                connected: $0.connected,
                cursor: store.cursors[$0.userId].map {
                    RosterCursor(cell: $0.cell, isAcross: $0.direction == .across)
                })
        }
    }

    /// Solo = the only connected host/solver (the electorate would be one), so the vote
    /// auto-passes and the Check control keeps the plain confirm (PROTOCOL.md §10, D32; Wave
    /// 15.5). Spectators never vote, so they never count toward multiplayer.
    private var isSoloRoom: Bool {
        store.participants.filter { $0.connected && $0.role != .spectator }.count <= 1
    }

    /// Cells rendering non-null (the INV-10 composite), for the browser's
    /// de-emphasis rule.
    private var filledCells: Set<Int> {
        Set((0..<puzzle.cellCount).filter { store.renderValue($0) != nil })
    }

    /// The entry ids the current clue cross-references, filtered to real rows and
    /// self-excluded (ClueBook.referencedIds, the web's LiveApp memo). One parse feeds
    /// both the browser's faint row wash and the board's referencedCells tint, so the
    /// two never disagree on what the current clue names. A pure function of the clue
    /// book and the selection, exactly like filledCells above it.
    private var referencedIds: Set<String> {
        clues.referencedIds(for: clues.current(for: model.selection))
    }

    /// The confetti's palette: the room's writers in their roster colors (the
    /// people are the only color, DESIGN.md §1), spectators lending none, mapped
    /// through the ground so both grounds drift in their own registers.
    /// Deterministically seeded, so the field is stable across the few renders
    /// it lives through.
    private var confettiField: ConfettiField {
        let colors = store.participants
            .filter { $0.role != .spectator }
            .map {
                ground.rosterColor(
                    GridPresence.rosterColor(wireColor: $0.color, userId: $0.userId))
            }
        return ConfettiField.make(colors: colors)
    }

    /// Teammates whose cursors sit under the bar's clue: presence marks (already
    /// filtered of self and spectators, colored for the ground) on the current
    /// word's cells, ordered for deterministic glint attribution.
    private var glintMarks: [PresenceMark] {
        let word = puzzle.wordCells(
            through: model.selection.cell, isAcross: model.selection.isAcross)
        guard !word.isEmpty, !store.cursors.isEmpty else { return [] }
        let marks = GridPresence.marks(
            cursors: store.cursors.values.map {
                GridPresence.CursorInput(
                    userId: $0.userId, cell: $0.cell, isAcross: $0.direction == .across)
            },
            participants: store.participants.map {
                GridPresence.ParticipantInput(
                    userId: $0.userId, displayName: $0.displayName, color: $0.color,
                    isSpectator: $0.role == .spectator)
            },
            selfUserId: store.selfUserId,
            ground: ground)
        return word.sorted().flatMap { marks[$0] ?? [] }
    }

    /// The facts sheet, extracted so its initializer type-checks in reasonable time (the
    /// large-initializer split; the vote's soloRoom flag pushed the inline call over the
    /// solver's budget).
    private var factsSheet: some View {
        RoomFactsSheet(
            ground: ground,
            content: factsContent,
            operations: factsPanelOperations,
            // The headline Time is active time (owner ruling, D29): the stats
            // twin's preference rule, wall-clock fallback for frozen pre-D29 rows.
            solveTimeSeconds: store.stats?.headlineSolveSeconds,
            firstFillAt: store.firstFillAt,
            completedAt: store.completedAt ?? store.abandonedAt,
            // The confirm-time race resolves in layers (design R2): fullness re-derives from
            // SEQUENCED state at the propose tap — a teammate emptying a cell between render
            // and propose quietly falls back to the row, already disabled again — and a server
            // GRID_NOT_FULL / VOTE_PENDING stays quiet (§11 non-fatal). The send is the store's
            // intent (R1); the sheet closes so the vote or the marks land in view.
            onCheckPuzzle: {
                guard store.filledCount == puzzle.playableCellCount else { return }
                store.checkPuzzle()
                factsPresented = false
            },
            // The abandon's terminal transition dismisses the sheet through observeRoomState
            // anyway; closing here too keeps it prompt.
            onEndGame: {
                onEndGame()
                factsPresented = false
            },
            // Solo keeps the plain confirm; a multiplayer room proposes through the
            // hold-to-propose control, opening the vote for the room (PROTOCOL.md §10, D32;
            // Wave 15.5). Solo is the only connected host/solver (the electorate of one).
            soloRoom: isSoloRoom,
            muted: asksMuted,
            plainGrid: roomPictures?.plainGrid(in: roomStatus))
    }

    /// Whether this person has muted the room's clues (design/solve/ASKING.md A21).
    private var asksMuted: Binding<Bool>? {
        guard let askRoom, askRoom.hasPhone, let isMuted = askRoom.isMuted, roomStatus == .ongoing else {
            return nil
        }
        return Binding(get: { isMuted }, set: { isOn in Task { await askRoom.mute(isOn) } })
    }

    // MARK: - Everyone round the board (Around/)

    /// Whether the board can be stepped back from: with room round it, alone or not, while the board is solved
    /// on, and once it rests finished.
    private var aroundOffered: Bool {
        !opening && (roomStatus == .ongoing || finishedRests) && around.canStep && aroundClear
    }

    /// The finished board stands at rest, with no replay on it and no titles over it.
    private var finishedRests: Bool {
        AroundFinish.rests(
            isCompleted: roomStatus == .completed, showsEndgame: postGame.showsEndgame, isAtRest: endgameRests,
            titlesPlaying: titlesPlaying)
    }

    /// What a press on the faces does. The faces' own menu changes how it is pressed with this, so it
    /// waits for the bar to have settled (the mid-transition paint finding, DESIGN.md §4) and then changes
    /// only with who is in the room, never with what is over the board. While a finished puzzle plays back
    /// there is nothing to step back from, and the faces open their menu.
    private var aroundPress: (() -> Void)? {
        guard barSettled, !opening, roomStatus == .ongoing || finishedRests, around.canStep else { return nil }
        return { if aroundClear { around.toggle() } }
    }

    /// Nothing stands over the board that has to be seen through.
    private var aroundClear: Bool {
        !factsPresented && !chrome.isBrowserOpen && !clueListPresented
            && (roomStatus != .completed || finishedRests)
    }

    private var aroundEveryone: AroundEveryone {
        AroundEveryone.of(
            rosterMembers, crew: aroundRoom?.colours?.crew, selfUserId: store.selfUserId,
            isOver: roomStatus != .ongoing, were: aroundWere)
    }

    private var aroundPeople: [RosterMember] { aroundEveryone.all }

    private var aroundPicked: RosterMember? {
        guard around.isOpen, let picked = around.picked else { return nil }
        return aroundPeople.first { $0.userId == picked }
    }

    private var aroundBoard: AroundBoard {
        AroundBoard(
            model: around, people: aroundPeople, selfUserId: store.selfUserId, take: takeColour)
    }

    /// Where the board stands and who stands round it: what the small board is measured for.
    private struct AroundKey: Equatable {
        let layout: SolveLayout
        let puzzle: GridPuzzle
        let people: [AroundOne]
        let free: [Int]
    }

    private func aroundKey(_ layout: SolveLayout) -> AroundKey {
        AroundKey(
            layout: layout, puzzle: puzzle,
            people: aroundEveryone.standing,
            free: yourColour.free)
    }

    private func measureAround(_ key: AroundKey) {
        let layout = key.layout
        let board = GridCamera.initial(
            viewport: layout.gridViewport.size, rows: puzzle.rows, cols: puzzle.cols,
            occlusion: layout.gridOcclusion(rows: puzzle.rows, cols: puzzle.cols)
        ).frame(rows: puzzle.rows, cols: puzzle.cols)
        guard !opening else { return }
        // Both in the board's own space, which in a wide window is not the screen's.
        let room = layout.boardBand.offsetBy(dx: -layout.gridViewport.minX, dy: 0)
        around.measure(board: board, room: room, people: key.people, free: key.free)
    }

    /// What decides how the room opens, asked again as any of it changes until it has been settled.
    private struct AroundReady: Equatable {
        let isLive: Bool
        let isClear: Bool
        let canStep: Bool
        let hasCompany: Bool
        let isOver: Bool
    }

    private var aroundReady: AroundReady {
        AroundReady(
            // And everybody the room said is here has been given a place, or there is none to give.
            isLive: store.sync == .live && !opening && around.isMeasured
                && around.here == aroundEveryone.here.count, isClear: aroundClear, canStep: around.canStep,
            hasCompany: around.here > 1, isOver: roomStatus != .ongoing)
    }

    private func openAround() {
        guard !aroundOpened else { return }
        let room = aroundRoom?.opensAs
        let ready = aroundReady
        let how = AroundOpening.of(
            isLive: ready.isLive, isClear: ready.isClear, isOver: ready.isOver, canStep: ready.canStep,
            hasCompany: ready.hasCompany, hasLooked: room.map(AroundLooked.has) ?? true,
            isHost: RosterList.selfIsHost(rosterMembers, selfUserId: store.selfUserId),
            hasStarted: store.firstFillAt != nil,
            // A picture of who is here is nothing to a screen reader, which has the board itself.
            isAllowed: room != nil && !voiceOverRunning)
        guard how != .notYet else { return }
        aroundOpened = true
        guard how != .never, let room else { return }
        AroundLooked.set(room)
        around.open(how)
    }

    /// The squares whoever is pressed has filled, and the one they are on.
    private var aroundLit: AroundLit? {
        // A finished board lights them as it lights whoever's part of the sentence is pressed.
        guard roomStatus == .ongoing, let person = aroundPicked, !aroundEveryone.toCome.contains(person.userId)
        else { return nil }
        var cells = aroundSquares(person)
        if let cursor = person.cursor { cells.insert(cursor.cell) }
        if person.userId == store.selfUserId { cells.insert(model.selection.cell) }
        return AroundLit(
            userId: person.userId, cells: cells, color: ground.rosterColor(person.identity), ground: ground)
    }

    private func aroundSquares(_ person: RosterMember) -> Set<Int> {
        // On a finished board whoever was first right in each, as it is painted.
        if roomStatus == .completed {
            let owners = EndgameModel.firstRight(endgameData) ?? analysis.bundle?.owners ?? [:]
            return Set(owners.filter { $0.value == person.userId }.keys)
        }
        return Set(
            CrossyGridView.sequencedWriters(store: store, puzzle: puzzle).filter { $0.value == person.userId }.keys)
    }

    private func aroundObservers(_ content: some View) -> some View {
        content
        .onChange(of: aroundReady, initial: true) { openAround() }
        .onChange(of: aroundLit) { _, lit in around.lit(lit) }
        .onChange(of: reduceMotion, initial: true) { _, still in around.reduceMotion = still }
        // A finish is a finish on this board, so it is back at once. A card or a list over it brings it
        // back the way a press does.
        .onChange(of: roomStatus) { around.drop() }
        .onChange(of: aroundClear) { _, clear in if !clear { around.close() } }
        // Your own place: what is free is asked as the board steps back, and again as anybody's colour changes.
        .task(id: aroundColourKey) {
            guard aroundColourKey != nil else { return yourColour.close() }
            await yourColour.open()
        }
        .task(id: aroundIsYours) { aroundIsYours ? await yourColour.press() : yourColour.letGo() }
        .onChange(of: rosterMembers.map(\.userId), initial: true) { _, ids in aroundWere.formUnion(ids) }
        .onChange(of: yourColour.heard) { _, heard in if let heard { announce(heard) } }
        .onAppear {
            around.leave = {
                model.commitRebus()
                if postGame.showsEndgame { dismissTransients() }
            }
            around.onSettledAway = { SolveHaptics.shared.play(.travelTick) }
        }
        // The room brings its colours once it has loaded.
        .onChange(of: aroundRoom == nil, initial: true) { yourColour.port = aroundRoom?.colours }
        .onDisappear { around.drop() }
        // The host's Remove, from their place (the roster menu's own question).
        .confirmationDialog(
            aroundRemoving.map(RosterList.removeTitle) ?? "",
            isPresented: Binding(get: { aroundRemoving != nil }, set: { if !$0 { aroundRemoving = nil } }),
            titleVisibility: .visible, presenting: aroundRemoving
        ) { member in
            Button(Copy.room.roster.remove.confirm, role: .destructive) { onKick(member.userId) }
            Button(Copy.room.roster.remove.cancel, role: .cancel) {}
        } message: { _ in
            Text(verbatim: Copy.room.roster.remove.body)
        }
    }

    /// Nil with the board at its own size, or in a room whose colours have settled.
    private var aroundColourKey: [Int]? {
        guard around.isShown, roomStatus == .ongoing else { return nil }
        return aroundEveryone.here.map { IdentityRoster.slot(forWireColor: $0.wireColor) ?? -1 }
    }

    /// Your own place is pressed.
    private var aroundIsYours: Bool { aroundPicked.map { $0.userId == store.selfUserId } ?? false }

    private func takeColour(_ slot: Int) {
        guard let me = aroundPeople.first(where: { $0.userId == store.selfUserId }) else { return }
        let had = IdentityRoster.slot(forWireColor: me.wireColor) ?? IdentityRoster.slot(for: me.userId)
        SolveHaptics.shared.play(.travelTick)
        Task {
            await yourColour.take(slot, from: had) { store.recolour(userId: me.userId, color: RoomColour.wire($0)) }
        }
    }

    private func goTo(_ member: RosterMember) {
        guard let cursor = member.cursor else { return }
        dismissTransients()
        around.close()
        model.jump(to: GridSelection(cell: cursor.cell, isAcross: cursor.isAcross))
    }

    private func aroundLine(_ person: RosterMember, layout: SolveLayout) -> some View {
        let isSelf = person.userId == store.selfUserId
        let slot = IdentityRoster.slot(forWireColor: person.wireColor) ?? IdentityRoster.slot(for: person.userId)
        let isHost = RosterList.selfIsHost(rosterMembers, selfUserId: store.selfUserId)
        let isOver = roomStatus != .ongoing
        let isToCome = aroundEveryone.toCome.contains(person.userId)
        return AroundLine(
            person: person, isSelf: isSelf, isToCome: isToCome, squares: aroundSquares(person).count, isOver: isOver,
            yours: yourColour.says(slot: slot, you: store.selfUserId), ground: ground,
            slotType: layout.slotType, size: lineSlot(layout).size,
            goTo: !isOver && !isSelf && RosterList.canJump(person) ? { goTo(person) } : nil,
            remove: !isOver && !isSelf && !isToCome && isHost ? { aroundRemoving = person } : nil,
            joinIn: !isOver && isSelf && person.isSpectator ? onJoinIn : nil
        )
        .id(person.userId)
        .position(x: lineSlot(layout).midX, y: lineSlot(layout).midY)
        .transition(.opacity)
    }

    // MARK: - The check vote (PROTOCOL.md §10, D32; Wave 15.10)

    private func checkVoteLayer(layout: SolveLayout) -> some View {
        VoteLayer(
            keys: voteKeys, turn: keyTurn, bar: clueBar, layout: layout, ground: ground,
            model: (store.checkVote ?? voteMirror).flatMap(checkVoteModel), act: voteAct, me: store.selfUserId,
            isBusy: model.isRebusActive || isClueListOpen || fan.isOpen || factsPresented, isListOpen: isClueListOpen,
            member: roomMember
        )
        // The newest thing has the clue bar's words, and an Undo that is still open is small beside them.
        .onChange(of: voteAct) { _, act in if VoteWords.said(act) != nil { goOnFromMessage() } }
    }

    /// The vote as the store has it. One found in a snapshot opens with no beat, and ends by its own `expiresAt`.
    private func standAtVote() {
        guard let vote = store.checkVote, CheckVoteModel.shouldPresent(vote: vote) else { return voteKeys.stand(nil) }
        voteKeys.stand(OpenVote(vote, me: store.selfUserId, end: OpenVote.end(expires: vote.expiresAt, now: .now)))
    }

    private func checkVoteModel(_ vote: CheckVoteState) -> CheckVoteModel? {
        CheckVoteModel.make(vote: vote, selfUserId: store.selfUserId) { id in
            store.participants.first { $0.userId == id }?.displayName
        }
    }

    /// Somebody's roster identity for the bar's pucks (real avatars and colors). A
    /// departed member reads as the neutral unnamed person (common.someone), never a raw
    /// userId, colored by the id hash exactly as GridPresence colors an unknown cursor.
    private func roomMember(_ userId: String) -> RosterMember {
        rosterMembers.first { $0.userId == userId }
            ?? RosterMember(
                userId: userId, displayName: Copy.common.someone, wireColor: "",
                avatarUrl: nil, isHost: false, isSpectator: false, connected: true)
    }

    /// Post a polite VoiceOver announcement for a vote beat (U10). The strings are pinned
    /// pure (CheckVoteAnnouncement); only the posting lives here.
    private func announceVote(_ line: String) {
        #if os(iOS)
            AccessibilityNotification.Announcement(line).post()
        #endif
    }

    /// Wire the vote beats (PROTOCOL.md §6, §10; D32) to the two keys, the haptics (U9), and the
    /// VoiceOver announcements (U10). Fired only under the store's §7 seq gate, so snapshot
    /// healing stays silent; solo votes are skipped entirely (no chrome, no beat).
    private func wireCheckVoteBeats() {
        store.onCheckVoteOpened = { msg in
            guard let vote = store.checkVote, !vote.isSolo else { return }
            voteActToken += 1  // a fresh question supersedes any standing recess
            voteAct = .none
            // Nothing is taken out of the hands: a list or a sheet stays, and the keyboard turns after it.
            voteKeys.stand(
                OpenVote(
                    vote, me: store.selfUserId,
                    end: OpenVote.end(opened: msg.at, expires: msg.expiresAt, now: .now)), isNew: true)
            SolveHaptics.shared.play(.checkVoteOpened)  // one firm impact: the floor is called
            if let model = checkVoteModel(vote) {
                announceVote(CheckVoteAnnouncement.opened(model: model))
            }
        }
        store.onCheckVoteCast = { msg in
            // The reader's own was felt as it was given.
            guard store.checkVote != nil, msg.by != store.selfUserId || voteKeys.mine == nil else { return }
            SolveHaptics.shared.play(.checkVoteBallot)  // the division counts, one light tick
        }
        store.onCheckVoteClosed = { msg in
            // The store cleared `checkVote` already; read the pre-close vote from the mirror
            // (seeded on appear, so a rejoin mid-vote resolves cleanly too).
            guard let vote = voteMirror, !vote.isSolo, let model = checkVoteModel(vote)
            else {
                voteAct = .none
                return
            }
            let token = voteActToken + 1
            voteActToken = token
            let act = CheckVoteCloseAct.forClose(
                outcome: msg.outcome, reason: msg.reason, viewerRole: model.viewerRole,
                approvals: vote.approvals.count, needed: vote.needed)
            switch act {
            case .none:
                // Terminal: nothing is said (completion/abandon supersedes, U1).
                withAnimation(reduceMotion ? nil : .crossyChrome) { voteAct = .none }
            case .checking:
                // The pass: the clue bar says "Checking…" and the board has the
                // breath and the wash (onPuzzleChecked). The success haptic fires there,
                // timed to the wash (U6), never here.
                withAnimation(reduceMotion ? nil : .crossyChrome) { voteAct = .checking }
                announceVote(Copy.check.vote.checking)
                // A pass close is always followed by puzzleChecked at the next seq; if a
                // drop swallows it, "Checking…" still stands down.
                scheduleActWithdraw(token: token, after: 5000)
            case .resolution(let resolution):
                // The recess (U7): two soft taps, and the one calm line (plus the proposer's
                // tally) in the clue bar.
                if let haptic = CheckVoteHaptics.forClose(
                    outcome: msg.outcome, reason: msg.reason)
                {
                    SolveHaptics.shared.play(haptic)
                }
                withAnimation(reduceMotion ? nil : .crossyChrome) { voteAct = act }
                announceVote(CheckVoteAnnouncement.closed(resolution))
                scheduleActWithdraw(token: token, after: 2500)
            case .revealed:
                break  // never staged by a close
            }
        }
        // The check landing (PROTOCOL.md §6, §10; D32). A vote pass (the clue bar says
        // "Checking…") runs the U6 ceremony: the just-applied coats hide, one deliberate
        // ~600 ms breath, then they wash in ascending cell order (< 900 ms) with the success
        // haptic timed to the wash start, and "{n} to fix" lands LAST, after the wash
        // settles. A solo pass and a bare rollout check are instant: the quiet checkLanded
        // thud (Wave 15.10 fix: the fanfare belongs only to a vote that really stood), no
        // wash, no chrome.
        store.onPuzzleChecked = { msg in
            guard case .checking = voteAct else {
                SolveHaptics.shared.play(
                    CheckVoteHaptics.forPuzzleChecked(
                        attributed: msg.by != nil, voteStood: false))
                return
            }
            let count = msg.wrongCells.count
            let token = voteActToken + 1
            voteActToken = token
            guard !reduceMotion else {
                // Reduce Motion: no breath, no wash. The coats are already at full opacity
                // (checkWashStartedAt stays nil); land the count and the success now.
                SolveHaptics.shared.play(.checkVotePassed)
                voteAct = .revealed(count)
                announceVote(CheckVoteAnnouncement.toFix(count))
                scheduleActWithdraw(token: token, after: 2500)
                return
            }
            // Hide the coats now (a future start makes every reveal 0 during the breath),
            // then wash them in.
            let breathMilliseconds = 600
            let start = Date().timeIntervalSinceReferenceDate + Double(breathMilliseconds) / 1000
            checkWashStartedAt = start
            let washToken = checkWashToken + 1
            checkWashToken = washToken
            Task { @MainActor in
                try? await Task.sleep(for: .milliseconds(breathMilliseconds))
                SolveHaptics.shared.play(.checkVotePassed)  // timed to the wash start
                // Retire the wash once it finishes (< 900 ms), re-pausing the grid
                // timeline, then land the count last (U6).
                try? await Task.sleep(for: .milliseconds(950))
                if checkWashToken == washToken { checkWashStartedAt = nil }
                guard voteActToken == token else { return }
                withAnimation(.crossyChrome) { voteAct = .revealed(count) }
                announceVote(CheckVoteAnnouncement.toFix(count))
                scheduleActWithdraw(token: token, after: 2500)
            }
        }
    }

    /// Withdraw the standing act after its beat, unless a newer vote or act superseded it
    /// (the token guards against a fresh proposal landing during the withdrawal).
    private func scheduleActWithdraw(token: Int, after milliseconds: Int) {
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(milliseconds))
            guard voteActToken == token else { return }
            withAnimation(reduceMotion ? nil : .crossyChrome) { voteAct = .none }
        }
    }

    // MARK: - Morph geometry

    /// The melt: rest is the layout's constant clue slot. The slot stays put as the
    /// pinned header and the list unrolls DOWN over the deck to the
    /// safe-area bottom (17.4, `SolveLayout.clueBrowserFrame`), so the board stays
    /// whole and live; the deck it covers yields beneath it (`instrumentUnderList`),
    /// so glass never stacks (DESIGN.md §4). Built from the layout alone, so the
    /// surface is born with the board.
    private func meltMorph(layout: SolveLayout) -> GlassMorph {
        GlassMorph(
            rest: layout.clueSlot,
            open: layout.clueBrowserFrame,
            restCornerRadius: ChromeLayout.clueSlotCornerRadius,
            openCornerRadius: ChromeLayout.panelCornerRadius)
    }

    /// The deck under the clue list (17.4): covered, never pushed. Everything of the
    /// instrument above the unrolling surface's bottom edge is masked away, so the keys
    /// disappear under the list as it passes over them and return as it rolls back, and
    /// no key's glass ever shows through the list's (glass never stacks, DESIGN.md §4).
    /// While the list is open at all the instrument takes no touches: the reaction key
    /// and the verb keys are under it and must not be hittable through it. A finished
    /// room's list covers the same way (the opted-out board, ROADMAP 18.5.6).
    private func instrumentUnderList(layout: SolveLayout) -> CoveredByList {
        let progress = chrome.meltProgress
        let morph = meltMorph(layout: layout)
        guard progress > 0, morph.opensDownward else { return CoveredByList(coverBottom: nil) }
        return CoveredByList(coverBottom: morph.frame(at: progress).maxY)
    }

    // MARK: - Intents

    /// The one dismissal seam (DESIGN.md §4: transient surfaces yield to
    /// intent). It dismisses the facts sheet, so every outside surface routes
    /// here before its own action; in practice the sheet dims the room and
    /// dismisses itself on an outside touch, so this only closes it for the
    /// callers that act without a preceding touch (a swipe, a jump). The melt is
    /// not a tap-away transient (a gesture owns it): it pours back only when
    /// another surface opens or the room turns terminal.
    private func dismissTransients() {
        factsPresented = false
        // A standing (tap-opened) fan yields to intent like any transient (DESIGN.md
        // §4): the touch closes it AND lands. The fan's own surface never routes
        // here (its overlay stands outside the chrome's dismiss gestures).
        withAnimation(reduceMotion ? nil : .crossyChrome) { fan.tapAway() }
    }

    /// A hardware key's action (HardwareKeyMap): Escape closes the room's own surfaces;
    /// everything else is the deck's intent, so open transients yield as under a finger.
    private func performHardwareKey(_ action: HardwareKeyAction) -> Bool {
        switch action {
        case .closeFan:
            withAnimation(reduceMotion ? nil : .crossyChrome) { fan.tapAway() }
            return true
        case .closeClueList:
            chrome.pourBackMeltUnlessDragging(animated: !reduceMotion)
            return true
        case .changeLayout:
            wide?.offer?.flip()
            return true
        default:
            if action.isLetter { tellKeys(.hardwareLetter) }
            keyTurn.press()
            dismissTransients()
            around.close()
            actInRoom()
            return model.perform(action)
        }
    }

    /// The facts sheet's summon (2026-07-12: the pill's tap presents
    /// RoomFactsSheet). A mid-solve surface only: a tap on a sealed terminal
    /// pill does nothing (owner ruling: not at game end). The drag-scrubbed melt
    /// pours back first (SP-i1) so the two surfaces never stand together.
    private func openFacts() {
        guard roomStatus == .ongoing else { return }
        chrome.pourBackMeltUnlessDragging(animated: !reduceMotion)
        factsPresented = true
    }

    /// The cursor relay (deferred from I2b): every selection change goes to the
    /// room, throttled to the wire's 10/s cap with a leading send and one
    /// coalesced trailing send that always carries the latest position (the web's
    /// posture, PROTOCOL.md §9). Spectators never send (their cursors are
    /// suppressed by default, root DESIGN.md §15); the store refuses sends while
    /// `connecting`, holds them while `reconnecting` and re-sends the newest after
    /// every reconnect welcome, so someone who sits still is placed again.
    private func relayCursor(_ selection: GridSelection, spectating: Bool) {
        if spectating { return }
        switch relay.selectionChanged(now: Date.now.timeIntervalSinceReferenceDate) {
        case .send:
            sendCursor(selection)
        case .scheduleTrailing(let afterSeconds):
            relayTrailing = Task { @MainActor in
                try? await Task.sleep(for: .seconds(afterSeconds))
                guard !Task.isCancelled else { return }
                relay.trailingFired(now: Date.now.timeIntervalSinceReferenceDate)
                sendCursor(model.selection)
            }
        case .coalesce:
            break
        }
    }

    private func sendCursor(_ selection: GridSelection) {
        store.moveCursor(
            cell: selection.cell, direction: selection.isAcross ? .across : .down)
    }

    // MARK: - Reactions (Wave 7.5; PROTOCOL.md §9, D24)

    /// The fan fired: send-gate on the fan's own slots (§9: only sending is gated,
    /// and the fan wears the personal set, D25) plus the emoji-shape rule the wire
    /// gate applies, so an out-of-set or malformed grapheme never leaves the client.
    /// Then echo locally through the model (which owns the 5/s cap) and put the frame
    /// on the wire at the CURSOR cell — the reaction is anchored where you stand. A
    /// capped attempt sends nothing anywhere. Spectators react by design (§9), so
    /// unlike the cursor relay nothing here checks the seat.
    private func fireReaction(_ emoji: String) {
        fireReaction(emoji, cell: model.selection.cell)
    }

    /// The same send at a named square: the endgame, which shows no cursor, names it by its
    /// target rule (EndgameReactionTarget).
    private func fireReaction(_ emoji: String, cell: Int) {
        guard fan.emojis.contains(emoji), ReactionSetSpec.isReactionEmoji(emoji) else { return }
        guard
            reactions.send(
                userId: store.selfUserId ?? "you", emoji: emoji, cell: cell,
                at: Date().timeIntervalSinceReferenceDate)
        else { return }
        store.react(emoji: emoji, cell: cell)
        SolveHaptics.shared.play(.reactionSent)
    }

    /// A scripted fan step (the demo's `-demoFanScript`, evidence only): the model call
    /// the reaction key's gesture makes for it, under the fan's own animation, firing
    /// through the same send path.
    private func applyScriptedFanStep(_ step: ReactionFanScriptStep) {
        var effect = ReactionFanModel.Effect.none
        withAnimation(reduceMotion ? nil : .crossyChrome) {
            switch step {
            case .hold:
                fan.holdBegan()
            case .slide(let index):
                if fan.phase != .heldOpen { fan.holdBegan() }
                fan.holdMoved(over: index)
            case .release(let index, let onKey):
                effect = fan.holdEnded(
                    over: index, onButton: onKey, at: Date().timeIntervalSinceReferenceDate)
            case .tapEmoji(let index):
                effect = fan.tapEmoji(at: index)
            case .callDown:
                callDown()
            case .callUp:
                callUp(fromSlide: fan.phase == .heldOpen)
            }
        }
        if case .fire(let emoji) = effect { fireReaction(emoji) }
    }

    /// The milestone glance (CrosstopherMilestone.swift): each live fill goes to the board's wake
    /// model, which glances at half and three quarters of the fill, once per milestone per game in
    /// the session (keyed by the room's code), and never while the finish wake is up.
    private func wireMilestones() {
        let puzzle = self.puzzle
        let finishWake = self.finishWake
        let reduce = reduceMotion
        let key = inviteCode
        store.onLiveFill = { cell, filled, before in
            finishWake.observeFill(
                cell: cell, filled: filled, before: before, reduceMotion: reduce,
                cols: puzzle.cols, rows: puzzle.rows, blocks: puzzle.blocks, memoryKey: key)
        }
    }

    /// Inbound reactions land here (GameStore.onReaction, the onConflictFlash
    /// pattern): render any well-formed emoji (receive-any, §9) whose cell exists on
    /// this grid, and tap softly when it lands on or beside the active word (the
    /// proximity gate; toggleable, default on). Re-wired on a puzzle change because
    /// the closure captures the grid it validates against (the live room retargets
    /// from the 1x1 stand-in when REST lands).
    private func wireReactionSink() {
        let puzzle = self.puzzle
        store.onReaction = { notice in
            guard notice.cell >= 0, notice.cell < puzzle.cellCount,
                !puzzle.blocks.contains(notice.cell)
            else { return }
            reactions.receive(
                userId: notice.userId, emoji: notice.emoji, cell: notice.cell,
                at: Date().timeIntervalSinceReferenceDate)
            if ReactionSettings.receiveHapticsEnabled,
                ReactionProximity.landsNearActiveWord(
                    cell: notice.cell, selection: model.selection, puzzle: puzzle)
            {
                SolveHaptics.shared.play(.reactionLanded)
            }
        }
    }

    // MARK: - The flare (design/solve/FLARE.md)

    /// Whether the board is on screen for a flare (F16): nothing over it, the room in hand.
    private var boardOnScreen: Bool {
        !opening && !sceneAway && !factsPresented && !chrome.isBrowserOpen
            && !clueListPresented && postGame.keepsTheSlot
    }

    /// The fade for the line and marks leaving or arriving: 300 ms, or 150 ms under Reduce
    /// Motion (F10, F17).
    private var flareFade: Animation {
        .easeOut(duration: flareQuiet ? FlareBook.reducedFadeSeconds : FlareBook.fadeSeconds)
    }

    /// The marks as the board draws them, with their clock.
    private var flareBoard: FlareBoard? {
        _ = flareTick
        return FlareBoard.make(flares, viewerCell: model.selection.cell, reduceMotion: flareQuiet)
    }

    /// The line's words right now, or nil when nothing stands.
    private var flareLine: FlareLine? {
        _ = flareTick
        let now = Date().timeIntervalSinceReferenceDate
        guard let showing = flares.showing, flares.isLive(at: now, reduceMotion: flareQuiet)
        else { return nil }
        return FlareLine.make(
            showing, action: flares.lineAction(selection: model.selection, at: now), clues: clues)
    }

    /// The line, while it has the clue's place (F10): until the first press, and nowhere the viewer is already.
    private var flareWhole: FlareLine? {
        guard let line = flareLine, flares.isWhole, line.action != .none else { return nil }
        return line
    }

    /// The line leaves with the marks: from the fade's start, unless a way back still holds it.
    private var flareLineLeaving: Bool {
        _ = flareTick
        guard let showing = flares.showing else { return false }
        let now = Date().timeIntervalSinceReferenceDate
        let fading = now >= showing.heldFrom + FlareBook.holdSeconds
        return fading && (flares.backEnd ?? -.infinity) <= now
    }

    private func flareLineView(_ line: FlareLine, layout: SolveLayout) -> some View {
        FlareLineView(
            line: line, ground: ground, slotType: layout.slotType,
            labelColumn: clueLabelColumn(layout.slotType), size: lineSlot(layout).size,
            onAction: performFlareLine, onDismiss: dismissFlare
        )
        .opacity(flareLineLeaving ? 0 : 1)
        .animation(flareFade, value: flareLineLeaving)
        .position(x: lineSlot(layout).midX, y: lineSlot(layout).midY)
        // It arrives with a short fade, no travel: the board's own marks carry the moment.
        .transition(.opacity)
    }

    /// The store's inbound flares land in `arrivedFlares` (GameStore.onFlare). Whether the board
    /// is on screen, the grid and the clues are the screen's own values and change while it stands:
    /// a live room is still opening when it appears.
    private func wireFlareSink() {
        store.onFlare = { notice in arrivedFlares.append(notice) }
        store.onAsked = { notice in arrivedAsks.append(notice) }
    }

    private func receiveFlare(_ notice: FlareNotice) {
        let now = Date().timeIntervalSinceReferenceDate
        let members = Dictionary(
            store.participants.map {
                (
                    $0.userId,
                    FlareMember(name: $0.displayName, wireColor: $0.color, avatarUrl: $0.avatarUrl)
                )
            },
            uniquingKeysWith: { first, _ in first })
        let context = FlareContext(
            selfUserId: store.selfUserId, puzzle: puzzle, clues: clues, members: members,
            boardOnScreen: boardOnScreen, ongoing: roomStatus == .ongoing)
        var book = flares
        let receipt = book.receive(
            userId: notice.userId, cell: notice.cell, isAcross: notice.direction == .across,
            context: context, at: now)
        switch receipt {
        case .ignored:
            return
        case .shown:
            // A newer word replaces the one showing at once (F14); the board steps back
            // around the new marks (F9), except under Reduce Motion (F17).
            withAnimation(flareFade) { flares = book }
            if let showing = book.showing {
                let standard = BoardDuck.Shape.standard
                let shape = chrome.duckHoldOverride.map {
                    BoardDuck.Shape(down: standard.down, hold: $0, back: standard.back)
                } ?? standard
                duck.request(
                    forward: showing.forward, at: now, shape: shape, reduceMotion: flareQuiet)
                if !flareQuiet { duckStickers(startedAt: now) }
                announce(FlareLine.make(showing, action: .none).announcement)
            }
        case .joined(let namesChanged):
            flares = book
            // A joined flare speaks once more with the new names (F18).
            if namesChanged, let showing = book.showing {
                announce(FlareLine.make(showing, action: .none).announcement)
            }
        }
        flareTick &+= 1
    }

    /// The stickers step back with the board: down at once, back after the duck's hold.
    private func duckStickers(startedAt: TimeInterval) {
        stickerDim = BoardDuck.depth
        let shape = duck.current?.shape ?? BoardDuck.Shape.standard
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(shape.down + shape.hold))
            guard duck.current?.startedAt == startedAt || duck.current == nil else { return }
            stickerDim = 0
        }
    }

    /// The line's tap (F12): go to the called square, or after going, back.
    private func performFlareLine() {
        let now = Date().timeIntervalSinceReferenceDate
        switch flares.lineAction(selection: model.selection, at: now) {
        case .go:
            if let target = flares.go(from: model.selection, at: now) {
                dismissTransients()
                around.close()
                // Exactly as if the viewer had put the cursor there: the relay sends it.
                model.jump(to: target)
            }
        case .back:
            if let back = flares.back(at: now) {
                dismissTransients()
                withAnimation(flareFade) { model.jump(to: back) }
                duck.clear()
                stickerDim = 0
            }
        case .none:
            break
        }
        flareTick &+= 1
    }

    /// The line's close mark, and every surface that covers the board (F12, F16): the line
    /// and the marks go on this screen only.
    private func dismissFlare() {
        guard flares.showing != nil || duck.current != nil else { return }
        withAnimation(flareFade) { flares.dismiss() }
        duck.clear()
        stickerDim = 0
        flareTick &+= 1
    }

    /// The game left `ongoing` (F10): everything clears at once.
    private func clearFlare() {
        guard flares.showing != nil || duck.current != nil else { return }
        flares.clear()
        duck.clear()
        stickerDim = 0
    }

    /// The room's wake-up key for the flare's clock: any change restarts the wait.
    private struct FlareClockKey: Equatable {
        let showing: FlareShowing?
        let duckStart: TimeInterval?
        let restingUntil: TimeInterval?
    }

    private var flareClockKey: FlareClockKey {
        FlareClockKey(
            showing: flares.showing, duckStart: duck.current?.startedAt,
            restingUntil: call.restingUntil)
    }

    /// Sleep to the next edge (the fade, the end, the way back closing, the duck's end, the
    /// key's rest ending), then let the book and the duck expire and re-render.
    private func runFlareClock() async {
        while !Task.isCancelled {
            let now = Date().timeIntervalSinceReferenceDate
            let edges = [
                flares.nextBoundary(after: now, reduceMotion: flareQuiet),
                duck.current.map { $0.startedAt + $0.shape.total },
                call.restingUntil,
            ]
            guard let next = edges.compactMap({ $0 }).filter({ $0 > now }).min() else { return }
            try? await Task.sleep(for: .seconds(next - now + 0.02))
            guard !Task.isCancelled else { return }
            let then = Date().timeIntervalSinceReferenceDate
            withAnimation(flareFade) { flares.expire(at: then, reduceMotion: flareQuiet) }
            duck.expire(at: then)
            flareTick &+= 1
        }
    }

    // MARK: The call (F1 to F5)

    /// Whether this person is seated for the call (F2): past the welcome, and not watching.
    private var callSeated: Bool {
        store.sync != .connecting && store.selfUserId != nil
            && !RosterList.selfIsSpectator(rosterMembers, selfUserId: store.selfUserId)
    }

    /// The call key's face, or nil when this person has no button (F2).
    private var callFace: FlareCallFace? {
        _ = flareTick
        guard FlareCall.isOffered(isSeated: callSeated, status: roomStatus),
            let selfUserId = store.selfUserId
        else { return nil }
        let me = store.participants.first { $0.userId == selfUserId }
        let identity = GridPresence.rosterColor(wireColor: me?.color ?? "", userId: selfUserId)
        return FlareCallFace(
            color: ground.rosterColor(identity),
            initial: PersonName.initial(of: me?.displayName ?? ""),
            holding: call.heldSince != nil,
            resting: call.isResting(at: Date().timeIntervalSinceReferenceDate),
            fillOverride: chrome.callFillOverride)
    }

    /// A finger came down on the call key: the hold starts, and calls at half a second (F3).
    private func callDown() {
        let now = Date().timeIntervalSinceReferenceDate
        call.holdBegan(at: now)
        guard call.heldSince != nil else { return }
        callHold?.cancel()
        callHold = Task { @MainActor in
            try? await Task.sleep(for: .seconds(FlareCall.holdSeconds))
            guard !Task.isCancelled else { return }
            if call.holdTicked(at: Date().timeIntervalSinceReferenceDate) == .send {
                sendFlare()
            }
        }
    }

    /// The finger lifted, or the hold-slide left the key. The hold-slide's early release only
    /// cancels; the standing fan's plain tap teaches the hold (F3).
    private func callUp(fromSlide: Bool) {
        callHold?.cancel()
        callHold = nil
        if fromSlide {
            call.cancel()
            return
        }
        switch call.holdEnded(at: Date().timeIntervalSinceReferenceDate) {
        case .send: sendFlare()
        case .hint: notice.post(.flareHoldHint)
        case .none: break
        }
    }

    /// VoiceOver, Switch Control or Voice Control: activation calls at once (F3).
    private func callActivate() {
        if call.activate(at: Date().timeIntervalSinceReferenceDate) == .send { sendFlare() }
    }

    /// The hold ends without a call: the key left (F2), or the room turned.
    private func cancelCall() {
        callHold?.cancel()
        callHold = nil
        call.cancel()
    }

    /// Call the room (F4, F5): the cursor's square and direction, or the other direction when
    /// no word runs this way. Nothing moves here; the fan closes as a fire closes it; one
    /// light haptic, and the quiet line says where the room was called.
    private func sendFlare() {
        withAnimation(reduceMotion ? nil : .crossyChrome) {
            fan.called(holding: fan.phase == .heldOpen)
        }
        call(FlareCall.target(selection: model.selection, puzzle: puzzle, clues: clues))
    }

    /// The call itself, from the call key or from a clue's menu (design/solve/ASKING.md A7). Where
    /// somebody of the room is away, the line that says the room was called has their faces (A8).
    private func call(_ target: GridSelection) {
        store.flare(cell: target.cell, direction: target.isAcross ? .across : .down)
        SolveHaptics.shared.play(.flareSent)
        let word = FlareWord.through(
            cell: target.cell, isAcross: target.isAcross, puzzle: puzzle, clues: clues)
        flareTick &+= 1
        let away = AskPeople.away(
            roster: rosterMembers, departed: store.departed, selfUserId: store.selfUserId)
        if let clue = word.clue, canAsk, !away.isEmpty {
            notice.post(.roomCalled(label: word.spokenName, clue: clue.ref, away: away))
        } else {
            notice.post(.flareSent(label: word.spokenName))
        }
    }

    // MARK: - Asking about a clue (design/solve/ASKING.md)

    /// Whether this person has the menus of the clues now (A4).
    private var canAsk: Bool {
        askRoom != nil && AskPeople.isOffered(isSeated: callSeated, status: roomStatus)
    }

    private var askPeople: AskPeople {
        AskPeople.of(roster: rosterMembers, crews: askRoom?.crews ?? [], selfUserId: store.selfUserId)
    }

    /// The menu of a clue, or nil where it has none now.
    private func askMenu(_ clue: ClueEntry, people: AskPeople) -> AskMenu? {
        guard canAsk else { return nil }
        let isResting = call.isResting(at: Date().timeIntervalSinceReferenceDate)
        return AskMenu(clue: clue, people: people, isResting: isResting)
    }

    /// What holding a square of the board does (A1), or nil where nobody can be asked.
    private var boardHold: BoardHold? {
        guard canAsk else { return nil }
        let (people, isAcross) = (askPeople, model.selection.isAcross)
        guard !people.isEmpty else { return nil }
        return BoardHold(
            held: { cell in
                HeldSquare.clue(at: cell, isAcross: isAcross, clues: clues)
                    .flatMap { askMenu($0, people: people) }
                    .map { HeldSquare(cell: cell, menu: $0) }
            },
            onOpen: { square in
                dismissTransients()
                actInRoom()
                model.jump(to: square.selection)
            },
            onChoose: chooseFromMenu)
    }

    /// The named action on the clue bar and in the clue list (A5).
    private var clueAsking: ClueAsking? {
        guard canAsk, !askPeople.isEmpty else { return nil }
        return ClueAsking { clue in
            guard let menu = askMenu(clue, people: askPeople) else { return }
            dismissTransients()
            askByName = AskMenuRequest(menu: menu)
        }
    }

    /// One press does one thing (A6). The menu has closed itself.
    private func chooseFromMenu(_ choice: AskMenu.Choice, about clue: ClueEntry) {
        switch choice {
        case .everyone:
            guard call.activate(at: Date().timeIntervalSinceReferenceDate) == .send else { return }
            call(AskPeople.called(clue, from: model.selection, filled: filledCells))
        case .person(let id):
            let people = askPeople
            guard let askRoom, let person = (people.room + people.crews).first(where: { $0.userId == id })
            else { return }
            Task { await askRoom.ask(person, about: clue.ref) }
        }
    }

    /// The line that says somebody asked, and where a menu asked for by name opens: on the clue bar.
    private func askLayer(layout: SolveLayout) -> some View {
        ZStack {
            if !opening && postGame.keepsTheSlot, let asked = askLineShowing {
                askLineView(asked, layout: layout).accessibilitySortPriority(0.5)
            } else if !opening, boardOnScreen, let tile = barTile(layout: layout) {
                BarTileView(tile: tile, ground: ground, slotType: layout.slotType) { press(tile) }
                    .accessibilitySortPriority(0.5)
                    .transition(.opacity)
            }
            #if os(iOS)
                AskMenuButton(
                    request: askByName, ground: ground, avatars: avatarCache, onChoose: chooseFromMenu
                )
                .allowsHitTesting(false)
                .accessibilityHidden(true)
                .frame(width: layout.clueSlot.width, height: layout.clueSlot.height)
                .position(x: layout.clueSlot.midX, y: layout.clueSlot.midY)
            #endif
        }
        .animation(.easeOut(duration: FlareBook.reducedFadeSeconds), value: askRoom?.line)
    }

    /// Whoever asked, on each clue (A11). It goes the instant the clue is filled in on this board (A13).
    private func askMarks(filled: Set<Int>) -> [String: AskMark] {
        guard let askRoom, roomStatus == .ongoing, !askRoom.book.asks.isEmpty else { return [:] }
        return askRoom.book.marks(clues: clues, filled: filled, roster: rosterMembers)
    }

    /// The line that says somebody asked, whole, on its turn (A14).
    private var askLineShowing: AskLine.Showing? {
        guard roomStatus == .ongoing, let line = askRoom?.line, line.isWhole, isAskLineFree else { return nil }
        return line.showing
    }

    /// What is small at the bar's end of a call or an ask, or of having gone to one (A25, F10): the call first. It
    /// keeps its end of the bar while the list opens, so that the clue's words stay where they are.
    private func barTile(layout: SolveLayout) -> BarTile? {
        guard roomStatus == .ongoing, aroundPicked == nil, !isBarSaying else { return nil }
        return flareLine.map { callTile($0, layout: layout) } ?? askTile(layout: layout)
    }

    private func callTile(_ line: FlareLine, layout: SolveLayout) -> BarTile? {
        if case .back(let from) = line.action { return backTile(to: from, layout: layout) }
        guard flareWhole == nil, flares.showing?.went == nil else { return nil }
        let callers = line.callers.reversed().map { roomMember($0.userId) }
        return BarTile(
            .people(callers), tag: line.tag, label: line.actionLabel ?? line.announcement,
            leads: line.action != .none, slot: lineSlot(layout), type: layout.slotType)
    }

    private func askTile(layout: SolveLayout) -> BarTile? {
        guard let line = askRoom?.line, !line.isWhole, let showing = line.showing else { return nil }
        if let went = showing.went { return backTile(to: went.from, layout: layout) }
        let label = Copy.asking.asked(
            names: AskMark(people: showing.people).names, label: showing.clue.spokenName)
        return BarTile(
            .people(showing.people), tag: showing.clue.tag, more: line.more, label: label, slot: lineSlot(layout),
            type: layout.slotType)
    }

    private func backTile(to left: GridSelection, layout: SolveLayout) -> BarTile? {
        clues.clue(at: left.cell, isAcross: left.isAcross).map {
            BarTile(
                .back, tag: $0.tag, label: Copy.room.flare.back(label: $0.spokenName), slot: lineSlot(layout),
                type: layout.slotType)
        }
    }

    private func press(_ tile: BarTile) {
        if flareLine != nil { performFlareLine() } else if tile.face == .back { pressAskLine() } else { openAskLine() }
    }

    /// It moves no cursor.
    private func openAskLine() {
        dismissTransients()
        askRoom?.openLine()
    }

    /// Nobody else's line is in the clue bar's place, and the board is on the screen.
    private var isAskLineFree: Bool { flareLine == nil && aroundPicked == nil && !clueBar.isSaying && boardOnScreen }

    private func askLineView(_ asked: AskLine.Showing, layout: SolveLayout) -> some View {
        let action = askRoom?.lineAction(selection: model.selection, filled: filledCells) ?? .none
        return AskLineView(
            showing: asked, leadsThere: action != .none, ground: ground, slotType: layout.slotType,
            size: lineSlot(layout).size, onPress: pressAskLine, onDismiss: { askRoom?.dismiss(asked.clue.ref) }
        )
        .position(x: lineSlot(layout).midX, y: lineSlot(layout).midY)
        .transition(.opacity)
    }

    private func pressAskLine() {
        guard let target = askRoom?.pressLine(selection: model.selection, filled: filledCells) else { return }
        dismissTransients()
        around.close()
        model.jump(to: target)
    }

    private func receiveAsk(_ notice: AskedNotice) {
        let room = AskContext(
            clues: clues, filled: filledCells, roster: rosterMembers, isOngoing: roomStatus == .ongoing)
        if let said = askRoom?.receive(notice, in: room) { announce(said) }
    }

    /// Pressed its way here by an ask, and the room has its board: the cursor goes to the clue as if the
    /// reader had put it there (A18). A finished room opens as one, and says nothing (A19).
    private func landOnClue() {
        guard askLandingIsReady, let landing = askRoom?.takeLanding(clues: clues, filled: filledCells),
            roomStatus == .ongoing
        else { return }
        dismissTransients()
        around.close()
        chrome.pourBackMeltUnlessDragging(animated: !reduceMotion)
        model.jump(to: landing.at)
        if let clue = landing.filled { askRoom?.arrived(onFilled: clue.ref, label: clue.spokenName) }
    }

    private var askLandingIsReady: Bool {
        askRoom?.landing != nil && !opening && store.welcomes > 0 && !(clues.across + clues.down).isEmpty
    }

    private func askObservers(_ content: some View) -> some View {
        content
            .onChange(of: arrivedAsks) { _, arrived in
                guard !arrived.isEmpty else { return }
                arrivedAsks = []
                arrived.forEach(receiveAsk)
            }
            // What waits here is in no snapshot, so it is read after each (A15).
            .task(id: store.welcomes) { if store.welcomes > 0 { await askRoom?.refresh() } }
            .onChange(of: isAskLineFree, initial: true) { _, isFree in askRoom?.freeLine(isFree) }
            .onChange(of: askLandingIsReady, initial: true) { landOnClue() }
            .onChange(of: chrome.heldSquare) { _, held in
                guard let held, let hold = boardHold, let square = hold.held(held.cell) else { return }
                hold.onOpen(square)
                if let choice = held.choice { hold.onChoose(choice, square.menu.clue) }
            }
            // The puzzle ended under a menu asked for by name (A4).
            .onChange(of: canAsk) { _, can in if !can { askByName = nil } }
            // Being on a clue and leaving it, or the room, ends an ask that found it filled in (A13).
            .onChange(of: askStandsOn, initial: true) { _, clue in askRoom?.stand(on: clue) }
            .onDisappear { askRoom?.leave() }
            .onChange(of: askMarks(filled: filledCells)) { _, marks in askRoom?.keepLine(marks) }
            .onChange(of: clues, initial: true) { _, clues in readBoardForAsks(clues) }
            // Their pictures are in hand before a menu has to draw them.
            .task(id: askPictures) { for url in askPictures { avatarCache.load(url) } }
    }

    /// The clue the reader is on, once there is a board to be on.
    private var askStandsOn: ClueName? {
        guard !opening, store.welcomes > 0 else { return nil }
        return clues.current(for: model.selection)?.ref
    }

    /// An ask says whether its clue is filled in, by this room's own live board (A6).
    private func readBoardForAsks(_ clues: ClueBook) {
        askRoom?.isFilled = { [store] name in
            clues.entry(name).map { $0.cells.allSatisfy { store.renderValue($0) != nil } }
        }
    }

    private var askPictures: [String] {
        guard askRoom != nil else { return [] }
        let people = askPeople
        return (people.room + people.crews).compactMap(\.avatarUrl)
    }

    // MARK: - The instrument

    /// The deck and the verb row as one object (17.1b): the letter rows (or a deck-less
    /// state's words) and the verb row, which carries the reaction key in every state
    /// and the verb keys while the deck stands. One container, so the room's entrance
    /// moves it whole; status and seat changes inside it settle on the chrome spring.
    /// The verb row stands outside the letter rows' dismissal gesture, so a touch on the
    /// fan is the fan's alone. A check vote waits for the fan, and then turns all of it into
    /// two keys.
    private func instrument(
        layout: SolveLayout, status: RoomStatus, spectating: Bool
    ) -> some View {
        ZStack {
            deckZone(layout: layout, status: status, spectating: spectating)
                .simultaneousGesture(TapGesture().onEnded { dismissTransients() })
            ReactionKeyFan(
                fan: $fan, ground: ground, layout: layout,
                showsVerbKeys: status == .ongoing && !spectating,
                isAcross: model.selection.isAcross,
                isPencilOn: model.isPencilOn,
                onVerb: pressVerb,
                onFire: fireReaction,
                call: callFace,
                onCallDown: callDown,
                onCallUp: callUp,
                onCallActivate: callActivate)
        }
        .overlay {
            // Among verbs in two rows, its place is the open fan's.
            if status == .ongoing, !spectating, let place = layout.places?.keysButton,
                !(fan.isOpen && layout.verbBlock != nil)
            {
                KeysButton(place: place, areShown: layout.hasLetters, ground: ground) { tellKeys(.button) }
                    .transition(.opacity)
            }
        }
        .animation(reduceMotion ? nil : .crossyChrome, value: status)
        .animation(reduceMotion ? nil : .crossyChrome, value: spectating)
        // A held Backspace (17.6) stops when the deck stops being the deck: a terminal
        // status, a seat change, a vote's two keys, the clue list over it, the fan opening,
        // the app resigning active, the room leaving.
        .onChange(of: deckTakesHold(status: status, spectating: spectating)) { _, holds in
            if !holds { backspaceRepeat.cancel() }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase != .active { backspaceRepeat.cancel() }
        }
        .onDisappear { backspaceRepeat.cancel() }
        // A scripted deck touch (evidence only): the deck's own press and release.
        .onChange(of: chrome.deckTouchRequest) { _, _ in
            let touch = chrome.deckTouch
            if touch.down { pressDeck(touch.key) } else { releaseDeck(touch.key) }
        }
    }

    /// A square of the board at the finger's going up.
    private func placeCursor(_ cell: Int) {
        dismissTransients()
        actInRoom()
        model.tap(cell: cell)
        pen.ask(cell)
        if isWide { tellKeys(.fingerOnBoard) }
    }

    /// The person did something in the room: whatever stands over the clue makes way for it (A27).
    private func actInRoom() {
        if flares.isWhole { withAnimation(flareFade) { flares.act() } }
        askRoom?.act()
        goOnFromMessage()
        clueBar.act()
    }

    /// A letter-row key at touch-down. A press is intent (DESIGN.md §4): panels yield
    /// at touch-down (the deck presses on first contact), the letter still lands.
    /// Backspace arms its repeat (17.6); any other key, a second finger, ends a held one.
    private func pressDeck(_ key: DeckKey) {
        keyTurn.press()
        dismissTransients()
        around.close()
        actInRoom()
        model.press(key)
        if key == .backspace {
            backspaceRepeat.down { model.repeatBackspace() }
        } else {
            backspaceRepeat.cancel()
        }
    }

    private func releaseDeck(_ key: DeckKey) {
        if key == .backspace { backspaceRepeat.up() }
    }

    /// Whether the letter rows stand free for a held key: nothing covers them and
    /// nothing has replaced them.
    private func deckTakesHold(status: RoomStatus, spectating: Bool) -> Bool {
        status == .ongoing && !spectating && !fan.isOpen
            && !chrome.isBrowserOpen
    }

    /// The letter rows' frame by state (design/solve/UX.md, states without the deck):
    /// the three letter rows mid-solve; the Watching words or the abandoned notice in
    /// the same frame; nothing at completion (the board keeps its frame, nothing
    /// reflows). The verb row is the instrument's other half (ReactionKeyFan).
    /// A terminal status retires the deck for everyone, spectator or not
    /// (RoomTerminal.deckRetired): mutations were already refused by the store and
    /// InputActions, this is the rendered truth.
    @ViewBuilder
    private func deckZone(layout: SolveLayout, status: RoomStatus, spectating: Bool) -> some View {
        switch status {
        case .completed:
            EmptyView()
        case .abandoned:
            abandonedZone
                .frame(width: layout.words.width, height: layout.words.height)
                .position(x: layout.words.midX, y: layout.words.midY)
                .transition(.opacity)
        case .ongoing:
            if spectating {
                watchingZone
                    .frame(width: layout.words.width, height: layout.words.height)
                    .position(x: layout.words.midX, y: layout.words.midY)
                    .transition(.opacity)
            } else if layout.hasLetters {
                KeyDeck(
                    ground: ground, metrics: layout.metrics,
                    isRebusActive: model.isRebusActive,
                    onPress: pressDeck,
                    onRelease: releaseDeck
                )
                .frame(width: layout.letterDeck.width, height: layout.letterDeck.height)
                .position(x: layout.letterDeck.midX, y: layout.letterDeck.midY)
                // The instrument carries the entrance; inside it the deck only ever
                // changes in place (a seat change, a terminal status): a crossfade. A wide
                // window's letters go down as they came, and come up again.
                .modifier(LettersGoWhole(isOn: layout.places != nil))
                .transition(layout.places == nil || reduceMotion ? .opacity : .offset(y: Self.lettersDrop))
            }
        }
    }

    /// Farther than a wide window's letters have to go to be out of it.
    private static let lettersDrop: CGFloat = 320

    /// The verb row's keys (design/solve/UX.md): previous and next are the word
    /// steps the old chevrons and the board's swipes take; the direction bar is the
    /// same act as tapping the current cell. The reaction key is the fan's own.
    private func pressVerb(_ verb: VerbKey) {
        // A press is intent (DESIGN.md §4): panels yield at touch-down.
        // A second finger on another key ends a held Backspace.
        backspaceRepeat.cancel()
        dismissTransients()
        around.close()
        actInRoom()
        switch verb {
        case .previousClue:
            model.swipe(.previousWord)
        case .nextClue:
            model.swipe(.nextWord)
        case .direction:
            // The axis toggle. With a rebus entry open it writes the entry first, then
            // turns (design/solve/REBUS.md R13); a tap on the square would keep the entry.
            model.swipe(.toggleDirection)
        case .pencil:
            model.togglePencil()
        case .react:
            break
        }
    }

    /// The abandoned room (EXPERIENCE.md: terminal and quiet): the board freezes
    /// with a one-line notice, nothing else. Browsing stays live above.
    private var abandonedZone: some View {
        Text(verbatim: Copy.room.ended)
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(Color(rgb: ground.tokens.number))
            .frame(maxWidth: .infinity)
    }

    /// The spectator edge (EXPERIENCE.md Watching): the full live room, read-only,
    /// one affordance. The deck leaves; the words are plain (ID-5).
    private var watchingZone: some View {
        // In a wide window there is one row for it.
        ViewThatFits(in: .vertical) {
            VStack(spacing: 10) { watchingWords }
            HStack(spacing: 16) { watchingWords }
        }
    }

    private var watchingWords: some View {
        Group {
            Text(verbatim: Copy.room.spectator.status)
                .font(.system(size: 13, weight: .medium))
                .foregroundStyle(Color(rgb: ground.tokens.number))
                .fixedSize()
            Button(action: onJoinIn) {
                Text(verbatim: Copy.room.spectator.joinIn)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .frame(maxWidth: .infinity)
                    .frame(height: 46)
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .modifier(ChromeGlassSurface(cornerRadius: 23))
            .says(.joinIn(notice.gameId), in: notice.places)
        }
    }
}

/// The instrument as the clue list covers it (17.4): masked below the list's moving
/// bottom edge, and deaf to touches while the list is open. `coverBottom` nil is the
/// list at rest: the instrument stands whole.
private struct CoveredByList: ViewModifier {
    let coverBottom: CGFloat?

    // One structure in both states, so opening the list never resets the deck's
    // own state (a branch here would swap the instrument's identity).
    func body(content: Content) -> some View {
        content
            .mask(alignment: .top) {
                Rectangle().padding(.top, max(0, coverBottom ?? 0))
            }
            .allowsHitTesting(coverBottom == nil)
            // Covered keys are gone for VoiceOver too, not only for fingers.
            .accessibilityHidden(coverBottom != nil)
    }
}
