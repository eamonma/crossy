// Puzzles, the library tab: the caller's puzzles from GET /puzzles, newest
// first, cursor-paginated, the RoomsScreen grammar exactly (title in the scroll,
// paper cards, pull to refresh, quiet state lines). Each card's one action starts a
// fresh game from that upload (POST /games, the replay-without-reupload path; the web
// gallery mirrors it): on success the composition root pushes the created room, the
// same navigation an opened room card takes. Open a file, at the top, adds another (Files/).
//
// The screen owns scroll, paging, states, and per-card start progress; it reaches the
// network only through the two injected closures (AD-2: CrossyUI sees neither
// CrossyAPI nor the protocol twins, the composition root adapts both). A start
// resolves to the created gameId or an ArrivalFailure; success is handed up so the
// root does the push, a failure reads inline on the card and the card recovers.

import CrossyCopy
import CrossyDesign
import Foundation
import SwiftUI

/// One page of puzzles as the screen consumes it (the RoomsPage pattern): rows plus
/// the `before` cursor for the next page, nil when this page ended the list
/// (PROTOCOL.md §12 pagination, already digested by the composition root).
public struct PuzzlesPage: Equatable, Sendable {
    public let puzzles: [PuzzleCardModel]
    public let nextBefore: String?

    public init(puzzles: [PuzzleCardModel], nextBefore: String?) {
        self.puzzles = puzzles
        self.nextBefore = nextBefore
    }
}

/// A puzzle to bring somebody to: the one Play in Crossy named, in the browser extension, or the one from a file
/// they opened. Each is its own, so the same puzzle twice is shown twice.
public struct PuzzleToShow: Equatable, Sendable {
    let puzzleId: String
    private let ask = UUID()

    public init(puzzleId: String) { self.puzzleId = puzzleId }
}

public struct PuzzlesScreen: View {
    private let loadPage: (String?) async -> Result<PuzzlesPage, ArrivalFailure>
    /// Start a game from a puzzle: `POST /games` behind the seam, resolving to the
    /// created gameId on success. The screen owns the in-flight and failure state;
    /// the root does the navigation with the returned id.
    private let startGame: (PuzzleCardModel) async -> Result<String, ArrivalFailure>
    /// The created room, handed to the composition root to push (the RoomsScreen
    /// onOpenRoom shape: navigation is the root's, not the screen's).
    private let onOpenRoom: (String) -> Void
    /// Scrolled to and briefly ringed, so the solver sees which puzzle to start (D22, the web's `?play=`).
    /// The start stays a manual tap; adding a puzzle never creates a game.
    private let toShow: PuzzleToShow?
    /// The library's remembered count (docs/design/loading.md, rule 4): read once for the
    /// first load's blank cards, written when a load lands.
    private let listShapes: ListShapeStore
    /// The account's crews, for who a new game is with (PROTOCOL.md section 12d). Nil, or somebody
    /// with nobody to choose between, starts a game as before crews: at once, with its link.
    private let crews: CrewsOnPuzzles?
    /// Asking Slop for a puzzle, or the way back to one being made (PROTOCOL.md section 12e).
    private let slop: SlopOnPuzzles?
    /// Adding puzzles from files.
    private let files: FilesOnPuzzles?
    /// To the Studio, for an account that has it (design/studio/PHONE.md). Nil draws nothing.
    private let onStudio: (() -> Void)?

    @Environment(\.gridGround) private var ground
    /// The puzzle whose New game sheet is up.
    @State private var choosing: PuzzleCardModel?
    /// The room that sheet started, opened once the sheet has gone, so it grows out of the card.
    @State private var startedRoom: (gameId: String, puzzleId: String, isForCrew: Bool)?
    @State private var list = PagedList<PuzzleCardModel>()
    /// The puzzleId whose `POST /games` is currently out; nil when none. One start at
    /// a time is enough (a person taps one card), and it keeps the disabled control
    /// unambiguous.
    @State private var starting: String?
    /// A per-card inline failure sentence, keyed by puzzleId; cleared when that card
    /// is tapped again.
    @State private var startFailures: [String: String] = [:]
    /// The card that is ringed, for a beat; nil when none.
    @State private var highlighted: String?
    /// The last puzzle shown, so a re-render never re-scrolls (the web's consume-once).
    @State private var shown: PuzzleToShow?
    /// The phone's file chooser is up.
    @State private var isChoosingFile = false
    /// The puzzle a press named is not in this account's library, read to its end.
    @State private var missing = false
    /// How many blank cards the first load draws, read once when the screen is born.
    @State private var blankCount: Int
    @State private var width: CGFloat = 0
    /// A card is a line of words and a button, and past this width the two are too far apart to read as one.
    private static let twoColumnsFrom: CGFloat = 680

