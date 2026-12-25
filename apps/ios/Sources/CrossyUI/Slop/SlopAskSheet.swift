// Other words for a waiting room's puzzle, in a sheet over the room.

#if os(iOS)
    import CrossyCopy
    import CrossyDesign
    import CrossyProtocol
    import CrossySlop
    import SwiftUI

    /// The words, and the three things to choose.
    struct SlopAskCard: View {
        @Bindable var ask: SlopAskModel
        @FocusState.Binding var isTyping: Bool
        let isChanging: Bool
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
                Toggle(isOn: $ask.showsWords.animation(.snappy(duration: 0.25))) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(verbatim: Copy.slop.ask.show).font(.subheadline).foregroundStyle(ink)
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
                    Text(verbatim: left).font(.caption).foregroundStyle(quiet).frame(maxWidth: .infinity)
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
                Text(verbatim: problem).foregroundStyle(ink)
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
