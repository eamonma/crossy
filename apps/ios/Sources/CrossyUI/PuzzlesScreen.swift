// Puzzles, the library tab: the caller's uploaded puzzles from GET /puzzles, newest
// first, cursor-paginated, the RoomsScreen grammar exactly (title in the scroll,
// paper cards, pull to refresh, quiet state lines). Each card's one action starts a
// fresh game from that upload (POST /games, the replay-without-reupload path; the web
// gallery mirrors it): on success the composition root pushes the created room, the
// same navigation an opened room card takes.
//
// The screen owns scroll, paging, states, and per-card start progress; it reaches the
// network only through the two injected closures (AD-2: CrossyUI sees neither
// CrossyAPI nor the protocol twins, the composition root adapts both). A start
// resolves to the created gameId or an ArrivalFailure; success is handed up so the
// root does the push, a failure reads inline on the card and the card recovers.

import CrossyCopy
import CrossyDesign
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

public struct PuzzlesScreen: View {
    private let loadPage: (String?) async -> Result<PuzzlesPage, ArrivalFailure>
    /// Start a game from a puzzle: `POST /games` behind the seam, resolving to the
    /// created gameId on success. The screen owns the in-flight and failure state;
    /// the root does the navigation with the returned id.
    private let startGame: (PuzzleCardModel) async -> Result<String, ArrivalFailure>
    /// The created room, handed to the composition root to push (the RoomsScreen
    /// onOpenRoom shape: navigation is the root's, not the screen's).
    private let onOpenRoom: (String) -> Void
    /// The puzzle a crossy://play deep link preselects (D22, the web's `?play=`): scroll to
    /// it and briefly ring it so the solver sees which upload to start. The start stays a
    /// manual tap; puzzle import never auto-creates a game.
    private let playIntent: String?
    /// The library's remembered count (docs/design/loading.md, rule 4): read once for the
    /// first load's blank cards, written when a load lands.
    private let listShapes: ListShapeStore

    @Environment(\.colorScheme) private var colorScheme
    @State private var puzzles: [PuzzleCardModel] = []
    @State private var nextBefore: String?
    @State private var exhausted = false
    @State private var loaded = false
    @State private var loadingMore = false
    @State private var failure: ArrivalFailure?
    /// The puzzleId whose `POST /games` is currently out; nil when none. One start at
    /// a time is enough (a person taps one card), and it keeps the disabled control
    /// unambiguous.
    @State private var starting: String?
    /// A per-card inline failure sentence, keyed by puzzleId; cleared when that card
    /// is tapped again.
    @State private var startFailures: [String: String] = [:]
    /// The card currently ringed by a play intent, cleared after a beat; nil when none.
    @State private var highlighted: String?
    /// The play intent already honored, so a re-render never re-scrolls (the web's
    /// consume-once), keyed by the intent's puzzleId.
    @State private var consumedIntent: String?
    /// How many blank cards the first load draws, read once when the screen is born.
    @State private var blankCount: Int

    public init(
        loadPage: @escaping (String?) async -> Result<PuzzlesPage, ArrivalFailure>,
        startGame: @escaping (PuzzleCardModel) async -> Result<String, ArrivalFailure> = { _ in
            .failure(ArrivalFailure(code: nil))
        },
        onOpenRoom: @escaping (String) -> Void = { _ in },
        playIntent: String? = nil,
        listShapes: ListShapeStore = ListShapeStore()
    ) {
        self.loadPage = loadPage
        self.startGame = startGame
        self.onOpenRoom = onOpenRoom
        self.playIntent = playIntent
        self.listShapes = listShapes
        _blankCount = State(initialValue: listShapes.puzzlesCount())
    }

    private var ground: GridGround {
        colorScheme == .dark ? .observatory : .studio
    }

    public var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    Text(verbatim: Copy.shell.nav.puzzles)
                        .font(.system(size: 32, weight: .bold))
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                        .padding(.top, 8)
                        .padding(.bottom, 8)

                    if !loaded {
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
                    } else if let failure, puzzles.isEmpty {
                        stateLine(failure.sentence)
                    } else if puzzles.isEmpty {
                        stateLine(Copy.puzzles.empty)
                    }

                    ForEach(puzzles) { puzzle in
                        PuzzleCard(
                            model: puzzle,
                            ground: ground,
                            starting: starting == puzzle.id,
                            failure: startFailures[puzzle.id],
                            onStart: { Task { await start(puzzle) } }
                        )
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
                            if puzzle.id == puzzles.last?.id {
                                Task { await loadMore() }
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
            }
            .refreshable { await reload() }
            .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
            .task {
                await reload()
                await honorIntent(proxy)
            }
            .onChange(of: playIntent) { Task { await honorIntent(proxy) } }
        }
    }

    /// Honor a crossy://play preselect once: land, scroll the named upload to center and
    /// ring it briefly so the solver sees which one to start. Reloads first when the card is
    /// missing (a just-imported puzzle is not in a cached list); an id this account does not
    /// have (foreign, deleted, stale) rings nothing and leaves the plain library.
    private func honorIntent(_ proxy: ScrollViewProxy) async {
        guard let intent = playIntent, intent != consumedIntent else { return }
        consumedIntent = intent
        if !puzzles.contains(where: { $0.id == intent }) { await reload() }
        guard puzzles.contains(where: { $0.id == intent }) else { return }
        withAnimation(.easeInOut) { proxy.scrollTo(intent, anchor: .center) }
        withAnimation { highlighted = intent }
        try? await Task.sleep(for: .seconds(1.8))
        if highlighted == intent { withAnimation { highlighted = nil } }
    }

    private func stateLine(_ sentence: String) -> some View {
        Text(verbatim: sentence)
            .font(.system(size: 14))
            .foregroundStyle(Color(rgb: ground.tokens.number))
            .frame(maxWidth: .infinity, alignment: .center)
            .multilineTextAlignment(.center)
            .padding(.top, 48)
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

    private func reload() async {
        failure = nil
        switch await loadPage(nil) {
        case .success(let page):
            puzzles = page.puzzles
            nextBefore = page.nextBefore
            exhausted = page.nextBefore == nil
            // The next first load draws this many, zero included (rule 4).
            listShapes.remember(puzzles: page.puzzles.count)
        case .failure(let arrivalFailure):
            failure = arrivalFailure
        }
        loaded = true
    }

    private func loadMore() async {
        guard !exhausted, !loadingMore, let cursor = nextBefore else { return }
        loadingMore = true
        defer { loadingMore = false }
        switch await loadPage(cursor) {
        case .success(let page):
            // An empty page is the §12 end of iteration; appending nothing and
            // stopping is exactly the cursor contract.
            puzzles.append(contentsOf: page.puzzles)
            nextBefore = page.nextBefore
            exhausted = page.puzzles.isEmpty || page.nextBefore == nil
        case .failure:
            // A failed load-more never blanks what is already on screen; pull to
            // refresh is the recovery.
            exhausted = false
        }
    }
}