    public init(
        loadPage: @escaping (String?) async -> Result<PuzzlesPage, ArrivalFailure>,
        startGame: ((PuzzleCardModel) async -> Result<String, ArrivalFailure>)? = nil,
        onOpenRoom: @escaping (String) -> Void = { _ in },
        toShow: PuzzleToShow? = nil,
        listShapes: ListShapeStore = ListShapeStore(),
        crews: CrewsOnPuzzles? = nil,
        slop: SlopOnPuzzles? = nil,
        files: FilesOnPuzzles? = nil,
        onStudio: (() -> Void)? = nil
    ) {
        self.onStudio = onStudio
        self.crews = crews
        self.slop = slop
        self.files = files
        self.loadPage = loadPage
        self.startGame = startGame ?? { _ in .failure(ArrivalFailure(code: nil)) }
        self.onOpenRoom = onOpenRoom
        self.toShow = toShow
        self.listShapes = listShapes
        _blankCount = State(initialValue: listShapes.puzzlesCount())
    }

    public var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    titleLine
                        .padding(.top, 8)
                        .padding(.bottom, 8)
                        .id(Self.top)

                    #if os(iOS)
                        if let slop, slop.slop.hasRow { SlopRow(on: slop) }
                    #endif

                    if let files = files?.files {
                        OpenFileRow(files: files) { isChoosingFile = true }
                        if let news = files.news { FileNewsCard(news: news, files: files) }
                    }

                    if missing { ListNote(Copy.puzzles.intent.missing, ground: ground) }

                    if !list.loaded {
                        // The first load (docs/design/loading.md): as many blank cards as the
                        // library held last visit, at the loaded card's own frame and gap, so
                        // the uploads land where the cards stand. One element for VoiceOver,
                        // one sentence. A remembered zero draws nothing.
                        if blankCount > 0 {
                            VStack(alignment: .leading, spacing: 10) {
                                ForEach(0..<blankCount, id: \.self) { _ in
                                    PuzzleCard.loading(ground: ground)
                                }
                            }
                            .loadingRegion(Copy.puzzles.loading)
                        }
                    } else if let failure = list.failure {
                        if list.rows.isEmpty {
                            stateLine(failure.sentence)
                        } else {
                            ListNote(failure.sentence, ground: ground)
                        }
                    } else if list.rows.isEmpty {
                        stateLine(Copy.puzzles.empty)
                    }

