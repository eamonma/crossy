// A waiting room, and the turn into solving (PROTOCOL.md section 12e). The board stands on the solving screen's
// own frame, the line that is always true in the clue's own place, and in one second at the end the art leaves
// and the keys come up where the art was. The board does not move.

#if os(iOS)
    import CrossyCopy
    import CrossyProtocol
    import CrossySlop
    import SwiftUI

    /// What the waiting room and the room it becomes tell each other while one turns into the other.
    @MainActor
    @Observable
    public final class SlopLanding {
        /// The room holds its board and its keys back until the art has gone.
        public private(set) var holdsBack = false
        /// The square this person starts on: where their snake stopped, or the one they picked.
        @ObservationIgnored public private(set) var start: GridSelection?
        /// The room has loaded, or could not.
        private(set) var hasArrived = false
        private(set) var hasFailed = false

        public init() {}

        func leave(from start: GridSelection?) {
            self.start = start
            holdsBack = true
        }
        func letGo() { holdsBack = false }
        /// The room's own word that there is a board to stand on, or that it could not open.
        public func arrived(failed: Bool) {
            hasFailed = failed
            hasArrived = true
        }
    }

    public struct SlopWaitScreen<Room: View>: View {
        private let model: SlopRoomModel
        private let landing: SlopLanding
        private let onLeave: () -> Void
        private let onGone: () -> Void
        private let onRoom: (String) -> Void
        private let room: (String) -> Room

        /// `room` is the screen of the game with this id, told of the landing. `onRoom`: the wait has become it.
        public init(
            model: SlopRoomModel, landing: SlopLanding, onLeave: @escaping () -> Void, onGone: @escaping () -> Void,
            onRoom: @escaping (String) -> Void = { _ in }, @ViewBuilder room: @escaping (String) -> Room
        ) {
            self.model = model
            self.landing = landing
            self.onLeave = onLeave
            self.onGone = onGone
            self.onRoom = onRoom
            self.room = room
        }

        @State private var stage = SlopStage()
        @State private var foil = SlopFoil()
        @State private var game: SnakeGame?
        @State private var turn = SlopTurn.waiting
        /// The game that is under the waiting room, or in its place.
        @State private var gameId: String?
        @State private var plays = true
        @State private var isChanging = false
        @State private var asksToStop = false
        @State private var light = SlopLight.now
        @State private var avatars = AvatarImageCache()
        @Environment(\.gridGround) private var ground
        @Environment(\.colorScheme) private var scheme
        @Environment(\.scenePhase) private var phase
        @Environment(\.dynamicTypeSize) private var text
        @Environment(\.accessibilityVoiceOverEnabled) private var isSpoken

        private var hasSnake: Bool { light != .still && !isSpoken }
        private var isAsleep: Bool { phase != .active }

        public var body: some View {
            ZStack {
                Color(rgb: ground.tokens.canvas).ignoresSafeArea()
                if let gameId { room(gameId) }
                if turn < .solving {
                    switch model.state {
                    case .loading, .gone: opening
                    case .failed(let failure): failed(failure)
                    case .open: if let wait = model.wait { standing(wait) }
                    }
                }
            }
            .toolbar { if gameId == nil { bar } }
            .environment(\.avatarImageCache, avatars)
            .modifier(
                SlopLightReader { light in
                    self.light = light
                    stage.light = light
                    foil.light = light
                })
            .task { if !(await SlopPress.shared.isWarm()) { foil.cover.giveUp() } }
            // Asked for while this person is looking, and at once when they come back.
            .task(id: isAsleep) { if !isAsleep { await model.keepLooking() } }
            .task(id: Playing(awake: !isAsleep, still: light == .still)) { await play() }
            .onChange(of: light == .moving && !isAsleep && turn < .solving, initial: true) { _, wants in
                SlopTilt.shared.want(wants, stage)
            }
            .onDisappear { SlopTilt.shared.want(false, stage) }
            .onChange(of: scheme, initial: true) { _, scheme in
                stage.isDark = scheme == .dark
                foil.isDark = scheme == .dark
            }
            .onChange(of: model.state) { _, state in if state == .gone { onGone() } }
            .onChange(of: model.pattern, initial: true) { was, pattern in
                game = pattern.map(SnakeGame.init)
                plays = true
                guard was == nil, pattern != nil, turn == .waiting else { return }
                SlopHand.shared.settle()
                say(Copy.slop.say.pattern)
            }
            .onChange(of: model.wait?.ask.title) { _, title in if let title { say(Copy.slop.say.title(title: title)) } }
            .onChange(of: model.line) { _, line in
                if line.isOver, let wait = model.wait { say(SlopWords.line(line, wait, yours: model.isYours, tryNumber: nil)) }
            }
            .onChange(of: model.gameId, initial: true) { _, id in if let id { Task { await become(id) } } }
            .sheet(isPresented: $isChanging) { changing }
            .confirmationDialog(Copy.slop.wait.stop, isPresented: $asksToStop, titleVisibility: .hidden) {
                Button(Copy.slop.wait.stop, role: .destructive) { Task { await model.stop() } }
            }
        }

        private func say(_ words: String) { AccessibilityNotification.Announcement(words).post() }

        // MARK: The room, standing

        private func standing(_ wait: SlopWait) -> some View {
            GeometryReader { proxy in
                let frame = SlopFrame(proxy, text: text, size: wait.ask.size)
                SlopScratch(
                    parts: SlopParts(
                        model: model, wait: wait, frame: frame, ground: ground, stage: stage, foil: foil, turn: turn,
                        light: light, isSpoken: isSpoken, isAsleep: isAsleep, game: hasSnake && plays ? game : nil,
                        hasSnake: hasSnake,
                        toggleSnake: {
                            plays.toggle()
                            SlopHand.shared.press()
                        },
                        change: { isChanging = true })
                )
                .frame(width: frame.screen.width, height: frame.screen.height)
                .ignoresSafeArea()
            }
            .ignoresSafeArea(.keyboard)
            .accessibilityHidden(turn > .stopped)
        }

        private var opening: some View {
            Color.clear.accessibilityElement().accessibilityLabel(Copy.slop.wait.loading)
        }

        private func failed(_ failure: SlopFailure) -> some View {
            VStack(spacing: 14) {
                Text(verbatim: Copy.slop.wait.failed).font(.title3.bold()).accessibilityAddTraits(.isHeader)
                Text(verbatim: SlopWords.whyNot(failure)).font(.body)
                Button(Copy.slop.wait.retry) { Task { await model.look() } }
                    .font(.headline).padding(.horizontal, 22).frame(minHeight: 46)
                    .foregroundStyle(Color(rgb: ground.tokens.cell))
                    .background(Color(rgb: ground.tokens.ink), in: Capsule())
                    .buttonStyle(.plain)
            }
            .multilineTextAlignment(.center)
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .padding(32)
        }

        @ToolbarContentBuilder private var bar: some ToolbarContent {
            ToolbarItem(placement: .topBarLeading) {
                Button(action: onLeave) { Image(systemName: "chevron.left") }
                    .accessibilityLabel(Copy.slop.wait.leave)
            }
            if let may = model.screen?.may, model.isYours, may.contains(.stop) {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        // Once the pattern is done the puzzle is nearly there, and only a stop is offered.
                        if !model.isSettled {
                            Button(Copy.slop.wait.change, systemImage: "pencil") { isChanging = true }
                        }
                        if let ask = model.wait?.ask, may.contains(.keepWords) || may.contains(.showWords) {
                            Toggle(
                                isOn: Binding(get: { ask.wordsPrivate }, set: { on in Task { await model.keepWords(on) } })
                            ) {
                                Label {
                                    Text(verbatim: Copy.slop.ask.keep)
                                    if ask.wordsPrivate, ask.namesSomeone { Text(verbatim: Copy.slop.wait.namesSomeone) }
                                } icon: {
                                    Image(systemName: "eye.slash")
                                }
                            }
                        }
                        Button(Copy.slop.wait.stop, systemImage: "stop.circle", role: .destructive) { asksToStop = true }
                    } label: {
                        Image(systemName: "ellipsis")
                    }
                    .accessibilityLabel(Copy.slop.wait.more)
                }
            }
        }

        private var changing: some View {
            SlopAskSheet(model: model) { isChanging = false }
        }

        // MARK: What plays by the clock

        private struct Playing: Equatable {
            let awake: Bool
            let still: Bool
        }
        /// How long a pattern stays before the next one, and with less motion.
        private var pace: Double { light == .still ? 2 : 1.35 }

        private func play() async {
            guard !isAsleep else { return }
            var (pattern, scene) = (0.0, 0.0)
            var last = ContinuousClock.now
            var shown = model.scenes?.now.id
            while !Task.isCancelled, turn == .waiting {
                do { try await Task.sleep(for: .milliseconds(100)) } catch { return }
                let now = ContinuousClock.now
                let gone = Double((now - last).components.seconds) + Double((now - last).components.attoseconds) / 1e18
                last = now
                model.watched(seconds: gone)
                pattern = model.played?.hasNext == true ? pattern + gone : 0
                if pattern >= pace {
                    pattern = 0
                    model.showNextPattern()
                }
                // Until there is a board, the jokes are turned over by whoever scratches them.
                if model.scenes?.now.id != shown { (shown, scene) = (model.scenes?.now.id, 0) }
                scene += gone
                if model.hasBoard, light != .still, scene >= SlopScenes.seconds { model.nextScene() }
            }
        }

        // MARK: The turn

        /// One second. The snake stops, the stub tears away from under the line, and the keys come up where the
        /// stub was. Where nobody saw the pattern, the room simply opens.
        private func become(_ id: String) async {
            guard gameId == nil else { return }
            let isSeen = model.hasBoard && !isAsleep
            model.showLastPattern()
            let square = (hasSnake && plays ? game?.freeze() : nil) ?? model.yourStart
            let entry = square.flatMap { cell in model.pattern?.entry(at: cell) }
            landing.leave(from: square.map { GridSelection(cell: $0, isAcross: entry?.isAcross ?? true) })
            gameId = id
            isChanging = false
            asksToStop = false
            onRoom(id)
            guard isSeen else {
                landing.letGo()
                turn = .solving
                return
            }
            say(Copy.slop.line.ready)
            turn = .stopped
            SlopHand.shared.ready()
            await beat(light == .still ? 700 : 520)
            // The art stays until there is a board to leave.
            while !landing.hasArrived, !Task.isCancelled { await beat(50) }
            guard !landing.hasFailed else {
                landing.letGo()
                turn = .solving
                return
            }
            if light == .still {
                landing.letGo()
                turn = .rising
                await beat(400)
                withAnimation(.easeOut(duration: 0.3)) { turn = .solving }
                return
            }
            SlopHand.shared.tear(0.24)
            turn = .tearing
            stage.leave()
            await beat(330)
            landing.letGo()
            turn = .rising
            await beat(700)
            withAnimation(.easeOut(duration: 0.22)) { turn = .solving }
        }
        private func beat(_ ms: Int) async { try? await Task.sleep(for: .milliseconds(ms)) }
    }
#endif
