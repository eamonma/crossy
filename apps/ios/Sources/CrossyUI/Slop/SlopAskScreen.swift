// Asking on the poster, drawn for the keyboard up: the prompt is cast in gold where it is typed and has all of
// the poster. Next lowers the keyboard, and the choices come with Make under the whole poster.

#if os(iOS)
    import CrossyCopy
    import CrossyProtocol
    import CrossySlop
    import SwiftUI

    public struct SlopAskScreen: View {
        private let slop: SlopModel
        private let plan: PlanModel
        private let onRoom: (String) -> Void
        private let onPlan: () -> Void
        @State private var model: SlopPosterModel
        @State private var stage = SlopStage()
        @State private var isTyping = false
        @State private var keyboard = SlopKeyboard()
        /// Where the prompt is on the screen.
        @State private var zone = CGRect.zero
        @State private var isCast = false
        @State private var hasPaused = false
        @State private var visit = UInt32.random(in: .min ... .max)
        @Environment(\.colorScheme) private var scheme
        @Environment(\.scenePhase) private var phase
        @Environment(\.accessibilityReduceMotion) private var isStill

        /// `crewId`: the crew whose page led here. `onRoom`: into a waiting room, by its id. `onPlan`: to where the
        /// plan is.
        public init(
            slop: SlopModel, plan: PlanModel, crews: CrewsModel, crewId: String?, onRoom: @escaping (String) -> Void, onPlan: @escaping () -> Void
        ) {
            self.slop = slop
            self.plan = plan
            self.onRoom = onRoom
            self.onPlan = onPlan
            _model = State(
                initialValue: SlopPosterModel(
                    ask: SlopAskModel(port: slop.port) { request in
                        switch await slop.ask(request) {
                        case .success(let roomId):
                            onRoom(roomId)
                            return nil
                        case .failure(let failure): return failure
                        }
                    }, crews: crews, from: crewId))
        }

        private var ask: SlopAskModel { model.ask }
        private var words: String { ask.words }
        /// What the keyboard has of the screen over the home indicator. There is none for somebody who cannot ask.
        private var inset: CGFloat { ask.isBlocked ? 0 : max(0, keyboard.tall - keyboard.home) }
        private var foot: SlopPoster.Foot {
            SlopPoster.foot(words, problem: ask.problem, left: ask.left, hasPaused: hasPaused)
        }
        /// Ten asks in a day can end asking with puzzles still left on the plan, and then the plan says nothing
        /// of when.
        private var leadsToPlan: Bool {
            plan.hasSection && (ask.fullUntil == nil || (plan.slopPuzzles?.left ?? 0) == 0)
        }

        public var body: some View {
            ZStack {
                // Until the poster can be drawn there is the wall.
                (scheme == .dark ? Color.slopWallDark : Color.slopWall).ignoresSafeArea()
                SlopStageView(stage: stage, isAsleep: phase != .active)
                    .ignoresSafeArea()
                    .accessibilityHidden(true)
                VStack(spacing: 0) {
                    field
                    under
                    switch model.step {
                    case .typing: Color.clear.frame(height: inset)
                    case .choosing:
                        SlopPosterFoot(model: model, onPlan: leadsToPlan ? onPlan : nil, onMake: make)
                            .transition(.asymmetric(insertion: .move(edge: .bottom), removal: .identity))
                    }
                }
                .ignoresSafeArea(.keyboard, edges: .bottom)
            }
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.hidden, for: .navigationBar)
            .toolbar {
                if model.step == .typing {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button(Copy.slop.ask.next, action: goOn).fontWeight(.semibold)
                            .disabled(!model.canGoOn)
                            .accessibilityIdentifier("slop-next")
                    }
                }
            }
            .modifier(SlopLightReader { stage.light = $0 })
            .onChange(of: stage.light == .moving && phase == .active, initial: true) { _, wants in
                SlopTilt.shared.want(wants, stage)
            }
            .onDisappear { SlopTilt.shared.want(false, stage) }
            .onChange(of: scheme, initial: true) { _, scheme in stage.isDark = scheme == .dark }
            // Somebody whose puzzle is being made is taken to it. Whether they can ask is read again on return.
            .task(id: phase == .active) {
                guard phase == .active else { return }
                if let running = await slop.running() { return onRoom(running) }
                async let count: Void = plan.refresh()
                await ask.load()
                if !ask.isBlocked, model.step == .typing { isTyping = true }
                await count
            }
            // The count can reset under an open page.
            .task(id: ask.fullUntil) { await ask.waitUntilOpen() }
            .onAppear {
                SlopHand.shared.wake()
                keyboard.start()
            }
            .task {
                isCast = await SlopPress.shared.isWarm()
                dress()
            }
            .task(id: words) {
                hasPaused = false
                guard (try? await Task.sleep(for: .milliseconds(1100))) != nil else { return }
                withAnimation(move) { hasPaused = true }
            }
            .onChange(of: zone) { dress() }
            .onChange(of: model.step) { dress() }
            .onChange(of: words) { was, now in
                if was.isEmpty != now.isEmpty { if !now.isEmpty { SlopHand.shared.strike() } }
                dress()
            }
            .onChange(of: isTyping) { _, now in
                // Pressing the prompt under the whole poster is going back to typing.
                if now, model.step == .choosing { model.goBack() }
            }
            .onChange(of: ask.isBlocked) { _, now in
                if now { isTyping = false }
                dress()
            }
            .onChange(of: ask.problem) { _, now in
                if let now { AccessibilityNotification.Announcement(now).post() }
            }
        }

        private var move: Animation { isStill ? .easeOut(duration: 0.18) : .snappy(duration: 0.32) }

        // MARK: The prompt

        private var field: some View {
            SlopPosterField(
                words: Binding(get: { ask.words }, set: { ask.words = $0 }), isTyping: $isTyping,
                stage: stage, foot: counts ? 26 : 0, isReadOnly: ask.isBlocked || ask.isOpening,
                isAtRest: model.step != .typing,
                example: SlopExamples.shown(visit, words: words, isBlocked: ask.isBlocked), place: zone,
                onReturn: goOn, label: Copy.slop.ask.words
            )
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { zone = $0 }
            .overlay(alignment: .bottom) { over }
            .accessibilitySortPriority(3)
        }
        private var counts: Bool { if case .count = foot { model.step == .typing } else { false } }

        /// Over the poster's own free space, so the prompt does not move for them.
        @ViewBuilder private var over: some View {
            switch foot {
            case .more(let said) where model.step == .typing:
                SlopMore(words: said) { word in
                    ask.add(word)
                    isTyping = true
                }
                .padding(.bottom, 8)
                .transition(.opacity)
            case .count(let count) where model.step == .typing:
                Text(verbatim: "\(count)/\(AskedWords.most)").font(.footnote.weight(.semibold).monospacedDigit())
                    .foregroundStyle(count > AskedWords.most ? Color.white : Color.slopGold0)
                    .padding(.horizontal, 9).padding(.vertical, 2)
                    .background(count > AskedWords.most ? Color.slopRed : Color.slopOx.opacity(0.72), in: Capsule())
                    .padding(.bottom, 5)
                    .dynamicTypeSize(...DynamicTypeSize.xLarge)
                    .accessibilityLabel(Copy.slop.ask.count(count: count, max: AskedWords.most))
            default: EmptyView()
            }
        }

        /// What takes room of its own: before anything is typed, and when something is wrong.
        @ViewBuilder private var under: some View {
            switch foot {
            case .about where model.step == .typing:
                note(Text(verbatim: Copy.slop.ask.about).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true))
            case .left(let left) where model.step == .typing:
                note(SlopLeft(words: left, onPlan: leadsToPlan ? onPlan : nil))
            case .problem(let problem):
                SlopSlip(words: problem, onPlan: ask.fullUntil != nil && leadsToPlan ? onPlan : nil)
                    .dynamicTypeSize(...DynamicTypeSize.accessibility2)
                    .padding(.bottom, 8)
                    .transition(isStill ? .opacity : .move(edge: .bottom).combined(with: .opacity))
            default: EmptyView()
            }
        }
        private func note(_ words: some View) -> some View {
            words.font(.footnote.weight(.medium)).foregroundStyle(Color.slopGold0)
                .padding(.horizontal, 14).padding(.vertical, 6)
                .background(Color.slopOx.opacity(0.66), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .padding(.horizontal, 10).padding(.bottom, 8)
                // With the keyboard up a line at the largest size would leave the poster nothing.
                .dynamicTypeSize(...DynamicTypeSize.accessibility1)
                .transition(.identity)
        }

        // MARK: What is pressed

        private func goOn() {
            guard model.canGoOn else { return }
            SlopHand.shared.press()
            withAnimation(move) { model.goOn() }
            if model.step == .choosing { isTyping = false }
        }
        private func make() {
            guard model.canMake else { return }
            SlopHand.shared.strike()
            Task { await model.make() }
        }

        // MARK: The poster

        private func dress() {
            guard isCast, zone.height > 60 else { return }
            let screen = UIScreen.main.bounds.size
            stage.backdrop = "sun"
            stage.center = CGPoint(x: 0.5, y: zone.midY / screen.height)
            // The more there is to read, the quieter the rays are behind.
            stage.shade = 0.34 + 0.34 * Float(min(1, max(0, Double(words.count - 24) / 90)))
            let promise = SlopDeal.card(SlopDecks.promises, visit, 0).split(separator: "|").map(String.init)
            let rows: [String]
            let (first, second): (CGRect, CGRect)
            switch SlopPoster.promise(words) {
            case .whole:
                rows = [promise.prefix(2).joined(separator: " "), promise.dropFirst(2).joined(separator: " ")]
                // Nothing can be typed while they cannot ask, so no room is kept for the first letter.
                let low = ask.isBlocked ? 0 : SlopPoster.low(CGSize(width: zone.width - 32, height: zone.height))
                let (wide, free) = (screen.width - 24, zone.height - low - 6)
                // With no keyboard there is more room than the rows can use, and they stay together.
                let tall = min(free, wide * (ask.isBlocked ? 0.56 : 0.76))
                let box = CGRect(x: 12, y: zone.minY + (free - tall) / 2, width: wide, height: tall)
                (first, second) = box.divided(atDistance: box.height * (ask.isBlocked ? 1 : 0.8), from: .minYEdge)
            case .line:
                // In the row beside Back, which the prompt has no use for.
                rows = [promise.joined(separator: " ")]
                let right: CGFloat = model.step == .typing ? 104 : 78
                let box = CGRect(x: 72, y: zone.minY - 50, width: screen.width - 72 - right, height: 46)
                (first, second) = box.divided(atDistance: box.height * 0.6, from: .minYEdge)
            }
            stage.strike("promise", .chrome, stage.lay(rows, .chrome, in: first), flies: true)
            // And a sentence that nobody can finish stops at the promise.
            let isWhole = ask.isBlocked && words.isEmpty
            stage.strike("for", .gold, isWhole ? [] : stage.lay([SlopDecks.about], .gold, in: second), flies: true)
        }
    }

    /// How much of the screen the keyboard has, whichever keyboard it is, and known before it first comes up.
    @MainActor @Observable
    final class SlopKeyboard {
        private static let kept = "slop.keyboard"
        private(set) var tall: CGFloat
        private(set) var home: CGFloat = 0
        @ObservationIgnored private var hasCome = false
        @ObservationIgnored private nonisolated(unsafe) var watches: [any NSObjectProtocol] = []

        init() {
            let known = UserDefaults.standard.double(forKey: Self.kept)
            tall = known > 200 && known < UIScreen.main.bounds.height * 0.6 ? known : 0
            let windows = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }
            home = windows.first?.safeAreaInsets.bottom ?? 0
        }
        /// Once the page is on: SwiftUI makes more of these than it keeps.
        func start() {
            guard watches.isEmpty else { return }
            func watch(_ name: Notification.Name, _ act: @escaping @MainActor (CGRect?) -> Void) {
                watches.append(
                    NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { note in
                        let frame = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect
                        MainActor.assumeIsolated { act(frame) }
                    })
            }
            watch(UIResponder.keyboardWillChangeFrameNotification) { [weak self] frame in
                if let self, let frame { stand(max(0, UIScreen.main.bounds.height - frame.minY)) }
            }
            watch(UIResponder.keyboardWillHideNotification) { [weak self] _ in self?.stand(0) }
            // With a keyboard of one's own none comes up.
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(2.5))
                if let self, !hasCome { stand(0) }
            }
        }
        deinit { for one in watches { NotificationCenter.default.removeObserver(one) } }
        private func stand(_ now: CGFloat) {
            if now > 0 { hasCome = true }
            if now != tall { tall = now }
            if now > 200 { UserDefaults.standard.set(Double(now), forKey: Self.kept) }
        }
    }
#endif
