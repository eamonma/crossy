// What a waiting room's link opens in the app: a sheet over whatever is on screen, as a crew's link is, with the
// poster up and a place for the reader. Somebody signed out reads the same thing and signs in from the sheet,
// which then has the button in place of the ways to sign in.

#if os(iOS)
    import CrossyCopy
    import CrossyDesign
    import CrossyProtocol
    import CrossySlop
    import SwiftUI

    public struct SlopLinkSheet: View {
        public enum Destination { case waitingRoom(String), game(String) }

        @State private var model: SlopLinkModel
        private let signIn: CrewLinkSignIn?
        private let onJoined: (Destination) -> Void
        private let onClose: () -> Void
        @State private var stage = SlopStage()
        @State private var cardTop: CGFloat = 0
        @State private var size = CGSize.zero
        @Environment(\.gridGround) private var ground
        @Environment(\.colorScheme) private var scheme
        @Environment(\.scenePhase) private var phase
        @Environment(\.dynamicTypeSize) private var type
        private static let space = "slop.link"

        public init(
            token: SlopToken, slop: SlopModel, signIn: CrewLinkSignIn?, onJoined: @escaping (Destination) -> Void,
            onClose: @escaping () -> Void
        ) {
            _model = State(initialValue: SlopLinkModel(token: token, port: slop.port))
            self.signIn = signIn
            self.onJoined = onJoined
            self.onClose = onClose
        }

        private var ink: Color { Color(rgb: ground.tokens.ink) }

        public var body: some View {
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
                .task { await model.load() }
                .presentationDetents([isShort ? .medium : .large])
                .presentationDragIndicator(.visible)
        }

        /// Two lines and a button do not need the whole screen.
        private var isShort: Bool {
            guard !type.isAccessibilitySize else { return false }
            switch model.link {
            case .notFound, .denied, .failed: return true
            case .open(let view): return view.state == .neverMade || view.state == .closed
            case .loading: return false
            }
        }

        @ViewBuilder private var content: some View {
            let words = Copy.slop.link.self
            switch model.link {
            case .loading: ProgressView().accessibilityLabel(Text(verbatim: words.loading))
            case .notFound: ending(words.notFound.title, words.notFound.body)
            case .denied: ending(words.denied.title, words.denied.body)
            case .failed(let failure):
                CrewNothingHere(title: words.failed, line: SlopWords.whyNot(failure), button: Copy.slop.wait.retry) {
                    Task { await model.load() }
                }
            case .open(let view):
                switch view.state {
                case .neverMade: ending(words.neverMade.title, words.neverMade.body)
                case .closed: ending(view.title.map(SlopWords.typeset) ?? words.neverMade.title, words.closed)
                case .waiting, .on, .solved: invitation(view)
                }
            }
        }

        private func ending(_ title: String, _ line: String) -> some View {
            CrewNothingHere(title: title, line: line, button: Copy.crews.link.home, action: onClose)
        }

        private func invitation(_ view: SlopLinkView) -> some View {
            ZStack(alignment: .bottom) {
                SlopStageView(stage: stage, isAsleep: phase != .active).ignoresSafeArea().accessibilityHidden(true)
                ViewThatFits(in: .vertical) {
                    card(view)
                    ScrollView { card(view) }
                }
                .background {
                    UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28, style: .continuous)
                        .fill(Color(rgb: ground.tokens.cell)).ignoresSafeArea(edges: .bottom)
                        .shadow(color: .black.opacity(0.35), radius: 16, y: -2)
                }
                .onGeometryChange(for: CGFloat.self) { $0.frame(in: .named(Self.space)).minY } action: { cardTop = $0 }
            }
            .coordinateSpace(name: Self.space)
            .onGeometryChange(for: CGSize.self) { $0.size } action: { size = $0 }
            .modifier(SlopLightReader { stage.light = $0 })
            .onChange(of: stage.light == .moving && phase == .active, initial: true) { _, wants in
                SlopTilt.shared.want(wants, stage)
            }
            .onDisappear { SlopTilt.shared.want(false, stage) }
            .onChange(of: scheme, initial: true) { _, scheme in stage.isDark = scheme == .dark }
            .onChange(of: cardTop) { dress() }
            .onChange(of: size) { dress() }
        }

        private func card(_ view: SlopLinkView) -> some View {
            let words = Copy.slop.link.self
            return VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(verbatim: view.title.map(SlopWords.typeset) ?? words.making).font(.title.bold())
                        .accessibilityAddTraits(.isHeader)
                    Text(verbatim: SlopWords.asked(view)).font(.body)
                    if let company = SlopWords.company(view) {
                        Text(verbatim: company).font(.subheadline).foregroundStyle(ink.opacity(0.68))
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                if let problem = model.problem {
                    Text(verbatim: problem).font(.subheadline.weight(.medium))
                        .onAppear { AccessibilityNotification.Announcement(problem).post() }
                }
                if let signIn {
                    let ways = Copy.arrival.welcome.self
                    Text(verbatim: needsAccount(view.state)).font(.subheadline)
                    VStack(spacing: 10) {
                        CrewMainButton(ways.continueWith(provider: "apple"), isBusy: signIn.isBusy, action: signIn.onApple)
                        CrewMainButton(ways.continueWith(provider: "discord"), isBusy: signIn.isBusy, action: signIn.onDiscord)
                        CrewOtherButton(ways.anotherWay, action: signIn.onOther)
                    }
                } else {
                    CrewMainButton(press(view.state), isBusy: model.isJoining) {
                        SlopHand.shared.press()
                        Task {
                            switch await model.join() {
                            case .waitingRoom(let id): onJoined(.waitingRoom(id))
                            case .game(let id): onJoined(.game(id))
                            case nil: break
                            }
                        }
                    }
                }
            }
            .foregroundStyle(ink)
            .padding(.horizontal, 20).padding(.top, 24).padding(.bottom, 16)
            .frame(maxWidth: .infinity, alignment: .leading)
        }

        private func press(_ state: SlopLinkView.State) -> String {
            switch state {
            case .waiting: Copy.slop.link.join
            case .on: Copy.slop.link.joinPuzzle
            case .solved, .closed, .neverMade: Copy.slop.link.play
            }
        }
        private func needsAccount(_ state: SlopLinkView.State) -> String {
            switch state {
            case .waiting: Copy.slop.link.signInWait
            case .on: Copy.slop.link.signInSolve
            case .solved, .closed, .neverMade: Copy.slop.link.signInPlay
            }
        }

        private func dress() {
            let top: CGFloat = 22
            let tall = cardTop - top - 14
            guard tall > 120, size.width > 0 else { return stage.set([]) }
            let foot = cardTop - 14
            stage.center = CGPoint(x: 0.5, y: 0.3)
            stage.shade = 0.3
            stage.backdrop = "sun"
            stage.hang([
                SlopPlate(id: "singer", picture: "singer", box: CGRect(x: 22, y: top, width: size.width - 44, height: tall), turn: -1.6, gilt: 10)
            ])
            stage.set(
                ["Saved you", "a seat"].enumerated().map { row, text in
                    SlopMetalLine(
                        id: "\(row)", text: text, kind: .chrome,
                        box: CGRect(x: 34, y: foot - tall * (row == 0 ? 0.46 : 0.24), width: size.width - 68, height: tall * 0.22))
                })
        }
    }
#endif
