// The parts of a waiting room that are the same whatever stands round them: the line that is always true, who is
// here, what the puzzle is, what can be pressed, and the board with its snake.

#if os(iOS)
    import CrossyCopy
    import CrossyCrews
    import CrossyDesign
    import CrossyProtocol
    import CrossySlop
    import SwiftUI

    /// How far the turn into solving has come.
    enum SlopTurn: Int, Comparable {
        case waiting, stopped, tearing, rising, solving
        static func < (a: SlopTurn, b: SlopTurn) -> Bool { a.rawValue < b.rawValue }
    }

    /// What the parts are handed.
    @MainActor struct SlopParts {
        let model: SlopRoomModel
        let wait: SlopWait
        let frame: SlopFrame
        let ground: GridGround
        let stage: SlopStage
        let foil: SlopFoil
        let turn: SlopTurn
        let light: SlopLight
        /// Foil and a snake are for a hand that can see them. A screen reader gets the board and the line.
        let isSpoken: Bool
        let isAsleep: Bool
        /// The snake on the board, when this person plays.
        let game: SnakeGame?
        let hasSnake: Bool
        let toggleSnake: () -> Void
        let change: () -> Void

        var isStill: Bool { light == .still }
        var ink: Color { Color(rgb: ground.tokens.ink) }
        /// Second, and still read easily on both papers.
        var quiet: Color { ink.opacity(0.68) }
        var paper: Color { Color(rgb: ground.tokens.cell) }
        var seed: UInt32 { SlopDeal.seed(wait.ask.askId) }
        func rgb(_ userId: String) -> CrossyDesign.RGBColor {
            ground.rosterColor(IdentityRoster.colors[model.slots[userId] ?? 0])
        }
        func color(_ userId: String) -> Color { Color(rgb: rgb(userId)) }
        var yourColor: Color { color(model.you) }
    }

    /// The line that is always true, where the clue will be. It is paper: it is read, and it is never a joke.
    struct SlopTruth: View {
        let parts: SlopParts

        private var line: String {
            let model = parts.model
            return model.isOffline
                ? Copy.slop.wait.offline
                : SlopWords.line(model.line, parts.wait, yours: model.isYours, tryNumber: model.played?.n)
        }
        /// A second line, when there is something to add.
        private var aside: String? {
            let model = parts.model
            if model.isOffline || model.line == .ready || model.line.isOver { return nil }
            if let game = parts.game, !game.hasMoved { return Copy.slop.snake.touch }
            if model.isLong { return Copy.slop.wait.long }
            if model.isSettled { return parts.game == nil ? Copy.slop.wait.pick : nil }
            return model.line == .ahead ? nil : SlopWords.usual(parts.wait.ask.usuallySeconds)
        }

        var body: some View {
            // The one long line gets both rows of the slot.
            let isTight = (aside?.count ?? 0) > 40
            VStack(alignment: .leading, spacing: isTight ? 0 : 2) {
                Text(verbatim: line)
                    .font(.system(size: (isTight ? 16.5 : 19) * scale, weight: .semibold))
                    .foregroundStyle(parts.ink)
                    .contentTransition(.numericText())
                    .animation(parts.isStill ? nil : .snappy(duration: 0.25), value: line)
                if let aside {
                    Text(verbatim: aside)
                        .font(.system(size: (isTight ? 13 : 14.5) * scale))
                        .foregroundStyle(parts.quiet)
                        .transition(.opacity)
                }
            }
            .lineLimit(2)
            .minimumScaleFactor(0.72)
            .animation(.easeOut(duration: 0.2), value: aside)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 3)
            .background {
                RoundedRectangle(cornerRadius: ChromeLayout.clueSlotCornerRadius, style: .continuous).fill(parts.paper)
                    .shadow(color: .black.opacity(0.28), radius: 10, y: 4)
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.updatesFrequently)
            .accessibilitySortPriority(3)
            .accessibilityIdentifier("slop-line")
            .placed(parts.frame.slot)
        }
        private var scale: CGFloat { parts.frame.layout.slotType.clue / 15 }
    }

    /// A person, in the colour the room will give them.
    struct SlopFaceMark: View {
        let person: SlopPerson
        let color: CrossyDesign.RGBColor
        let ground: GridGround
        var isYou = false
        private let side: CGFloat = 30
        @Environment(\.avatarImageCache) private var cache

        var body: some View {
            let shape = RoundedRectangle(cornerRadius: isYou ? side * 0.26 : side / 2, style: .continuous)
            ZStack {
                shape.fill(Color(rgb: color))
                Text(verbatim: PersonName.initial(of: SlopWords.name(person)))
                    .font(.system(size: side * 0.46, weight: .bold))
                    .foregroundStyle(Color(rgb: ground.initialInk(on: color)))
                if let url = person.avatarUrl, let picture = cache?.image(for: url) {
                    let rim = PersonRim.width(side)
                    picture.resizable().scaledToFill().frame(width: side - rim * 2, height: side - rim * 2)
                        .clipShape(
                            RoundedRectangle(
                                cornerRadius: isYou ? side * 0.26 - rim : side / 2, style: .continuous))
                }
            }
            .frame(width: side, height: side)
            .opacity(person.here ? 1 : 0.4)
            .task(id: person.avatarUrl) { if let url = person.avatarUrl { cache?.load(url) } }
            .accessibilityHidden(true)
        }
    }

    /// Who is here, and where each of them starts.
    struct SlopPeople: View {
        let parts: SlopParts
        @Environment(\.dynamicTypeSize) private var text

        var body: some View {
            Group {
                if text.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: 10) { people; toCome }.padding(.horizontal, 16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    ScrollView(.horizontal) { HStack(spacing: 14) { people; toCome }.padding(.horizontal, 16) }
                        .scrollIndicators(.hidden)
                        .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
                }
            }
            .accessibilityElement(children: .contain)
            .accessibilityLabel(Copy.slop.wait.title)
        }

        private var people: some View {
            ForEach(parts.wait.people, id: \.userId) { person in
                let isYou = person.userId == parts.model.you
                HStack(spacing: 7) {
                    SlopFaceMark(person: person, color: parts.rgb(person.userId), ground: parts.ground, isYou: isYou)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(verbatim: isYou ? Copy.crews.you : SlopWords.name(person)).font(.subheadline.weight(.semibold))
                            .foregroundStyle(parts.ink)
                        Text(verbatim: whereabouts(person, isYou: isYou)).font(.caption).foregroundStyle(parts.quiet)
                            .contentTransition(.numericText())
                    }
                    .lineLimit(1)
                }
                .accessibilityElement(children: .combine)
            }
        }

        /// The rest of the crew, after everyone who has come.
        private var toCome: some View {
            ForEach(parts.model.toCome, id: \.userId) { person in
                let one = SlopPerson(userId: person.userId, name: person.name, avatarUrl: person.avatarUrl, here: false)
                HStack(spacing: 7) {
                    SlopFaceMark(person: one, color: parts.rgb(one.userId), ground: parts.ground)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(verbatim: SlopWords.name(one)).font(.subheadline.weight(.semibold))
                        Text(verbatim: Copy.slop.wait.notYet).font(.caption)
                    }
                    .foregroundStyle(parts.quiet)
                    .lineLimit(1)
                }
                .accessibilityElement(children: .combine)
            }
        }

        private func whereabouts(_ person: SlopPerson, isYou: Bool) -> String {
            if isYou, let game = parts.game, game.hasMoved { return Copy.slop.snake.longest(count: game.best) }
            if let start = person.start, let entry = parts.model.pattern?.entry(at: start) { return SlopWords.starting(entry) }
            return person.here ? Copy.slop.wait.here : Copy.slop.wait.away
        }
    }

    /// The crew's table with Slop at the middle: a chair is filled as its person comes in.
    struct SlopTable: View {
        let parts: SlopParts
        let pose: SlopPose
        let size: CGFloat

        var body: some View {
            let chairs = parts.model.chairs
            let here = chairs.filter { $0.stands == .up }.map(\.id)
            CrewTable(chairs: chairs, you: parts.model.you, size: size, isMark: true) {
                SlopMascot(pose: pose, isStill: parts.light != .moving).frame(width: size * 0.34)
            }
            .animation(parts.isStill ? CrewMotion.fade : CrewMotion.arrive, value: here)
            .onChange(of: here) { was, now in if now.count > was.count { SlopHand.shared.turn() } }
            // Who is here is said beside it, name by name.
            .accessibilityHidden(true)
        }
    }

    /// What the puzzle is, as far as this person may know.
    struct SlopAbout: View {
        let parts: SlopParts

        var body: some View {
            let (model, ask) = (parts.model, parts.wait.ask)
            VStack(alignment: .leading, spacing: 3) {
                if model.line.isOver {
                    if let more = SlopWords.over(model.line, parts.wait, yours: model.isYours) {
                        Text(verbatim: more).font(.body).foregroundStyle(parts.ink)
                    }
                    if let words = ask.words { quote(words) }
                } else if let title = ask.title {
                    Text(verbatim: SlopWords.typeset(title))
                        .font(.title2.bold())
                        .foregroundStyle(parts.ink)
                        .lineLimit(2).minimumScaleFactor(0.7)
                        .accessibilityAddTraits(.isHeader)
                    if let more = ask.turned.map({ Copy.slop.wait.turned(line: $0) }) ?? ask.idea {
                        Text(verbatim: more).font(.subheadline).foregroundStyle(parts.quiet).lineLimit(3)
                    }
                } else if let words = ask.words {
                    quote(words)
                } else {
                    Text(verbatim: ask.wordsPrivate ? Copy.slop.line.kept : Copy.slop.line.asked(name: SlopWords.host(parts.wait)))
                        .font(.headline).foregroundStyle(parts.ink)
                }
                if let problem = model.problem {
                    Text(verbatim: SlopWords.whyNot(problem)).font(.footnote.weight(.medium)).foregroundStyle(parts.ink)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .animation(parts.isStill ? .easeOut(duration: 0.2) : .snappy(duration: 0.3), value: ask.title)
        }
        private func quote(_ words: String) -> some View {
            Text(verbatim: "“\(SlopWords.typeset(words))”").font(.title3.weight(.medium))
                .foregroundStyle(parts.ink).lineLimit(3).truncationMode(.tail)
        }
    }

    /// What can be pressed: the link, and the snake or a square; or another try.
    struct SlopPresses: View {
        let parts: SlopParts

        var body: some View {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) { presses }
                VStack(spacing: 8) { presses }
            }
            .disabled(parts.model.isBusy)
        }

        @ViewBuilder private var presses: some View {
            let model = parts.model
            if model.screen?.may.contains(.again) == true {
                if model.line == .stopped || model.line == .unfinished {
                    Button(Copy.slop.wait.sameWords) { Task { await model.trySameWords() } }
                        .buttonStyle(SlopKey(parts: parts, isMain: true))
                }
                Button(Copy.slop.wait.change, action: parts.change)
                    .buttonStyle(SlopKey(parts: parts, isMain: model.line == .refused || model.line == .noCrossword))
            } else {
                if let link = URL(string: parts.wait.link) {
                    ShareLink(item: link) { Label(Copy.slop.wait.share, systemImage: "square.and.arrow.up") }
                        .buttonStyle(SlopKey(parts: parts, isMain: parts.wait.people.count == 1 && parts.wait.crew == nil && !model.hasBoard))
                        .accessibilityHint(parts.wait.people.count == 1 ? Copy.slop.wait.alone : "")
                }
                if model.isSettled, model.line != .ready, parts.hasSnake {
                    Button(parts.game == nil ? Copy.slop.snake.play : Copy.slop.snake.instead, action: parts.toggleSnake)
                        .buttonStyle(SlopKey(parts: parts))
                }
            }
        }
    }

    struct SlopKey: ButtonStyle {
        let parts: SlopParts
        var isMain = false
        @Environment(\.isEnabled) private var isEnabled
        @Environment(\.dynamicTypeSize) private var text

        func makeBody(configuration: Configuration) -> some View {
            configuration.label
                .font(.subheadline.weight(.semibold))
                .lineLimit(text.isAccessibilitySize ? 2 : 1)
                .minimumScaleFactor(0.8)
                .padding(.horizontal, 12)
                .frame(maxWidth: .infinity, minHeight: 46)
                .foregroundStyle(isMain ? parts.paper : parts.ink)
                .background(isMain ? parts.ink : parts.ink.opacity(0.08), in: Capsule())
                .scaleEffect(configuration.isPressed && !parts.isStill ? 0.97 : 1)
                .opacity(configuration.isPressed || !isEnabled ? 0.6 : 1)
                .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
                .contentShape(Capsule())
        }
    }

    // MARK: - The board

    /// The board, whoever starts where, and the snake.
    struct SlopPlay: View {
        let parts: SlopParts
        @FocusState private var hasKeys: Bool

        var body: some View {
            let model = parts.model
            ZStack {
                SlopBoard(
                    blocks: model.played?.blocks ?? [], pattern: model.pattern, frame: parts.frame, ground: parts.ground,
                    isStill: parts.isStill)
                if model.isSettled {
                    starts
                    if let game = parts.game {
                        SnakeView(game: game, color: parts.yourColor, isLeaving: parts.turn >= .rising)
                            .placed(parts.frame.board)
                            .transition(.opacity.animation(.easeOut(duration: 0.2).delay(0.4)))
                    }
                }
                forVoice
            }
            // The arrow keys of a keyboard steer too.
            .focusable(parts.game != nil && parts.turn == .waiting)
            .focused($hasKeys)
            .focusEffectDisabled()
            .onKeyPress(keys: [.upArrow, .rightArrow, .downArrow, .leftArrow]) { press in
                guard let game = parts.game else { return .ignored }
                switch press.key {
                case .upArrow: game.steer(.up)
                case .rightArrow: game.steer(.right)
                case .downArrow: game.steer(.down)
                default: game.steer(.left)
                }
                return .handled
            }
            .onChange(of: parts.game != nil, initial: true) { _, plays in hasKeys = plays }
        }

        /// The others' colour round the square each picked, as the room will have their cursor.
        private var starts: some View {
            ForEach(parts.wait.people.filter { $0.start != nil && !(parts.game != nil && $0.userId == parts.model.you) }, id: \.userId) {
                person in
                let color = parts.color(person.userId)
                RoundedRectangle(cornerRadius: 3, style: .continuous)
                    .fill(color.opacity(0.22))
                    .strokeBorder(color, lineWidth: 2.5)
                    .placed(parts.frame.square(person.start ?? 0).insetBy(dx: 1, dy: 1))
                    .transition(parts.isStill ? .opacity : .scale(scale: 1.6).combined(with: .opacity))
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }

        /// VoiceOver's board: one thing to move over, clue by clue, with where the cursor would start.
        @ViewBuilder private var forVoice: some View {
            let size = parts.frame.size
            let pattern = parts.model.pattern
            let board = Color.clear.accessibilityElement().accessibilityIdentifier("slop-board")
            Group {
                if let pattern {
                    board
                        .accessibilityLabel(Copy.slop.say.board(cols: size, rows: size))
                        .accessibilityValue(
                            parts.model.yourStart.flatMap(pattern.entry(at:)).map(SlopWords.starting) ?? ""
                        )
                        .accessibilityAdjustableAction { way in
                            let starts = pattern.entries.map(\.cells[0]).reduce(into: [Int]()) {
                                if !$0.contains($1) { $0.append($1) }
                            }
                            guard !starts.isEmpty else { return }
                            let now = parts.model.yourStart.flatMap { starts.firstIndex(of: $0) }
                            let next = way == .increment ? (now ?? -1) + 1 : (now ?? starts.count) - 1
                            parts.model.pick(starts[(next + starts.count) % starts.count])
                        }
                } else {
                    board.accessibilityLabel(Copy.slop.say.trying)
                }
            }
            .placed(parts.frame.board)
            .allowsHitTesting(false)
        }
    }

    /// Swipes for the snake, anywhere a thumb hides nothing, and a press on a square of the board. One long
    /// stroke can turn more than once.
    struct SlopSteer: ViewModifier {
        let parts: SlopParts
        @State private var from: CGPoint?
        @State private var hasTurned = false

        func body(content: Content) -> some View {
            let isOn = parts.model.isSettled && parts.turn == .waiting
            content.simultaneousGesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .named(SlopScratch.space))
                    .onChanged { drag in
                        guard let game = parts.game else { return }
                        guard let start = from else {
                            from = drag.startLocation
                            hasTurned = false
                            return
                        }
                        let (dx, dy) = (drag.location.x - start.x, drag.location.y - start.y)
                        guard max(abs(dx), abs(dy)) >= 16 else { return }
                        game.steer(abs(dx) > abs(dy) ? (dx > 0 ? .right : .left) : (dy > 0 ? .down : .up))
                        from = drag.location
                        hasTurned = true
                    }
                    .onEnded { drag in
                        defer { from = nil }
                        guard !hasTurned || parts.game == nil,
                            hypot(drag.translation.width, drag.translation.height) < 10,
                            let cell = parts.frame.cell(at: drag.location), parts.model.pattern?.isOpen(cell) == true
                        else { return }
                        if let game = parts.game {
                            if game.press(cell) { parts.model.pick(cell) }
                        } else {
                            SlopHand.shared.press()
                            withAnimation(parts.isStill ? nil : .spring(response: 0.3, dampingFraction: 0.7)) {
                                parts.model.pick(cell)
                            }
                        }
                    }, isEnabled: isOn)
        }
    }
#endif