                    if width >= Self.twoColumnsFrom {
                        LazyVGrid(
                            columns: Array(repeating: GridItem(.flexible(), spacing: 10, alignment: .top), count: 2),
                            spacing: 10
                        ) { cards }
                    } else {
                        cards
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
            }
            .refreshable { await read(proxy) }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .modifier(SlopWatch(slop: slop?.slop))
            .pageHeading(crews?.model.places)
            .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
            .task { await read(proxy) }
            // Wherever in the list they are, and whatever was added beside it.
            .onChange(of: hasRefusals) { _, has in
                if has { withAnimation(.easeInOut) { proxy.scrollTo(Self.top, anchor: .top) } }
            }
            .onChange(of: toShow) { _, asked in if asked != nil { Task { await read(proxy) } } }
            .modifier(PuzzleFileChooser(on: files, isUp: $isChoosingFile))
            .sheet(item: $choosing, onDismiss: openStarted) { puzzle in
                if let crews {
                    NewGameSheet(puzzle: puzzle, crews: crews.model, next: crews.next) { gameId, isForCrew in
                        startedRoom = (gameId, puzzle.id, isForCrew)
                        choosing = nil
                    }
                }
            }
            .onChange(of: choosing) { crews?.onSheet(choosing != nil) }
        }
    }

    private var cards: some View {
        ForEach(list.rows) { puzzle in
            PuzzleCard(
                model: puzzle,
                ground: ground,
                showsBlocks: crews?.model.isOn == true,
                starting: starting == puzzle.id,
                failure: startFailures[puzzle.id],
                onStart: { newGame(puzzle) }
            )
            .modifier(PuzzleRoomSource(zoom: crews?.zoom, puzzleId: puzzle.id))
            .modifier(PlayWithMenu(crews: crews, puzzle: puzzle) { whom in
                Task { await start(puzzle, with: whom) }
            })
            .id(puzzle.id)
            .overlay {
                if highlighted == puzzle.id {
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .strokeBorder(
                            Color(rgb: ground.tokens.ink), lineWidth: 2)
                        .transition(.opacity)
                }
            }
            .onAppear {
                if puzzle.id == list.rows.last?.id {
                    Task { await list.loadMore(page) }
                }
            }
        }
    }

    /// Read the list again, and show the puzzle somebody is to be brought to, once. It was added a moment ago or
    /// long ago, so the list is read as far down as it is; one this account does not have (foreign, deleted,
    /// stale) is said to be missing. A list that could not be read says that instead, and the next reading that
    /// lands shows the puzzle.
    private func read(_ proxy: ScrollViewProxy) async {
        missing = false
        let asked = toShow == shown ? nil : toShow
        guard await list.reload(reaching: asked?.puzzleId, page) else { return }
        // The next first load draws this many, zero included (rule 4).
        listShapes.remember(puzzles: list.rows.count)
        guard let asked, asked != shown else { return }
        shown = asked
        await show(asked.puzzleId, proxy)
    }

    private func show(_ puzzleId: String, _ proxy: ScrollViewProxy) async {
        guard list.has(puzzleId) else {
            missing = true
            withAnimation(.easeInOut) { proxy.scrollTo(Self.top, anchor: .top) }
            return
        }
        if !hasRefusals { withAnimation(.easeInOut) { proxy.scrollTo(puzzleId, anchor: .center) } }
        withAnimation { highlighted = puzzleId }
        try? await Task.sleep(for: .seconds(1.8))
        if highlighted == puzzleId { withAnimation { highlighted = nil } }
    }

    /// What is said at the top of a file that was not added is read before its neighbours are looked at.
    private var hasRefusals: Bool { files?.files.news?.hasRefusals == true }

    private static let top = "top"

    /// The title, and beside it the way to the puzzles somebody makes: a button of the system's, as an app's own
    /// top bar has one, in the glass of the bars it leads to.
    private var titleLine: some View {
        HStack(spacing: 12) {
            Text(verbatim: Copy.shell.nav.puzzles)
                .font(.system(size: 32, weight: .bold))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .pageTitle(crews?.model.places)
            if let onStudio {
                Spacer(minLength: 0)
                Button(action: onStudio) {
                    Text(verbatim: Copy.shell.nav.studio)
                        .font(.body.weight(.medium))
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                        .lineLimit(1)
                        // As tall as the back button of the page it opens.
                        .padding(.horizontal, 4)
                        .frame(minHeight: 30)
                }
                .modifier(BarButton())
                .dynamicTypeSize(...DynamicTypeSize.accessibility1)
                .accessibilityIdentifier("open-studio")
            }
        }
    }

    /// The system's button for a bar: glass where there is glass.
    private struct BarButton: ViewModifier {
        func body(content: Content) -> some View {
            #if os(iOS)
                if #available(iOS 26.0, *) {
                    content.buttonStyle(.glass)
                } else {
                    content.buttonStyle(.bordered).buttonBorderShape(.capsule)
                }
            #else
                content
            #endif
        }
    }

    private func stateLine(_ sentence: String) -> some View {
        Text(verbatim: sentence)
            .font(.system(size: 14))
            .foregroundStyle(Color(rgb: ground.tokens.number))
            .frame(maxWidth: .infinity, alignment: .center)
            .multilineTextAlignment(.center)
            .padding(.top, 48)
    }

    // MARK: - Who a new game is with

    /// New game on a card: at once where there is nobody to choose between, else the sheet.
    private func newGame(_ puzzle: PuzzleCardModel) {
        if let crews, crews.hasChoice { choosing = puzzle } else { Task { await start(puzzle) } }
    }

    private func openStarted() {
        guard let started = startedRoom else { return }
        startedRoom = nil
        crews?.onStarted(started.gameId, started.puzzleId, started.isForCrew)
    }

    /// Start from a card's own menu, with no sheet. A failure reads on the card.
    private func start(_ puzzle: PuzzleCardModel, with whom: NewGameModel.Whom) async {
        guard let crews, starting == nil else { return }
        starting = puzzle.id
        startFailures[puzzle.id] = nil
        defer { starting = nil }
        let game = NewGameModel(puzzleId: puzzle.id, crews: crews.model, next: crews.next)
        if let gameId = await game.start(with: whom) {
            crews.onStarted(gameId, puzzle.id, whom != .anyone)
        } else {
            startFailures[puzzle.id] = game.problem
        }
    }

    // MARK: - Start a game (POST /games; the create-flow slice, closed)

    /// Start a fresh game from one puzzle: mark the card in flight, clear any prior
    /// failure on it, then run the injected create. Success hands the created gameId
    /// to the root, which pushes the room the same way an opened card does; a failure
    /// stays on the list and reads inline on the card (a toast would be noise), keyed
    /// on the §12 code. A second tap while one start is out is a no-op (the button is
    /// already disabled, this guards the closure too).
    private func start(_ puzzle: PuzzleCardModel) async {
        guard starting == nil else { return }
        starting = puzzle.id
        startFailures[puzzle.id] = nil
        defer { starting = nil }
        switch await startGame(puzzle) {
        case .success(let gameId):
            onOpenRoom(gameId)
        case .failure(let arrivalFailure):
            startFailures[puzzle.id] = ArrivalCopy.puzzleStartFailure(
                forCode: arrivalFailure.code)
        }
    }

    // MARK: - Paging (the RoomsScreen contract, verbatim)

    private func page(_ before: String?) async -> Result<PagedList<PuzzleCardModel>.Page, ArrivalFailure> {
        await loadPage(before).map { .init(rows: $0.puzzles, nextBefore: $0.nextBefore) }
    }
}

