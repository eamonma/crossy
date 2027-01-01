// Home in a wide window: the list of crews and rooms at the left, what is chosen beside it, and a room over both. It
// draws `Whereabouts` and adds no rule of its own: what is beside the list is its `choice`, and the pages with the
// whole window are `over`.
//
// The two columns are the system's split view and the pages over them its navigation stack, so a room grows out of the
// picture of it and goes back into it, as it does out of a card on a phone. The crew's page, the puzzles and the pages
// over everything are handed in: they are the phone's own.

#if os(iOS)
    import CrossyCopy
    import CrossyDesign
    import SwiftUI

    /// What the list reads, and where its presses lead.
    public struct HomeWays {
        let loadPage: (String?) async -> Result<RoomsPage, ArrivalFailure>
        let onOpenRoom: (RoomCardModel, RoomOpening) -> Void
        let account: AccountIdentity?
        let crews: CrewsOnRooms?
        let asks: AskHomeModel?
        let joinZoom: JoinSheetSource?
        let zoom: RoomZoomSource?

        public init(
            loadPage: @escaping (String?) async -> Result<RoomsPage, ArrivalFailure>,
            onOpenRoom: @escaping (RoomCardModel, RoomOpening) -> Void, account: AccountIdentity?,
            crews: CrewsOnRooms?, asks: AskHomeModel?, joinZoom: JoinSheetSource?, zoom: RoomZoomSource?
        ) {
            self.loadPage = loadPage
            self.onOpenRoom = onOpenRoom
            self.account = account
            self.crews = crews
            self.asks = asks
            self.joinZoom = joinZoom
            self.zoom = zoom
        }
    }

    public struct WideHome<CrewPage: View, Puzzles: View, Page: View, Foot: View>: View {
        @Binding private var place: Whereabouts
        private let ways: HomeWays
        private let crewPage: (String) -> CrewPage
        private let puzzles: Puzzles
        private let page: (ShellPage) -> Page
        /// What stands at the foot of the list.
        private let foot: Foot

        @State private var shelf = HomeShelf()
        @State private var front = ReturnToFront()
        @State private var columns = NavigationSplitViewVisibility.all
        @FocusState private var isSearching: Bool
        @Environment(\.gridGround) private var ground
        @Environment(\.scenePhase) private var scenePhase

        public init(
            place: Binding<Whereabouts>, ways: HomeWays, @ViewBuilder crewPage: @escaping (String) -> CrewPage,
            @ViewBuilder puzzles: () -> Puzzles, @ViewBuilder page: @escaping (ShellPage) -> Page,
            @ViewBuilder foot: () -> Foot
        ) {
            _place = place
            self.ways = ways
            self.crewPage = crewPage
            self.puzzles = puzzles()
            self.page = page
            self.foot = foot()
        }

        public var body: some View {
            NavigationStack(path: $place.over) {
                home
                    .toolbar(.hidden, for: .navigationBar)
                    .background(QuietBar())
                    .background { listKeys }
                    // Here and not on the stack, so that the rooms are read again on coming back from one.
                    .task { await reload() }
                    .navigationDestination(for: ShellPage.self) { page($0) }
            }
            .focusedSceneValue(\.homeActs, acts)
            .onChange(of: scenePhase, initial: true) { _, phase in
                if front.isBack(.init(phase)) { Task { await reload() } }
            }
        }

        private func reload() async {
            if let reading = await shelf.reload(reaching: chosenRoom, ways.loadPage) { place.take(.listed(reading)) }
        }

        private var chosenRoom: String? {
            if case .room(let gameId) = place.choice { return gameId }
            return nil
        }

        /// No rooms, no crews, and nobody has asked for anything.
        private var isFirstDay: Bool {
            guard shelf.list.loaded, shelf.list.failure == nil, shelf.list.rows.isEmpty, case .room = place.choice else {
                return false
            }
            guard let crews = ways.crews?.model, crews.isOn else { return (ways.asks?.rooms ?? []).isEmpty }
            guard case .ready(let all) = crews.crews else { return false }
            return all.isEmpty && crews.waiting == 0 && crews.notices.isEmpty && (ways.asks?.rooms ?? []).isEmpty
        }

        @ViewBuilder private var home: some View {
            if isFirstDay {
                HomeFirstDay(
                    you: ways.account,
                    onNewCrew: ways.crews.flatMap { crews in crews.model.isOn ? { crews.model.newCrew() } : nil },
                    onJoin: { place.sheets.join = true }, onNewGame: { place.take(.puzzles) }
                )
                .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
                // There is no list for it to be at the top of.
                .overlay(alignment: .topLeading) { account.padding(.horizontal, 16) }
            } else {
                NavigationSplitView(columnVisibility: $columns) {
                    list
                } detail: {
                    beside.background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
                }
                .navigationSplitViewStyle(.balanced)
            }
        }

        // MARK: The list

        private var list: some View {
            HomeList(
                shelf: shelf, choice: place.choice, beside: gameBeside, ways: ways, onChoose: choose, onRefresh: reload,
                isSearching: $isSearching
            )
            .safeAreaInset(edge: .bottom) { foot }
            .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar(removing: .sidebarToggle)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { account.padding(.leading, HomeBar.leading) }
                ToolbarItem(placement: .topBarTrailing) {
                    JoinButton(sheet: ways.joinZoom, room: ways.zoom) { place.sheets.join = true }
                }
                NewGameItem(isChosen: place.choice == .puzzles) { choose(.puzzles) }
            }
            .navigationSplitViewColumnWidth(min: 320, ideal: 350, max: 390)
        }

        @ViewBuilder private var account: some View {
            if let account = ways.account {
                AccountButton(identity: account, ground: ground) { place.sheets.settings = true }
            }
        }

        private func choose(_ choice: Whereabouts.Choice) {
            switch choice {
            case .room(let gameId): if let gameId { place.take(.chose(gameId)) }
            case .crew(let crewId): place.take(.crew(crewId))
            case .puzzles: place.take(.puzzles)
            }
        }

        // MARK: The keyboard

        private var isUnderSheet: Bool { place.sheets.join || place.sheets.settings }

        private var acts: HomeActs {
            guard !isUnderSheet else { return HomeActs() }
            if let page = place.over.last { return HomeActs(back: { place.take(.left(page)) }) }
            return HomeActs(newGame: { place.take(.puzzles) })
        }

        private var listKeys: some View {
            HomeListKeys(
                isWanted: place.over.isEmpty && !isUnderSheet && !isSearching,
                onStep: { by in
                    shelf.step(by, from: place.choice, crews: (ways.crews?.model.known ?? []).map(\.crewId)).map(choose)
                },
                onOpen: {
                    guard case .room(let gameId) = place.choice, let room = shelf.atTable(gameId) else { return }
                    ways.onOpenRoom(room, .room)
                },
                onSearch: { isSearching = true })
        }

        // MARK: Beside it

        private var gameBeside: String? {
            switch place.choice {
            case .room(let gameId): return shelf.atTable(gameId)?.gameId
            case .crew(let crewId): return ways.crews?.model.crew(crewId)?.on.first?.face.gameId
            case .puzzles: return nil
            }
        }

        @ViewBuilder private var beside: some View {
            switch place.choice {
            case .room(let gameId):
                if let room = shelf.atTable(gameId) {
                    RoomTable(room: room, you: ways.account?.userId, zoom: ways.zoom) { ways.onOpenRoom(room, $0) }
                        .navigationTitle("")
                        .navigationBarTitleDisplayMode(.inline)
                        // A keyboard comes up for the search, and what is on the table stays as it was.
                        .ignoresSafeArea(.keyboard)
                } else {
                    Color.clear
                }
            case .crew(let crewId): crewPage(crewId).id(crewId).modifier(ReadingWidth())
            case .puzzles: puzzles.safeAreaPadding(.horizontal, 8)
            }
        }
    }

    /// A page made for a phone, beside the list: its lines are kept to a width that reads, in the middle.
    private struct ReadingWidth: ViewModifier {
        private static let most: CGFloat = 620
        @State private var width: CGFloat = 0

        func body(content: Content) -> some View {
            content
                // Padding, and not margins: a margin is measured from the edge under the list.
                .safeAreaPadding(.horizontal, max(0, (width - Self.most) / 2))
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        }
    }
#endif
