// The list at the left of a wide home: what waits for an answer, the crews, and the rooms in progress, solved and
// ended. Join and New game stay where they are while it scrolls. One press opens a room.

#if os(iOS)
    import CrossyCopy
    import CrossyDesign
    import SwiftUI

    struct HomeList: View {
        @Bindable var shelf: HomeShelf
        let choice: Whereabouts.Choice
        /// The game on the table or on the crew's page beside the list. The room grows out of that picture of it.
        let beside: String?
        let ways: HomeWays
        let onChoose: (Whereabouts.Choice) -> Void
        let onRefresh: () async -> Void
        let isSearching: FocusState<Bool>.Binding
        /// The cards of what was asked in a room, in the order they stand.
        @State private var askedOrder: [String] = []
        @State private var avatarCache = AvatarImageCache()
        @Environment(\.gridGround) private var ground
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        /// A crew's page and the puzzles have a heading, and a room's table has none.
        private var isAtATable: Bool {
            if case .room = choice { return true }
            return false
        }

        private var marked: Whereabouts.Choice { shelf.marked(choice) }

        var body: some View {
            ScrollViewReader { page in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 2) {
                        if !shelf.isSearching { people.padding(.horizontal, 8) }
                        note
                        section(Copy.rooms.section.live, shelf.live)
                        if !shelf.isSearching, let crews = ways.crews {
                            CrewsPassed(crews: crews.model, zoom: nil).padding(.horizontal, 8)
                        }
                        section(Copy.rooms.section.solved, shelf.solved)
                        ended
                        if let cursor = shelf.list.nextBefore {
                            Color.clear.frame(height: 1).task(id: cursor) { await shelf.loadMore(ways.loadPage) }
                        }
                    }
                    .padding(.horizontal, 8)
                    .padding(.bottom, 24)
                }
                .onChange(of: marked) { before, marked in
                    // Home has just opened, on the room played last: the top of the list is what to see.
                    guard before != .room(nil) else { return }
                    withAnimation(reduceMotion ? nil : CrewMotion.settle) { page.scrollTo(marked) }
                }
            }
            .environment(\.avatarImageCache, avatarCache)
            .modifier(CrewsHomeWatch(crews: ways.crews?.model, asks: ways.asks))
            .pageHeading(ways.crews?.model.places ?? ways.asks?.places, isSaying: isAtATable)
            .refreshable {
                await onRefresh()
                await ways.crews?.model.reload()
            }
            .safeAreaInset(edge: .top, spacing: 0) { newGame }
            .searchable(text: $shelf.wanted, placement: .sidebar, prompt: Text(verbatim: Copy.rooms.search))
            .searchFocused(isSearching)
            // Done typing: the arrows go through what was found.
            .onSubmit(of: .search) { isSearching.wrappedValue = false }
            .task(id: shelf.wanted) { await shelf.readOnForSearch(ways.loadPage) }
        }

        // MARK: New game

        private var newGame: some View {
            Button { onChoose(.puzzles) } label: {
                Label { Text(verbatim: Copy.shell.nav.newGame) } icon: { SquareIcon.newGame.image }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .padding(.horizontal, 12)
                    .background { if choice == .puzzles { HomeMark() } }
                    .contentShape(Rectangle())
            }
            .buttonStyle(CrewPressStyle())
            .accessibilityAddTraits(choice == .puzzles ? .isSelected : [])
            .accessibilityIdentifier("home-new-game")
            .padding(.horizontal, 8)
            .padding(.bottom, 10)
            // What scrolls under it fades out, and is not cut off.
            .background {
                VStack(spacing: 0) {
                    Color(rgb: ground.tokens.canvas)
                    LinearGradient(
                        colors: [Color(rgb: ground.tokens.canvas), Color(rgb: ground.tokens.canvas).opacity(0)],
                        startPoint: .top, endPoint: .bottom
                    )
                    .frame(height: 10)
                }
            }
        }

        // MARK: Invitations, asks and crews

        @ViewBuilder private var people: some View {
            if let crews = ways.crews, crews.model.isOn || (crews.model.blanks ?? 0) > 0 {
                CrewsSection(
                    crews: crews.model, zoom: nil, onOpenCrew: crews.onOpenCrew, onOpenPuzzle: crews.onOpenPuzzle,
                    onOpenMaking: crews.onOpenMaking, onStart: crews.onStart, asked: asked, isBrief: true,
                    chosen: chosenCrew)
            } else if let asked {
                VStack(spacing: 10) { asked }
            }
        }

        private var chosenCrew: String? {
            if case .crew(let crewId) = choice { return crewId }
            return nil
        }

        /// The rows here are small, so what was asked in a room has a card of its own over them.
        private var asked: AskedCards? {
            guard let asks = ways.asks else { return nil }
            let rooms = AskedOnHome(asks.rooms, shelf: shelf.list.loaded ? [] : nil).own
            let kept = Places.keeping(of: askedOrder, in: rooms.map(\.face.gameId)) { asks.places.stands(.note($0)) }
            guard !kept.isEmpty else { return nil }
            return AskedCards(asks: asks, rooms: rooms, order: kept, zoom: nil) { askedOrder = kept }
        }

        // MARK: Rooms

        @ViewBuilder private var note: some View {
            if let failure = shelf.list.failure {
                ListNote(failure.sentence, ground: ground).padding(12)
            } else if shelf.list.loaded, shelf.isSearching, (shelf.live + shelf.solved + shelf.ended).isEmpty,
                shelf.list.nextBefore == nil
            {
                ContentUnavailableView.search(text: shelf.wanted)
            } else if !shelf.list.loaded {
                ProgressView().frame(maxWidth: .infinity, minHeight: 120)
                    .accessibilityLabel(Text(verbatim: Copy.rooms.loading))
            }
        }

        @ViewBuilder private func section(_ title: String, _ rooms: [RoomCardModel]) -> some View {
            if !rooms.isEmpty {
                Text(verbatim: title).font(.title3.bold()).foregroundStyle(Color(rgb: ground.tokens.ink))
                    .accessibilityAddTraits(.isHeader)
                    .padding(.horizontal, 12).padding(.top, 18).padding(.bottom, 6)
                rows(rooms)
            }
        }

        private func rows(_ rooms: [RoomCardModel]) -> some View {
            ForEach(rooms) { room in
                HomeRow(
                    room: room, isMarked: marked == .room(room.gameId), zoom: room.gameId == beside ? nil : ways.zoom
                ) { ways.onOpenRoom(room, .room) }
                .id(Whereabouts.Choice.room(room.gameId))
            }
        }

        /// Few come back for one, so they are under a line until somebody asks, or looks for one, or has one chosen.
        @ViewBuilder private var ended: some View {
            let rooms = shelf.ended
            if shelf.isSearching {
                rows(rooms)
            } else if !rooms.isEmpty {
                DisclosureGroup(isExpanded: endedAreOpen(rooms)) {
                    rows(rooms)
                } label: {
                    Text(verbatim: Copy.rooms.section.endedCount(count: rooms.count)).font(.subheadline)
                        .frame(minHeight: 44)
                }
                .tint(ground.crewQuiet).foregroundStyle(ground.crewQuiet)
                .padding(.horizontal, 12).padding(.top, 12)
            }
        }

        @State private var showsEnded = false

        private func endedAreOpen(_ rooms: [RoomCardModel]) -> Binding<Bool> {
            Binding(
                get: { showsEnded || rooms.contains { .room($0.gameId) == marked } }, set: { showsEnded = $0 })
        }
    }
#endif