// MARK: - Crews on the library

/// What Puzzles needs to offer the account's crews, and where a started room goes.
public struct CrewsOnPuzzles {
    let model: CrewsModel
    /// What a crew's page or a finish asked the next game for.
    let next: NextGame?
    /// Where a started room grows from: the card of its puzzle.
    let zoom: RoomZoomSource?
    let onStarted: (_ gameId: String, _ puzzleId: String, _ isForCrew: Bool) -> Void
    /// The New game sheet went up or down.
    let onSheet: (Bool) -> Void

    @MainActor public init(
        model: CrewsModel, next: NextGame?, zoom: RoomZoomSource?,
        onStarted: @escaping (_ gameId: String, _ puzzleId: String, _ isForCrew: Bool) -> Void,
        onSheet: @escaping (Bool) -> Void
    ) {
        self.model = model
        self.next = next
        self.zoom = zoom
        self.onStarted = onStarted
        self.onSheet = onSheet
    }

    /// There is somebody to choose besides anyone with the link.
    @MainActor var hasChoice: Bool { model.hasChoice(for: next) }
}

/// Stamps a puzzle's card as what its room grows out of.
private struct PuzzleRoomSource: ViewModifier {
    let zoom: RoomZoomSource?
    let puzzleId: String

    func body(content: Content) -> some View {
        content.modifier(RoomZoomSourceMark(source: zoom, id: RoomZoomSource.sourceID(forPuzzle: puzzleId)))
    }
}

/// A long press on a puzzle: the crews on the spot, and one press starts the game.
private struct PlayWithMenu: ViewModifier {
    let crews: CrewsOnPuzzles?
    let puzzle: PuzzleCardModel
    let onStart: (NewGameModel.Whom) -> Void

    func body(content: Content) -> some View {
        if let crews, crews.hasChoice {
            content.contextMenu { items(crews) }
        } else {
            content
        }
    }

    @ViewBuilder private func items(_ crews: CrewsOnPuzzles) -> some View {
        let game = NewGameModel(puzzleId: puzzle.id, crews: crews.model, next: crews.next)
        Section(Copy.crews.newGame.with) {
            ForEach(game.choices) { choice in
                Button { onStart(choice.whom) } label: { Label(choice.title, systemImage: "person.3") }
            }
            Button { onStart(.anyone) } label: { Label(Copy.crews.newGame.anyone, systemImage: "link") }
        }
    }
}
