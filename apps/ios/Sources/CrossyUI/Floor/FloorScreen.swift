// A crew's floor over the whole screen, with the card that says what is being looked at. It has every gesture
// there is on that screen. For a screen reader the floor is its puzzles in a list, the last solved first, and
// the table, whose jobs are its actions.

#if os(iOS)
    import CrossyCopy
    import CrossyFloor
    import CrossyProtocol
    import SwiftUI

    struct FloorScreen: View {
        /// Nil until it has been worked out, and then there is only the ground.
        let laid: FloorLaid?
        /// The puzzles whose colours have come, by number.
        let tiles: [Int: CrewTile]
        let words: FloorWords
        let chairs: [FloorChair]
        let ground: GridGround
        /// What it is called: the crew's name.
        let name: String
        /// Into a puzzle's room.
        let onOpen: (CrewTile) -> Void
        /// How long frames take, over the floor. For a debug build.
        @Binding var showsTimes: Bool
        var isCalmed = false
        /// Air hockey at this table, where there is any.
        var hockey: FloorHockeyWay?
        /// The puzzle somebody came for, by its place. It is taken up once.
        var takesUp: Int?
        /// The puzzle's room is over the floor, which is still there under it.
        var isCovered = false
        @State private var holder = Holder()
        @State private var times: FloorTimes.Told?
        @State private var drawnAt: CGFloat = 0
        /// What the card has room for while the table is turned.
        @State private var room: FloorSaid?
        @State private var width: CGFloat = 0
        /// The last month that had the light, whose name goes with that.
        @State private var month: Int?
        /// There is a month's name on the screen, or the last of one.
        @State private var isNamed = false
        /// What a screen reader is on. Nil is anything but the table.
        @AccessibilityFocusState private var isOnTable: Bool
        @AccessibilityFocusState private var isOnMonths: Bool
        #if DEBUG
            @AppStorage(RingsPanel.key) private var tuned = ""
            @State private var isTuning = false
        #endif
        @Environment(\.accessibilityReduceMotion) private var reducesMotion

        /// Makes the surface once, however often the screen is described.
        @MainActor private final class Holder {
            lazy var floor = FloorSurface(frame: .zero)
        }
        private var floor: FloorSurface { holder.floor }
        private var sight: FloorSight { floor.sight }
        private func tile(_ index: Int) -> CrewTile? { tiles[index + 1] }
        private var count: Int { laid?.plan.slabs.count ?? 0 }

        var body: some View {
            GeometryReader { proxy in
                let safe = proxy.safeAreaInsets
                FloorCanvas(
                    floor: floor, laid: laid, chairs: chairs, look: FloorLook(ground), isCalm: reducesMotion || isCalmed,
                    // Room for the card under it.
                    insets: UIEdgeInsets(top: max(safe.top + 8, 116), left: 12, bottom: safe.bottom + CGFloat(FloorBell.strip), right: 12),
                    backOf: { index, isDark in
                        tile(index).map { FloorBackKey(gameId: $0.face.gameId, isDark: isDark, facts: words.back(of: $0)) }
                    },
                    hockey: hockey, takesUp: takesUp, rings: rings,
                    onOpen: { index in if let tile = tile(index) { onOpen(tile) } },
                    onThree: { showsTimes.toggle() }, onTimes: showsTimes ? { (times, drawnAt) = ($0, $1) } : nil
                )
                .ignoresSafeArea()
                .accessibilityElement(children: .contain)
                .accessibilityLabel(Text(verbatim: name))
                .accessibilityChildren { spoken }
                .accessibilityAction(.escape) { if sight.hockey == nil { floor.putBack() } else { floor.leaveHockey() } }
                .accessibilityHidden(sight.hasGivenUp)
            }
            .background(color.ignoresSafeArea())
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .overlay(alignment: .bottom) { card.animation(.easeOut(duration: 0.25), value: sight.isPlaying) }
            .overlay {
                if sight.hasGivenUp {
                    FloorList(tiles: tiles, people: words.people, onOpen: onOpen)
                } else if sight.waited > 0.7 {
                    ProgressView().controlSize(.large).allowsHitTesting(false)
                        .accessibilityLabel(Text(verbatim: Copy.crews.page.loading))
                }
            }
            .overlay(alignment: .top) {
                if let now = sight.hockey {
                    FloorHockeyBar(now: now) { floor.leaveHockey() }.padding(.top, floor.safeTop).ignoresSafeArea(edges: .top)
                }
            }
            .overlay(alignment: .top) { monthName }
            // While a month has the light its name stands where the crew's does.
            .navigationTitle(isNamed ? "" : name)
            .task(id: sight.month == nil) {
                if sight.month == nil { try? await Task.sleep(for: .seconds(Double(rings.goes))) }
                if !Task.isCancelled { isNamed = sight.month != nil }
            }
            // The rink has all of the screen, and its own way out.
            .toolbarVisibility(sight.hockey == nil ? .automatic : .hidden, for: .navigationBar)
            .animation(.easeOut(duration: 0.25), value: sight.hockey == nil)
            #if DEBUG
                .overlay(alignment: .topLeading) {
                    if showsTimes {
                        VStack(alignment: .leading, spacing: 0) {
                            FloorReadout(times: times ?? .init(), drawnAt: drawnAt)
                            Button { isTuning = true } label: { Text(verbatim: "Month numbers").frame(minHeight: 44) }
                                .buttonStyle(.borderedProminent).padding(.horizontal, 12)
                        }
                    }
                }
                .sheet(isPresented: $isTuning) { RingsPanel() }
                .overlay(alignment: .bottom) {
                    // Each step to the first frame, when that does not come, and with the frame times.
                    if showsTimes || sight.hasGivenUp || sight.waited > 2.5 { FloorStepsReadout(steps: sight.steps) }
                }
            #endif
            .onChange(of: tiles.count, initial: true) { room = tiles.isEmpty ? nil : FloorWords.longest(tiles) }
            .onAppear { floor.show(true) }
            .onDisappear { floor.show(false) }
            .defersSystemGestures(on: .all)
            .persistentSystemOverlays(.hidden)
            // It comes forward to today again when a screen reader leaves the table.
            .onChange(of: isOnTable) { _, isOn in if !isOn { floor.turn(to: nil) } }
            .onChange(of: isOnMonths) { _, isOn in if !isOn { floor.show(month: nil) } }
            .onChange(of: sight.month) { _, now in
                guard let now else { return }
                month = now
                // Whoever goes from month to month hears each as the value of that.
                if !isOnMonths { AccessibilityNotification.Announcement(said(month: now)).post() }
            }
            .onChange(of: isCovered) { _, isCovered in if !isCovered { floor.comeBack() } }
            .onChange(of: sight.held) { _, held in
                if let said = held.flatMap(tile).map({ words.puzzle($0, isUp: true) }) {
                    AccessibilityNotification.Announcement(said.spoken).post()
                }
            }
        }

        private var color: Color {
            let ground = FloorLook(ground).ground
            return Color(red: Double(ground.x), green: Double(ground.y), blue: Double(ground.z))
        }

        // MARK: - A month

        private var rings: FloorRings.Numbers {
            #if DEBUG
                return RingsPanel.read(tuned)
            #else
                return .own
            #endif
        }
        /// Large, over the floor and over any thumb on it, in the light that is left there.
        @ViewBuilder private var monthName: some View {
            let isShown = sight.month != nil && sight.hockey == nil
            let ground = FloorLook(ground).ground
            if let month {
                Text(verbatim: FloorMonths.name(month))
                    .font(.system(size: CGFloat(rings.name), weight: .bold))
                    .tracking(-0.02 * CGFloat(rings.name))
                    .lineLimit(1).minimumScaleFactor(0.5)
                    .foregroundStyle(self.ground.isDark ? Color(white: 0.96) : Color(white: 0.08))
                    // Close up there are puzzles under it.
                    .shadow(color: Color(red: Double(ground.x), green: Double(ground.y), blue: Double(ground.z)).opacity(sight.isNear ? 0.9 : 0), radius: 10)
                    .padding(.horizontal, 68)
                    .frame(maxWidth: .infinity)
                    .padding(.top, floor.safeTop)
                    .ignoresSafeArea(edges: .top)
                    .opacity(isShown ? 1 : 0)
                    .animation(.easeOut(duration: Double(isShown ? rings.comes : rings.goes)), value: isShown)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        private func said(month: Int) -> String {
            "\(FloorMonths.name(month)). \(Copy.crews.laid.shown(count: laid?.months.count { $0 == month } ?? 0))"
        }

        // MARK: - The card

        private var said: FloorSaid? {
            if sight.hasRung { return FloorSaid(sight.hasSound ? Copy.crews.laid.soundOn : Copy.crews.laid.soundOff) }
            switch sight.looking {
            case .puzzle(let index):
                guard let tile = tile(index) else { return nil }
                if sight.isPressed, !tile.open { return words.closed(tile) }
                if let placed = sight.placed { return words.played(tile, placed) }
                return words.puzzle(tile, isUp: sight.held == index)
            case .animal(let index): return tile(index).flatMap(words.animal)
            case .table(let shown):
                return sight.isTableFresh ? FloorWords.table(count) : FloorWords.night(shown, of: count, newest: tile(shown - 1))
            case nil: return nil
            }
        }

        private var isTurning: Bool {
            if case .table = sight.looking { return !sight.hasRung }
            return false
        }

        @ViewBuilder private var card: some View {
            if let said, !sight.isPlaying, !sight.hasGivenUp, sight.hockey == nil {
                // In the hand, a puzzle the reader was there for has the way into its room said, and to press.
                let opens = sight.held.flatMap(tile).flatMap { $0.open ? Copy.crews.page.openPuzzle : nil }
                FloorCard(said: said, room: isTurning ? room : nil, isDark: ground.isDark, button: opens) { floor.goThrough() }
                    .padding(.leading, 16)
                    // The bell stands beside it.
                    .padding(.trailing, CGFloat(FloorBell.keeps(Float(width), card: 420)))
                    .frame(maxWidth: .infinity)
                    .padding(.bottom, 18)
                    .transition(.opacity)
                    // The list has all of it.
                    .accessibilityHidden(true)
            }
        }

        // MARK: - For a screen reader

        @ViewBuilder private var spoken: some View {
            if sight.hockey != nil {
                Text(verbatim: Copy.crews.hockey.spoken)
            } else if let held = sight.held, let tile = tile(held) {
                Text(verbatim: words.all(tile))
                    .accessibilityAddTraits(.isSelected)
                    .accessibilityActions {
                        if tile.open { Button(Copy.crews.page.openPuzzle) { floor.goThrough() } }
                        Button(Copy.crews.laid.turn) { floor.turnOver() }
                        Button(Copy.crews.laid.back) { floor.putBack() }
                    }
                Text(verbatim: Copy.crews.laid.play)
                    .accessibilityValue(Text(verbatim: FloorWords.squares(tile, sight.placed ?? tile.order.count)))
                    .accessibilityAdjustableAction { way in
                        let (now, by) = (sight.placed ?? tile.order.count, max(1, tile.order.count / 10))
                        let to = way == .increment ? now + by : now - by
                        floor.play(to: to >= tile.order.count ? nil : max(0, to))
                    }
            } else {
                Text(verbatim: Copy.crews.laid.goBack)
                    .accessibilityValue(Text(verbatim: night.spoken))
                    .accessibilityAdjustableAction { way in
                        floor.turn(to: min(count, max(0, shown + (way == .increment ? 1 : -1))))
                    }
                    .accessibilityActions {
                        Button(Copy.crews.laid.playAll) { floor.playAll() }
                        if sight.isNear { Button(Copy.crews.laid.showAll) { floor.showAll() } }
                    }
                    .accessibilityFocused($isOnTable)
                if let months = laid?.months, Set(months.compactMap { $0 }).count > 1 {
                    Text(verbatim: Copy.crews.laid.month)
                        .accessibilityValue(Text(verbatim: sight.month.map(said(month:)) ?? Copy.crews.laid.everyMonth))
                        .accessibilityAdjustableAction { way in
                            floor.show(month: FloorMonths.next(to: sight.month, by: way == .increment ? 1 : -1, in: months))
                        }
                        .accessibilityFocused($isOnMonths)
                }
                Toggle(Copy.crews.laid.sound, isOn: Binding { sight.hasSound } set: { floor.setSound($0) })
                ForEach((0..<count).reversed(), id: \.self) { index in
                    if let tile = tile(index) {
                        Button(words.all(tile)) { floor.takeUp(index) }
                    }
                }
            }
        }
        /// How many puzzles are shown.
        private var shown: Int {
            if case .table(let shown) = sight.looking { return shown }
            return count
        }
        private var night: FloorSaid { FloorWords.night(shown, of: count, newest: tile(shown - 1)) }
    }

    private struct FloorCanvas: UIViewRepresentable {
        let floor: FloorSurface
        let laid: FloorLaid?
        let chairs: [FloorChair]
        let look: FloorLook
        let isCalm: Bool
        let insets: UIEdgeInsets
        let backOf: (Int, Bool) -> FloorBackKey?
        let hockey: FloorHockeyWay?
        let takesUp: Int?
        let rings: FloorRings.Numbers
        let onOpen: (Int) -> Void
        let onThree: () -> Void
        let onTimes: ((FloorTimes.Told, CGFloat) -> Void)?

        final class Reader {
            var task: Task<Void, Never>?
        }
        func makeCoordinator() -> Reader { Reader() }
        func makeUIView(context: Context) -> FloorSeat { FloorSeat(floor) }
        func updateUIView(_ seat: FloorSeat, context: Context) {
            let view = floor
            seat.takeIfFree()
            view.insets = insets
            view.isCalm = isCalm
            view.backOf = backOf
            view.onOpen = onOpen
            view.hockey = hockey
            view.rings = rings
            view.dress(look)
            view.wanted = takesUp
            if let laid { view.lay(laid, chairs: chairs) }
            #if DEBUG
                view.onThree = onThree
            #endif
            let reader = context.coordinator
            if onTimes == nil {
                reader.task?.cancel()
                reader.task = nil
            } else if reader.task == nil, let onTimes {
                // Four times a second, whether or not anything is drawn, so that it is seen to stand still.
                reader.task = Task { [weak view] in
                    while !Task.isCancelled, let view {
                        onTimes(view.times.told, view.drawnAt)
                        try? await Task.sleep(for: .milliseconds(250))
                    }
                }
            }
        }
        static func dismantleUIView(_ seat: FloorSeat, coordinator: Reader) {
            coordinator.task?.cancel()
            let view = seat.floor
            view.seats.remove(seat)
            // Another still has the floor, and needs these.
            guard view.seats.allObjects.isEmpty else { return }
            // Each of these holds the screen, which holds the view.
            (view.backOf, view.onOpen, view.onThree) = ({ _, _ in nil }, { _ in }, {})
        }
    }
#endif
