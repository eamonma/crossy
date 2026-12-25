// Asking: the keyboard is up, everything to press is in reach of the thumb that is typing, and the poster casts
// the words in metal as they are typed.

#if os(iOS)
    import CrossyCopy
    import CrossyDesign
    import CrossyProtocol
    import CrossySlop
    import SwiftUI

    public struct SlopAskScreen: View {
        private let slop: SlopModel
        private let onRoom: (String) -> Void
        private let plan: PlanModel
        private let onPlan: () -> Void
        @State private var ask: SlopAskModel
        @State private var stage = SlopStage()
        /// Where the poster is, over the card.
        @State private var zone = CGRect.zero
        /// Deals the promise. A visit has one, and two visits in a row differ.
        @State private var visit = UInt32.random(in: .min ... .max)
        @FocusState private var isTyping: Bool
        @Environment(\.gridGround) private var ground
        @Environment(\.colorScheme) private var scheme
        @Environment(\.scenePhase) private var phase
        @Environment(\.dynamicTypeSize) private var text

        /// `onRoom`: into a waiting room, by its id. `onPlan`: to where the plan is.
        public init(
            slop: SlopModel, plan: PlanModel, onRoom: @escaping (String) -> Void, onPlan: @escaping () -> Void
        ) {
            self.slop = slop
            self.plan = plan
            self.onRoom = onRoom
            self.onPlan = onPlan
            _ask = State(
                initialValue: SlopAskModel(port: slop.port) { request in
                    switch await slop.ask(request) {
                    case .success(let roomId):
                        onRoom(roomId)
                        return nil
                    case .failure(let failure): return failure
                    }
                })
        }

        private static let posters = [("ham", "harnessed"), ("shrimp law", "court"), ("renaissance raccoons", "can")]

        public var body: some View {
            ZStack {
                Color(rgb: ground.tokens.canvas).ignoresSafeArea()
                SlopStageView(stage: stage, isAsleep: phase != .active)
                    .ignoresSafeArea()
                    .accessibilityHidden(true)
                VStack(spacing: 0) {
                    Color.clear
                        .contentShape(Rectangle())
                        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { zone = $0 }
                        .overlay(alignment: .bottom) { if hangsPosters { posters } }
                        .accessibilityElement(children: .contain)
                        // The keyboard and the largest words need all of the screen.
                        .frame(maxHeight: text.isAccessibilitySize && isTyping ? 0 : .infinity)
                    SlopAskCard(ask: ask, isTyping: $isTyping, isChanging: false, onPlan: leadsToPlan ? onPlan : nil)
                        .background {
                            UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28, style: .continuous)
                                .fill(Color(rgb: ground.tokens.cell))
                                .shadow(color: .black.opacity(0.35), radius: 16, y: -2)
                                .ignoresSafeArea(edges: .bottom)
                        }
                }
            }
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.hidden, for: .navigationBar)
            .modifier(SlopLightReader { stage.light = $0 })
            .onChange(of: stage.light == .moving && phase == .active, initial: true) { _, wants in
                SlopTilt.shared.want(wants, stage)
            }
            .onDisappear { SlopTilt.shared.want(false, stage) }
            // Somebody whose puzzle is being made is taken to it. Whether they can ask is read again on return.
            .task(id: phase == .active) {
                guard phase == .active else { return }
                if let running = await slop.running() { return onRoom(running) }
                async let count: Void = plan.refresh()
                await ask.load()
                if !ask.isBlocked { isTyping = true }
                await count
            }
            .onAppear { SlopHand.shared.wake() }
            .onChange(of: scheme, initial: true) { _, scheme in stage.isDark = scheme == .dark }
            .onChange(of: zone) { dress() }
            .onChange(of: ask.words) { dress() }
            .onChange(of: ask.keepsWords) { dress() }
        }

        /// A line about how many are left leads to the plan, where there is one. Ten asks in a day can end
        /// asking with puzzles still left on the plan, and then the plan says nothing of when.
        private var leadsToPlan: Bool {
            plan.hasSection && (ask.fullUntil == nil || (plan.slopPuzzles?.left ?? 0) == 0)
        }
        private var hangsPosters: Bool {
            AskedWords.count(ask.words) == 0 && zone.height > 210 && !text.isAccessibilitySize && !ask.isBlocked
        }
        /// How tall the tallest poster hangs.
        private var hung: CGFloat { max(66, min(156, zone.height * 0.34)) }

        /// Pressing one puts its words in the field and asks for nothing.
        private var posters: some View {
            HStack(alignment: .bottom, spacing: 12) {
                ForEach(Array(Self.posters.enumerated()), id: \.offset) { index, poster in
                    let tall = hung * (index == 1 ? 1 : 0.76)
                    Button {
                        ask.words = poster.0
                        isTyping = true
                        SlopHand.shared.press()
                    } label: {
                        VStack(spacing: 0) {
                            SlopPicture(name: poster.1, gilt: 4)
                                .frame(maxWidth: index == 1 ? tall * 0.76 : .infinity)
                                .frame(height: tall)
                            Text(verbatim: SlopCast.capitals(poster.0))
                                .font(.slop(14)).lineLimit(1).minimumScaleFactor(0.6)
                                .foregroundStyle(Color.slopOx)
                                .padding(.horizontal, 6).padding(.vertical, 1)
                                .background(Color.slopGold1)
                                .offset(y: -7)
                        }
                        .rotationEffect(.degrees([-4, 2.5, 4][index]))
                        .shadow(color: .black.opacity(0.4), radius: 8, y: 5)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Copy.slop.ask.poster(words: poster.0))
                }
            }
            .padding(.horizontal, 22)
            .padding(.bottom, 8)
            .transition(.opacity)
        }

        /// The promise, and what about, cast as it is typed.
        private func dress() {
            guard zone.height > 40 else { return }
            stage.center = CGPoint(x: 0.5, y: 0.2)
            stage.shade = 0.35
            stage.backdrop = "sun"
            let promise = SlopDeal.card(SlopDecks.promises, visit, 0).split(separator: "|").map(String.init)
            let rows = [promise.prefix(2).joined(separator: " "), promise.dropFirst(2).joined(separator: " ")]
            let about = self.about
            let foot = hangsPosters ? zone.maxY - hung - 26 : zone.maxY - 10
            let whole = foot - zone.minY
            let share = about.isEmpty ? 0.78 : about.count > 1 ? 0.42 : 0.50
            let wide = zone.width - 28
            var lines: [SlopMetalLine] = []
            var y = zone.minY
            for (index, row) in rows.enumerated() {
                let tall = whole * share / 2
                lines.append(
                    SlopMetalLine(
                        id: "promise \(index)", text: row, kind: .chrome,
                        box: CGRect(x: 14, y: y, width: wide, height: tall)))
                y += tall
            }
            let line = whole * (about.isEmpty ? 0.2 : 0.13)
            lines.append(
                SlopMetalLine(
                    id: "for", text: SlopDecks.about, kind: .gold,
                    box: CGRect(x: 26, y: y, width: wide - 24, height: line)))
            y += line
            for (index, row) in about.enumerated() {
                let tall = (foot - y) / CGFloat(about.count)
                lines.append(
                    SlopMetalLine(
                        id: "about \(index)", text: row, kind: .gold,
                        box: CGRect(x: 14, y: y + CGFloat(index) * tall, width: wide, height: tall), most: 58,
                        isSlammed: index > 0))
            }
            stage.set(lines)
        }

        /// The words in rows, where they can be cast. Private words stay off the poster, for whoever is looking
        /// over a shoulder, and words that cannot be cast or are too long are in the field and nowhere else.
        private var about: [String] {
            guard case .words(let typed) = AskedWords(ask.words) else { return [] }
            let words = ask.keepsWords ? SlopDecks.secret : typed
            guard words.count <= 60, SlopFace.canCast(words) else { return [] }
            var rows: [String] = []
            for word in words.split(separator: " ").map(String.init) {
                if let last = rows.last, last.count + word.count < 17 { rows[rows.count - 1] = last + " " + word } else { rows.append(word) }
            }
            return rows
        }
    }

    /// The words, and the three things to choose.
    struct SlopAskCard: View {
        @Bindable var ask: SlopAskModel
        @FocusState.Binding var isTyping: Bool
        let isChanging: Bool
        /// To where the plan is, from a line about how many are left.
        var onPlan: (() -> Void)?
        @Environment(\.gridGround) private var ground
        @Environment(\.dynamicTypeSize) private var text

        private var ink: Color { Color(rgb: ground.tokens.ink) }
        private var quiet: Color { ink.opacity(0.66) }

        var body: some View {
            ViewThatFits(in: .vertical) {
                form
                ScrollViewReader { scroll in
                    ScrollView { form }.scrollBounceBehavior(.basedOnSize)
                        // Or what is scrolled away runs on under the bar, over the poster.
                        .clipShape(
                            UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28, style: .continuous))
                        .onChange(of: ask.problem) { _, now in if now != nil { scroll.scrollTo("problem", anchor: .bottom) } }
                }
            }
            .fixedSize(horizontal: false, vertical: !text.isAccessibilitySize)
            // The count can reset under an open page.
            .task(id: ask.fullUntil) { await ask.waitUntilOpen() }
        }

        private var form: some View {
            VStack(alignment: .leading, spacing: 12) {
                field.disabled(ask.isBlocked)
                under
                choices.disabled(ask.isBlocked)
                Toggle(isOn: $ask.keepsWords.animation(.snappy(duration: 0.25))) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(verbatim: Copy.slop.ask.keep).font(.subheadline).foregroundStyle(ink)
                        if ask.keepsWords {
                            Text(verbatim: Copy.slop.ask.keepOn).font(.caption).foregroundStyle(quiet)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                .tint(Color.slopRed)
                .disabled(ask.isBlocked)
                Button {
                    SlopHand.shared.strike()
                    Task { await ask.make() }
                } label: {
                    Text(verbatim: ask.isOpening ? Copy.slop.ask.making : Copy.slop.ask.make)
                        .font(.headline)
                        .foregroundStyle(Color(rgb: ground.tokens.cell))
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .background(ink.opacity(ask.canMake ? 1 : 0.35), in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(ask.isBlocked)
                .accessibilityIdentifier("slop-make")
                if let left = ask.left {
                    toPlan(left) {
                        Text(verbatim: left).foregroundStyle(quiet)
                    }
                    .font(.caption)
                    .frame(maxWidth: .infinity)
                }
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 10)
            .disabled(ask.isOpening)
            .animation(.snappy(duration: 0.25), value: ask.problem)
            .onChange(of: ask.problem) { _, now in
                if let now { AccessibilityNotification.Announcement(now).post() }
            }
        }

        private var field: some View {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline) {
                    Text(verbatim: Copy.slop.ask.words).font(.subheadline.weight(.semibold)).foregroundStyle(ink)
                    Spacer(minLength: 0)
                    if ask.count > AskedWords.most - 30 {
                        Text(verbatim: "\(ask.count)/\(AskedWords.most)").font(.caption.monospacedDigit())
                            .foregroundStyle(ask.isTooLong ? Color.red : quiet)
                            .accessibilityLabel(Copy.slop.ask.count(count: ask.count, max: AskedWords.most))
                    }
                }
                TextField(
                    "", text: $ask.words, prompt: Text(verbatim: Copy.slop.ask.example).foregroundStyle(quiet),
                    axis: .vertical)
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(ink)
                    .lineLimit(1...4)
                    .focused($isTyping)
                    .submitLabel(.go)
                    .textInputAutocapitalization(.never)
                    .accessibilityLabel(Copy.slop.ask.words)
                    .accessibilityIdentifier("slop-words")
                    // Return makes the puzzle, on the screen's keyboard and on one of its own. A field of more
                    // than one line is told so by some systems and handed a line break by others. A line break
                    // that came with pasted words is a space.
                    .onSubmit { Task { await ask.make() } }
                    .onChange(of: ask.words) { was, now in
                        guard now.contains(where: \.isNewline) else { return }
                        ask.words = now.split(whereSeparator: \.isNewline).joined(separator: " ")
                        if SlopAskModel.isReturn(from: was, to: now) { Task { await ask.make() } }
                    }
            }
        }

        @ViewBuilder private var under: some View {
            if let problem = ask.problem {
                Group {
                    if ask.fullUntil != nil {
                        toPlan(problem) { Text(verbatim: problem).foregroundStyle(ink) }
                    } else {
                        Text(verbatim: problem).foregroundStyle(ink)
                    }
                }
                .font(.footnote.weight(.medium))
                .padding(.horizontal, 12).padding(.vertical, 8)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.slopGold1.opacity(0.35), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .id("problem")
            } else if ask.isVague, case .words(let words) = AskedWords(ask.words) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(verbatim: Copy.slop.ask.vague).font(.footnote).foregroundStyle(quiet)
                    ScrollView(.horizontal) {
                        HStack(spacing: 8) {
                            more("with", Copy.slop.ask.vagueWith(words: words))
                            more("in", Copy.slop.ask.vagueIn(words: words))
                            more("but", Copy.slop.ask.vagueBut(words: words))
                        }
                    }
                    .scrollIndicators(.hidden)
                }
            } else {
                Text(verbatim: isChanging ? Copy.slop.wait.changeNote : Copy.slop.ask.about).font(.footnote)
                    .foregroundStyle(quiet)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        /// A line about how many are left, with the way to the plan after it where there is a plan to show.
        @ViewBuilder private func toPlan(_ line: String, @ViewBuilder words: () -> some View) -> some View {
            if let onPlan {
                Button(action: onPlan) {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 10) { words(); planLink }
                        VStack(alignment: .leading, spacing: 4) { words(); planLink }
                    }
                    .frame(minHeight: 28)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(line) \(Copy.plan.title)")
                .accessibilityIdentifier("slop-plan")
            } else {
                words()
            }
        }
        private var planLink: some View {
            HStack(spacing: 3) {
                Text(verbatim: Copy.plan.title).fontWeight(.semibold)
                Image(systemName: "chevron.right").imageScale(.small).fontWeight(.semibold)
            }
            .foregroundStyle(ink)
        }
        private func more(_ word: String, _ title: String) -> some View {
            Button(title) {
                ask.add(word)
                isTyping = true
            }
            .font(.footnote.weight(.semibold))
            .lineLimit(1)
            .foregroundStyle(ink)
            .padding(.horizontal, 12).frame(minHeight: 34)
            .background(ink.opacity(0.08), in: Capsule())
        }

        private var choices: some View {
            let layout =
                text.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 10))
            return layout {
                Picker(Copy.slop.ask.size, selection: $ask.size) {
                    ForEach([9, 15], id: \.self) { Text(verbatim: Copy.common.geometry(cols: $0, rows: $0)).tag($0) }
                }
                // Narrower on a narrow phone, where Medium would lose its end.
                .containerRelativeFrame(.horizontal) { width, _ in
                    text.isAccessibilitySize ? width - 40 : min(168, width * 0.4 - 10)
                }
                Picker(Copy.slop.ask.level, selection: $ask.level) {
                    Text(verbatim: Copy.slop.ask.easy).tag(SlopLevel.easy)
                    Text(verbatim: Copy.slop.ask.medium).tag(SlopLevel.medium)
                    Text(verbatim: Copy.slop.ask.hard).tag(SlopLevel.hard)
                }
            }
            .pickerStyle(.segmented)
        }
    }

    /// Other words, in the same waiting room.
    struct SlopAskSheet: View {
        let model: SlopRoomModel
        let onDone: () -> Void
        @State private var ask: SlopAskModel
        @FocusState private var isTyping: Bool
        @Environment(\.gridGround) private var ground

        init(model: SlopRoomModel, onDone: @escaping () -> Void) {
            self.model = model
            self.onDone = onDone
            let ask = SlopAskModel(port: model.port) { request in
                let failure = await model.askAgain(request)
                if failure == nil { onDone() }
                return failure
            }
            if let now = model.wait?.ask { ask.start(from: now) }
            _ask = State(initialValue: ask)
        }

        var body: some View {
            ScrollView {
                SlopAskCard(ask: ask, isTyping: $isTyping, isChanging: !model.line.isOver).padding(.top, 14)
            }
            .scrollBounceBehavior(.basedOnSize)
            .background(Color(rgb: ground.tokens.cell).ignoresSafeArea())
            .presentationDetents([.height(400), .large])
            .presentationDragIndicator(.visible)
            .task {
                await ask.load()
                isTyping = true
            }
        }
    }
#endif
